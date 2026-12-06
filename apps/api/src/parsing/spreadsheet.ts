import ExcelJS from "exceljs";
import type { Block, ParsedDocument, TableRow } from "../types.js";

function colLetter(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("text" in v) return String(v.text);
    if ("error" in v) return String(v.error);
    return "";
  }
  return String(v).trim();
}

/**
 * Каждая строка листа -> текст «Заголовок: значение; ...» с точным локатором
 * (лист, номер строки, диапазон ячеек). Подходит для XLSX и CSV.
 */
export async function parseSpreadsheet(filePath: string, kind: "xlsx" | "csv", fileName: string): Promise<ParsedDocument> {
  const wb = new ExcelJS.Workbook();
  if (kind === "xlsx") await wb.xlsx.readFile(filePath);
  else await wb.csv.readFile(filePath);

  const blocks: Block[] = [];
  wb.eachSheet((ws) => {
    const sheet = kind === "csv" ? fileName : ws.name;
    let header: string[] | null = null;
    let lastCol = 1;
    const rows: TableRow[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNo) => {
      const values: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) values.push(cellText(row.getCell(c).value));
      if (values.every((v) => !v)) return;
      if (!header) {
        header = values.map((h, i) => h || colLetter(i + 1));
        lastCol = header.length;
        return;
      }
      const h = header;
      const text = values
        .map((v, i) => (v ? `${h[i] ?? colLetter(i + 1)}: ${v}` : ""))
        .filter(Boolean)
        .join("; ");
      rows.push({ text, loc: { sheet, rowStart: rowNo, rowEnd: rowNo, cellRange: `A${rowNo}:${colLetter(Math.max(lastCol, values.length))}${rowNo}` } });
    });
    if (header && rows.length) {
      blocks.push({ kind: "heading", text: `Лист «${sheet}»`, level: 1, loc: { sheet } });
      blocks.push({ kind: "table", header: `Столбцы: ${(header as string[]).join(" | ")}`, rows, loc: { sheet } });
    }
  });
  return { blocks, pageCount: wb.worksheets.length };
}
