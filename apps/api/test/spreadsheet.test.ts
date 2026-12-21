import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSpreadsheet } from "../src/parsing/spreadsheet.js";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "rag-xlsx-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function write(name: string, fill: (ws: ExcelJS.Worksheet) => void): Promise<string> {
  const wb = new ExcelJS.Workbook();
  fill(wb.addWorksheet("Лист1"));
  const path = join(dir, name);
  await wb.xlsx.writeFile(path);
  return path;
}

describe("parseSpreadsheet", () => {
  it("обычная таблица: первая строка — шапка, строка с одной ячейкой внутри данных остаётся строкой", async () => {
    const path = await write("plain.xlsx", (ws) => {
      ws.addRow(["Поставка", "Сумма", "Примечание"]);
      ws.addRow(["418", 12400, "срочно"]);
      ws.addRow(["419", null, null]);
    });
    const { blocks } = await parseSpreadsheet(path, "xlsx", "plain.xlsx");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "table"]);
    const t = blocks[1]!;
    expect(t.kind === "table" && t.header).toBe("Столбцы: Поставка | Сумма | Примечание");
    expect(t.kind === "table" && t.rows.map((r) => r.text)).toEqual(["Поставка: 418; Сумма: 12400; Примечание: срочно", "Поставка: 419"]);
    expect(t.kind === "table" && t.rows[0]!.loc).toEqual({ sheet: "Лист1", rowStart: 2, rowEnd: 2, cellRange: "A2:C2" });
  });

  it("план: объединённое название -> абзац, блоки после пустых строк — отдельные таблицы со своей шапкой", async () => {
    const path = await write("plan.xlsx", (ws) => {
      ws.addRow(["План тренировок. Цикл 1"]);
      ws.mergeCells("A1:D1");
      ws.addRow([]);
      ws.addRow(["День 1", "Верх", "28.09.2026", "7.12.2026"]);
      ws.addRow([1, "Тяга блока", "45(10,10)", "53(8,8)"]);
      ws.addRow([]);
      ws.addRow(["День 2", "Ноги", "29.09.2026", "22.12.2026"]);
      ws.addRow([1, "Приседания", "50(10,10)", "60(8,8)"]);
      ws.addRow([]);
      ws.addRow([2, "Выпады", "30(10,10)", "35(8,8)"]); // пустая строка внутри данных
    });
    const { blocks } = await parseSpreadsheet(path, "xlsx", "plan.xlsx");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "text", "table", "table"]);
    expect(blocks[1]).toMatchObject({ text: "План тренировок. Цикл 1", loc: { sheet: "Лист1", rowStart: 1 } });
    const day2 = blocks[3]!;
    expect(day2.kind === "table" && day2.header).toBe("Столбцы: День 2 | Ноги | 29.09.2026 | 22.12.2026");
    expect(day2.kind === "table" && day2.rows.map((r) => r.text)).toEqual([
      "День 2: 1; Ноги: Приседания; 29.09.2026: 50(10,10); 22.12.2026: 60(8,8)",
      "День 2: 2; Ноги: Выпады; 29.09.2026: 30(10,10); 22.12.2026: 35(8,8)",
    ]);
    expect(day2.kind === "table" && day2.rows[1]!.loc).toMatchObject({ rowStart: 9, cellRange: "A9:D9" });
  });
});
