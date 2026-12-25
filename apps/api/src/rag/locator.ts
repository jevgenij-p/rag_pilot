import type { Locator } from "../types.js";

const range = (a?: number, b?: number) => (a === undefined ? "" : b && b !== a ? `${a}–${b}` : `${a}`);

/** Human-readable locator passed to the LLM: "стр. 3–4", "слайд 5", "лист «2026», строки 12–20 (A12:F20)". */
export function formatLocator(l: Locator): string {
  const parts: string[] = [];
  if (l.page !== undefined) parts.push(`стр. ${range(l.page, l.pageEnd)}`);
  if (l.slide !== undefined) parts.push(`слайд ${range(l.slide, l.slideEnd)}`);
  if (l.sheet) parts.push(`лист «${l.sheet}»`);
  if (l.rowStart !== undefined) parts.push(`${l.rowEnd && l.rowEnd !== l.rowStart ? "строки" : "строка"} ${range(l.rowStart, l.rowEnd)}${l.cellRange ? ` (${l.cellRange})` : ""}`);
  if (l.paragraph !== undefined && l.page === undefined && l.slide === undefined) parts.push(`абзацы ${range(l.paragraph, l.paragraphEnd)}`);
  if (l.line !== undefined) parts.push(`строки ${range(l.line, l.lineEnd)}`);
  if (l.section) parts.push(`раздел «${l.section}»`);
  return parts.join(", ");
}
