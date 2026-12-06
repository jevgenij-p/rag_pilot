import { fileTypeFromFile } from "file-type";
import type { FileType } from "../types.js";

const BY_EXT: Record<string, FileType> = {
  pdf: "pdf", docx: "docx", pptx: "pptx", xlsx: "xlsx", csv: "csv",
  txt: "txt", md: "md", markdown: "md", html: "html", htm: "html",
  png: "image", jpg: "image", jpeg: "image", tif: "image", tiff: "image", bmp: "image", webp: "image",
};

/** Двоичные форматы проверяются по сигнатуре файла, а не только по расширению. */
const EXPECTED_MIME: Partial<Record<FileType, RegExp>> = {
  pdf: /^application\/pdf$/,
  docx: /^application\/(vnd\.openxmlformats-officedocument\.wordprocessingml\.document|zip)$/,
  pptx: /^application\/(vnd\.openxmlformats-officedocument\.presentationml\.presentation|zip)$/,
  xlsx: /^application\/(vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|zip)$/,
  image: /^image\//,
};

export const SUPPORTED_EXTENSIONS = Object.keys(BY_EXT);

export function extOf(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i < 0 ? "" : fileName.slice(i + 1).toLowerCase();
}

export async function detectFileType(filePath: string, fileName: string): Promise<{ type: FileType; mime?: string }> {
  const type = BY_EXT[extOf(fileName)];
  if (!type) {
    throw new Error(`Формат не поддерживается: .${extOf(fileName)}. Поддерживаются: ${SUPPORTED_EXTENSIONS.join(", ")}`);
  }
  const sig = await fileTypeFromFile(filePath);
  const expected = EXPECTED_MIME[type];
  if (expected && (!sig || !expected.test(sig.mime))) {
    throw new Error(`Содержимое файла не соответствует расширению .${extOf(fileName)}`);
  }
  if (!expected && sig && !/^text\//.test(sig.mime) && !/xml|html/.test(sig.mime)) {
    throw new Error(`Ожидался текстовый файл, обнаружен ${sig.mime}`);
  }
  return { type, mime: sig?.mime };
}
