import { describe, expect, it } from "vitest";
import { doclingToBlocks, type DoclingJson } from "../src/parsing/docling.js";
import { textToBlocks } from "../src/parsing/text.js";
import { formatLocator } from "../src/rag/locator.js";

const doc: DoclingJson = {
  body: { children: [{ $ref: "#/texts/0" }, { $ref: "#/texts/1" }, { $ref: "#/groups/0" }, { $ref: "#/tables/0" }, { $ref: "#/texts/4" }] },
  texts: [
    { label: "section_header", level: 1, text: "Раздел 5", prov: [{ page_no: 7 }] },
    { label: "text", text: "Поставщик уплачивает неустойку.", prov: [{ page_no: 7 }] },
    { label: "list_item", text: "пункт один", prov: [{ page_no: 7 }] },
    { label: "list_item", text: "пункт два", prov: [{ page_no: 8 }] },
    { label: "page_footer", text: "стр. 8", prov: [{ page_no: 8 }] },
  ],
  groups: [{ label: "list", children: [{ $ref: "#/texts/2" }, { $ref: "#/texts/3" }] }],
  tables: [{ label: "table", prov: [{ page_no: 8 }], data: { grid: [[{ text: "Поставка" }, { text: "Сумма" }], [{ text: "418" }, { text: "12 400" }]] } }],
  pages: { "1": {}, "2": {} },
};

describe("doclingToBlocks", () => {
  it("walks the document in reading order, skips headers and footers", () => {
    const { blocks, pageCount } = doclingToBlocks(doc, "pdf");
    expect(pageCount).toBe(2);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "text", "text", "text", "table"]);
    expect(blocks[2]).toMatchObject({ text: "- пункт один", loc: { page: 7, paragraph: 2 } });
    const table = blocks[4];
    expect(table?.kind === "table" && table.rows[0]?.text).toBe("| 418 | 12 400 |");
  });
  it("skips the furniture layer (DOCX headers and footers)", () => {
    const doc: DoclingJson = {
      body: { children: [{ $ref: "#/texts/0" }, { $ref: "#/groups/0" }] },
      texts: [
        { label: "text", text: "Основной текст." },
        { label: "text", text: "Стр. 1", content_layer: "furniture" },
      ],
      groups: [{ label: "section", content_layer: "furniture", children: [{ $ref: "#/texts/1" }] }],
    } as DoclingJson;
    const { blocks } = doclingToBlocks(doc, "docx");
    expect(blocks.map((b) => b.kind === "text" && b.text)).toEqual(["Основной текст."]);
  });

  it("records the slide number for PPTX", () => {
    const { blocks } = doclingToBlocks(doc, "pptx");
    expect(blocks[1]?.loc).toMatchObject({ slide: 7 });
  });
});

describe("textToBlocks", () => {
  it("Markdown: headings and paragraphs with line numbers", () => {
    const { blocks } = textToBlocks("# Заголовок\n\nСтрока 1\nСтрока 2\n\n## Под\nТекст", true);
    expect(blocks).toEqual([
      { kind: "heading", text: "Заголовок", level: 1, loc: { line: 1 } },
      { kind: "text", text: "Строка 1\nСтрока 2", loc: { line: 3, lineEnd: 4 } },
      { kind: "heading", text: "Под", level: 2, loc: { line: 6 } },
      { kind: "text", text: "Текст", loc: { line: 7, lineEnd: 7 } },
    ]);
  });

  it("TXT: a long paragraph without blank lines keeps the number of each line", () => {
    const log = Array.from({ length: 60 }, (_, i) => `Строка журнала ${i + 1}: обычная запись без особых событий.`).join("\n");
    const { blocks } = textToBlocks(log, false);
    expect(blocks).toHaveLength(60);
    expect(blocks[36]).toEqual({ kind: "text", text: "Строка журнала 37: обычная запись без особых событий.", loc: { line: 37 } });
  });
});

describe("formatLocator", () => {
  it("formats different locator types", () => {
    expect(formatLocator({ page: 3, pageEnd: 4, section: "5.2" })).toBe("стр. 3–4, раздел «5.2»");
    expect(formatLocator({ sheet: "2026", rowStart: 12, rowEnd: 12, cellRange: "A12:F12" })).toBe("лист «2026», строка 12 (A12:F12)");
  });
});
