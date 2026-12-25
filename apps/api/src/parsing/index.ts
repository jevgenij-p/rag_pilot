import type { ParserKind } from "../activity-text.js";
import type { FileType, ParsedDocument } from "../types.js";
import { type DoclingProgress, parseWithDocling } from "./docling.js";
import { parseSpreadsheet } from "./spreadsheet.js";
import { parseText } from "./text.js";

/** Which parser handles a file type (for Activity log messages). Keep in sync with parseDocument. */
export function parserKind(type: FileType): ParserKind {
  if (type === "xlsx" || type === "csv") return "spreadsheet";
  if (type === "txt" || type === "md") return "text";
  return "docling";
}

/**
 * Parser routing by file type.
 * New formats are added here (see skill rag-add-format).
 */
export async function parseDocument(
  filePath: string,
  fileName: string,
  type: FileType,
  onDoclingProgress?: DoclingProgress,
): Promise<ParsedDocument> {
  switch (type) {
    case "xlsx":
    case "csv":
      return parseSpreadsheet(filePath, type, fileName);
    case "txt":
      return parseText(filePath, false);
    case "md":
      return parseText(filePath, true);
    case "pdf":
    case "docx":
    case "pptx":
    case "html":
    case "image":
      return parseWithDocling(filePath, fileName, type, onDoclingProgress);
  }
}
