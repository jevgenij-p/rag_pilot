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

/** Значение ячейки; у объединённой — только в главной ячейке (ExcelJS копирует его во все). */
function ownText(cell: ExcelJS.Cell): string {
  return cell.isMerged && cell.master !== cell ? "" : cellText(cell.value);
}

/**
 * Каждая строка листа -> текст «Заголовок: значение; ...» с точным локатором
 * (лист, номер строки, диапазон ячеек). Подходит для XLSX и CSV.
 *
 * Лист может состоять из нескольких блоков (типично для планов и отчётов):
 * - строка с одной заполненной ячейкой до первой шапки, после пустой строки или объединённая
 *   (название, пояснение) -> абзац текста; внутри таблицы такая строка остаётся строкой данных;
 * - после пустой строки или такого абзаца первая строка без числовых ячеек открывает новую таблицу
 *   со своей шапкой; строка с числами продолжает прежнюю таблицу (пустая строка внутри данных).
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
    let gap = true; // перед первой строкой листа — как после пустой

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
        // Название или пояснение поверх таблицы, а не её шапка.
        flush();
        sheetBlocks.push({ kind: "text", text: filled[0]!, loc: { sheet, rowStart: rowNo, rowEnd: rowNo, cellRange: range } });
        gap = true;
        return;
      }
      const hasNumbers = cells.some((c) => typeof c.value === "number");
      if (!header || (gap && !hasNumbers)) {
        flush();
        // Без пустых ячеек в конце (часто просто отформатированы), пропуски внутри — буквой столбца.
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
