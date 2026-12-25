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

/** Cell value; for a merged range only in the master cell (ExcelJS copies it into every cell). */
function ownText(cell: ExcelJS.Cell): string {
  return cell.isMerged && cell.master !== cell ? "" : cellText(cell.value);
}

/**
 * Each sheet row -> text "Header: value; ..." with an exact locator
 * (sheet, row number, cell range). Works for XLSX and CSV.
 *
 * A sheet may consist of several blocks (typical for plans and reports):
 * - a row with a single filled cell before the first header, after a blank row, or a merged one
 *   (title, note) -> a text paragraph; inside a table such a row stays a data row;
 * - after a blank row or such a paragraph, the first row without numeric cells starts a new table
 *   with its own header; a row with numbers continues the previous table (blank row inside data).
 */
export async function parseSpreadsheet(filePath: string, kind: "xlsx" | "csv", fileName: string): Promise<ParsedDocument> {
  const wb = new ExcelJS.Workbook();
  if (kind === "xlsx") await wb.xlsx.readFile(filePath);
  else await wb.csv.readFile(filePath);

  const blocks: Block[] = [];
  wb.eachSheet((ws) => {
    const sheet = kind === "csv" ? fileName : ws.name;
    const sheetBlocks: Block[] = [];
    let header: string[] | null = null;
    let rows: TableRow[] = [];
    let lastCol = 1;
    let prevRowNo = 0;
    let gap = true; // before the first row of a sheet — as if after a blank row

    const flush = () => {
      if (header && rows.length) sheetBlocks.push({ kind: "table", header: `Столбцы: ${header.join(" | ")}`, rows, loc: { sheet } });
      header = null;
      rows = [];
    };

    ws.eachRow({ includeEmpty: false }, (row, rowNo) => {
      const cells: ExcelJS.Cell[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(row.getCell(c));
      const values = cells.map(ownText);
      const filled = values.filter(Boolean);
      if (!filled.length) return;
      if (rowNo > prevRowNo + 1) gap = true;
      prevRowNo = rowNo;
      const range = `A${rowNo}:${colLetter(Math.max(values.length, lastCol))}${rowNo}`;

      const single = cells.find((c, i) => values[i]);
      if (filled.length === 1 && (!header || gap || single?.isMerged)) {
        // A title or note above a table, not its header.
        flush();
        sheetBlocks.push({ kind: "text", text: filled[0]!, loc: { sheet, rowStart: rowNo, rowEnd: rowNo, cellRange: range } });
        gap = true;
        return;
      }
      const hasNumbers = cells.some((c) => typeof c.value === "number");
      if (!header || (gap && !hasNumbers)) {
        flush();
        // Drop trailing empty cells (often just formatted); gaps inside get the column letter.
        const width = values.findLastIndex(Boolean) + 1;
        header = values.slice(0, width).map((h, i) => h || colLetter(i + 1));
        lastCol = header.length;
        gap = false;
        return;
      }
      gap = false;
      const h = header;
      const text = values
        .map((v, i) => (v ? `${h[i] ?? colLetter(i + 1)}: ${v}` : ""))
        .filter(Boolean)
        .join("; ");
      rows.push({ text, loc: { sheet, rowStart: rowNo, rowEnd: rowNo, cellRange: range } });
    });
    flush();
    if (sheetBlocks.length) blocks.push({ kind: "heading", text: `Лист «${sheet}»`, level: 1, loc: { sheet } }, ...sheetBlocks);
  });
  return { blocks, pageCount: wb.worksheets.length };
}
