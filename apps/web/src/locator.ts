import type { Locator } from "./types";

const range = (a?: number, b?: number) => (a === undefined ? "" : b && b !== a ? `${a}–${b}` : `${a}`);

export function formatLocator(l: Locator): string {
  const parts: string[] = [];
  if (l.page !== undefined) parts.push(`${l.pageEnd && l.pageEnd !== l.page ? "pp." : "p."} ${range(l.page, l.pageEnd)}`);
  if (l.slide !== undefined) parts.push(`${l.slideEnd && l.slideEnd !== l.slide ? "slides" : "slide"} ${range(l.slide, l.slideEnd)}`);
  if (l.sheet) parts.push(`sheet “${l.sheet}”`);
  if (l.rowStart !== undefined)
    parts.push(`${l.rowEnd && l.rowEnd !== l.rowStart ? "rows" : "row"} ${range(l.rowStart, l.rowEnd)}${l.cellRange ? ` (${l.cellRange})` : ""}`);
  if (l.paragraph !== undefined && l.page === undefined && l.slide === undefined) parts.push(`${l.paragraphEnd && l.paragraphEnd !== l.paragraph ? "paragraphs" : "paragraph"} ${range(l.paragraph, l.paragraphEnd)}`);
  if (l.line !== undefined) parts.push(`${l.lineEnd && l.lineEnd !== l.line ? "lines" : "line"} ${range(l.line, l.lineEnd)}`);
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
  b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

/** 0.3 s · 42 s · 18 min 42 s · 1 h 05 min */
export const formatDuration = (ms: number) => {
  if (ms < 9950) return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
};
