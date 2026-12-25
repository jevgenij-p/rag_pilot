import { readFile } from "node:fs/promises";
import type { Block, ParsedDocument } from "../types.js";

/** TXT and Markdown: paragraphs split by blank lines, Markdown headings as sections. */
export function textToBlocks(content: string, markdown: boolean): ParsedDocument {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let buf: string[] = [];
  let start = 1;
  const flush = (endLine: number) => {
    const text = buf.join("\n").trim();
    if (text) blocks.push({ kind: "text", text, loc: { line: start, lineEnd: endLine } });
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
