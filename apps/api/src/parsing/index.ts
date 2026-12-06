import type { FileType, ParsedDocument } from "../types.js";
import { parseWithDocling } from "./docling.js";
import { parseSpreadsheet } from "./spreadsheet.js";
import { parseText } from "./text.js";

/**
 * Маршрутизация парсеров по типу файла.
 * Новый формат добавляется здесь (см. skill rag-add-format).
 */
export async function parseDocument(filePath: string, fileName: string, type: FileType): Promise<ParsedDocument> {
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
      return parseWithDocling(filePath, fileName, type);
  }
}
