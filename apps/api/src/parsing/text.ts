import { readFile } from "node:fs/promises";
import { approxTokens } from "../rag/chunking.js";
import type { Block, ParsedDocument } from "../types.js";

/** A paragraph longer than this is emitted line by line, so that a chunk cut from it
 *  points at its own lines, not at the whole paragraph (logs, files without blank lines). */
const LINE_SPLIT_TOKENS = 100;

/** TXT and Markdown: paragraphs split by blank lines, Markdown headings as sections. */
export function textToBlocks(content: string, markdown: boolean): ParsedDocument {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let buf: string[] = [];
  let start = 1;
  const flush = (endLine: number) => {
    const text = buf.join("\n").trim();
    if (text && buf.length > 1 && approxTokens(text) > LINE_SPLIT_TOKENS) {
      buf.forEach((l, i) => {
        if (l.trim()) blocks.push({ kind: "text", text: l.trim(), loc: { line: start + i } });
      });
    } else if (text) blocks.push({ kind: "text", text, loc: { line: start, lineEnd: endLine } });
    buf = [];
  };
  lines.forEach((line, i) => {
    const n = i + 1;
    const h = markdown ? /^(#{1,6})\s+(.*)$/.exec(line) : null;
    if (h) {
      flush(n - 1);
      blocks.push({ kind: "heading", text: (h[2] ?? "").trim(), level: (h[1] ?? "#").length, loc: { line: n } });
      start = n + 1;
    } else if (!line.trim()) {
      flush(n - 1);
      start = n + 1;
    } else {
      if (!buf.length) start = n;
      buf.push(line);
    }
  });
  flush(lines.length);
  return { blocks };
}

export async function parseText(filePath: string, markdown: boolean): Promise<ParsedDocument> {
  return textToBlocks(await readFile(filePath, "utf8"), markdown);
}
