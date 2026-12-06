import type { Locator } from "./types";

const range = (a?: number, b?: number) => (a === undefined ? "" : b && b !== a ? `${a}–${b}` : `${a}`);

export function formatLocator(l: Locator): string {
  const parts: string[] = [];
  if (l.page !== undefined) parts.push(`стр. ${range(l.page, l.pageEnd)}`);
  if (l.slide !== undefined) parts.push(`слайд ${range(l.slide, l.slideEnd)}`);
  if (l.sheet) parts.push(`лист «${l.sheet}»`);
  if (l.rowStart !== undefined)
    parts.push(`${l.rowEnd && l.rowEnd !== l.rowStart ? "строки" : "строка"} ${range(l.rowStart, l.rowEnd)}${l.cellRange ? ` (${l.cellRange})` : ""}`);
  if (l.paragraph !== undefined && l.page === undefined && l.slide === undefined) parts.push(`абзацы ${range(l.paragraph, l.paragraphEnd)}`);
  if (l.line !== undefined) parts.push(`строки ${range(l.line, l.lineEnd)}`);
  return parts.join(", ");
}

export const fileIcon = (name: string): string => {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "PDF";
  if (["doc", "docx"].includes(ext)) return "DOC";
  if (["xls", "xlsx", "csv"].includes(ext)) return "XLS";
  if (["ppt", "pptx"].includes(ext)) return "PPT";
  if (["png", "jpg", "jpeg", "tif", "tiff", "bmp", "webp"].includes(ext)) return "IMG";
  return "TXT";
};

export const formatSize = (b: number) =>
  b < 1024 ? `${b} Б` : b < 1048576 ? `${(b / 1024).toFixed(0)} КБ` : `${(b / 1048576).toFixed(1)} МБ`;
