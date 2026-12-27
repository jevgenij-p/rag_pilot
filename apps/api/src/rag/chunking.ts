import type { Block, Chunk, Locator } from "../types.js";

/** Rough token estimate for multilingual text (XLM-R/BGE-M3 ≈ 3–4 characters per token). */
export const approxTokens = (s: string): number => Math.ceil(s.length / 3.5);

interface Part {
  text: string;
  loc: Locator;
  tokens: number;
}

const RANGE_PAIRS: [keyof Locator, keyof Locator][] = [
  ["page", "pageEnd"],
  ["slide", "slideEnd"],
  ["paragraph", "paragraphEnd"],
  ["line", "lineEnd"],
  ["rowStart", "rowEnd"],
];

/** Merges the locators of a chunk's parts into ranges: pages 3–5, rows 12–40, etc. */
export function mergeLocators(locs: Locator[], section?: string): Locator {
  const out: Locator = {};
  for (const [a, b] of RANGE_PAIRS) {
    const starts = locs.map((l) => l[a]).filter((v): v is number => typeof v === "number");
    const ends = locs.map((l) => (l[b] ?? l[a])).filter((v): v is number => typeof v === "number");
    if (starts.length) {
      const min = Math.min(...starts);
      const max = Math.max(...ends);
      (out as Record<string, number>)[a] = min;
      if (max !== min) (out as Record<string, number>)[b] = max;
    }
  }
  const sheet = locs.find((l) => l.sheet)?.sheet;
  if (sheet) out.sheet = sheet;
  const ranges = locs.map((l) => l.cellRange).filter((v): v is string => !!v);
  if (ranges.length) {
    const first = ranges[0]!.split(":")[0];
    const last = ranges[ranges.length - 1]!.split(":")[1] ?? ranges[ranges.length - 1];
    out.cellRange = `${first}:${last}`;
  }
  if (section) out.section = section;
  return out;
}

/** Splits an overly long paragraph by sentences and, if needed, by characters. */
export function splitLong(text: string, maxTokens: number): string[] {
  const maxChars = Math.floor(maxTokens * 3.5);
  const sentences = text.split(/(?<=[.!?。！？])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (s.length > maxChars) {
      if (cur) out.push(cur), (cur = "");
      for (let i = 0; i < s.length; i += maxChars) out.push(s.slice(i, i + maxChars));
      continue;
    }
    if ((cur + " " + s).length > maxChars && cur) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  return out;
}

export interface ChunkOptions {
  maxTokens: number;
  overlapTokens: number;
}

/**
 * Structural chunking:
 * - a chunk boundary at every heading (sections are never mixed);
 * - a chunk boundary at every new slide (a slide is a self-contained unit: mixing the end of one
 *   slide with the start of the next splits its blocks and dilutes the reranker score);
 * - paragraphs accumulate up to maxTokens, with overlapTokens overlap within a section;
 * - tables are split by rows, the header is repeated in every chunk;
 * - each chunk has a context header "[file] Section > Subsection".
 */
export function chunkBlocks(blocks: Block[], fileName: string, opts: ChunkOptions): Chunk[] {
  const chunks: Chunk[] = [];
  let path: string[] = [];
  let parts: Part[] = [];

  const sectionStr = () => path.filter(Boolean).join(" > ");
  const header = () => {
    const s = sectionStr();
    return s ? `[${fileName}] ${s}` : `[${fileName}]`;
  };
  const emit = (texts: string[], locs: Locator[]) => {
    const text = texts.join("\n");
    chunks.push({
      ord: chunks.length,
      contextHeader: header(),
      text,
      locator: mergeLocators(locs, sectionStr() || undefined),
      tokens: approxTokens(text),
    });
  };
  const flush = (keepOverlap: boolean) => {
    if (!parts.length) return;
    emit(parts.map((p) => p.text), parts.map((p) => p.loc));
    if (!keepOverlap || opts.overlapTokens <= 0) {
      parts = [];
      return;
    }
    const tail: Part[] = [];
    let t = 0;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]!;
      if (t + p.tokens > opts.overlapTokens) break;
      tail.unshift(p);
      t += p.tokens;
    }
    parts = tail.length === parts.length ? [] : tail;
  };
  const partsTokens = () => parts.reduce((s, p) => s + p.tokens, 0);
  let slide: number | undefined;

  for (const b of blocks) {
    if (b.loc.slide !== undefined && b.loc.slide !== slide) {
      if (slide !== undefined) flush(false);
      slide = b.loc.slide;
    }
    if (b.kind === "heading") {
      flush(false);
      path = path.slice(0, b.level);
      path[b.level] = b.text;
      continue;
    }
    if (b.kind === "text") {
      const pieces = approxTokens(b.text) > opts.maxTokens ? splitLong(b.text, opts.maxTokens) : [b.text];
      for (const piece of pieces) {
        const p: Part = { text: piece, loc: b.loc, tokens: approxTokens(piece) };
        if (parts.length && partsTokens() + p.tokens > opts.maxTokens) flush(true);
        parts.push(p);
      }
      continue;
    }
    // table
    flush(false);
    const headTokens = approxTokens(b.header);
    let group: Part[] = [];
    let gTokens = headTokens;
    const emitGroup = () => {
      if (!group.length) return;
      emit([b.header, ...group.map((g) => g.text)], [b.loc, ...group.map((g) => g.loc)]);
      group = [];
      gTokens = headTokens;
    };
    for (const row of b.rows) {
      const p: Part = { text: row.text, loc: row.loc, tokens: approxTokens(row.text) };
      if (group.length && gTokens + p.tokens > opts.maxTokens) emitGroup();
      group.push(p);
      gTokens += p.tokens;
    }
    emitGroup();
  }
  flush(false);
  return chunks;
}
