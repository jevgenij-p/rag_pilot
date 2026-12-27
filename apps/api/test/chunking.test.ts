import { describe, expect, it } from "vitest";
import { chunkBlocks, mergeLocators, splitLong } from "../src/rag/chunking.js";
import type { Block } from "../src/types.js";

const opts = { maxTokens: 40, overlapTokens: 10 };

describe("chunkBlocks", () => {
  it("starts a new chunk at a heading and records the section path", () => {
    const blocks: Block[] = [
      { kind: "heading", text: "1. Общие положения", level: 1, loc: { page: 1 } },
      { kind: "text", text: "Первый абзац.", loc: { page: 1, paragraph: 1 } },
      { kind: "heading", text: "2. Ответственность", level: 1, loc: { page: 2 } },
      { kind: "heading", text: "2.1. Неустойка", level: 2, loc: { page: 2 } },
      { kind: "text", text: "Неустойка 0,1 % в день.", loc: { page: 2, paragraph: 2 } },
    ];
    const ch = chunkBlocks(blocks, "Договор.docx", opts);
    expect(ch).toHaveLength(2);
    expect(ch[0]!.contextHeader).toBe("[Договор.docx] 1. Общие положения");
    expect(ch[1]!.contextHeader).toBe("[Договор.docx] 2. Ответственность > 2.1. Неустойка");
    expect(ch[1]!.locator).toMatchObject({ page: 2, paragraph: 2, section: "2. Ответственность > 2.1. Неустойка" });
  });

  it("starts a new chunk at every slide", () => {
    const blocks: Block[] = [
      { kind: "text", text: "Слайд пять, конец.", loc: { slide: 5, paragraph: 1 } },
      { kind: "text", text: "ПРАВИЛА РЕРАНКИНГА", loc: { slide: 6, paragraph: 2 } },
      { kind: "text", text: "- Правило 1.", loc: { slide: 6, paragraph: 3 } },
      { kind: "text", text: "Слайд семь.", loc: { slide: 7, paragraph: 4 } },
    ];
    const ch = chunkBlocks(blocks, "deck.pptx", { maxTokens: 200, overlapTokens: 10 });
    expect(ch.map((c) => c.locator.slide)).toEqual([5, 6, 7]);
    expect(ch[1]!.text).toBe("ПРАВИЛА РЕРАНКИНГА\n- Правило 1.");
    expect(ch[1]!.locator.slideEnd).toBeUndefined();
  });

  it("respects the token limit and overlaps", () => {
    const blocks: Block[] = Array.from({ length: 6 }, (_, i) => ({
      kind: "text" as const,
      text: `Абзац номер ${i + 1} с некоторым текстом.`,
      loc: { page: i + 1, paragraph: i + 1 },
    }));
    const ch = chunkBlocks(blocks, "a.pdf", opts);
    expect(ch.length).toBeGreaterThan(1);
    for (const c of ch) expect(c.tokens).toBeLessThanOrEqual(opts.maxTokens + 15);
    expect(ch[0]!.locator.page).toBe(1);
    expect(ch[0]!.locator.pageEnd).toBeGreaterThan(1);
  });

  it("repeats the table header in every chunk and keeps the row range", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      text: `Поставка: ${400 + i}; Сумма: ${1000 * i}`,
      loc: { sheet: "2026", rowStart: i + 2, rowEnd: i + 2, cellRange: `A${i + 2}:B${i + 2}` },
    }));
    const ch = chunkBlocks([{ kind: "table", header: "Столбцы: Поставка | Сумма", rows, loc: { sheet: "2026" } }], "r.xlsx", opts);
    expect(ch.length).toBeGreaterThan(1);
    for (const c of ch) expect(c.text.startsWith("Столбцы: Поставка | Сумма")).toBe(true);
    expect(ch[0]!.locator).toMatchObject({ sheet: "2026", rowStart: 2 });
    expect(ch[0]!.locator.cellRange).toMatch(/^A2:B\d+$/);
  });
});

describe("helpers", () => {
  it("mergeLocators merges ranges", () => {
    expect(mergeLocators([{ page: 3 }, { page: 5 }, { page: 4 }])).toEqual({ page: 3, pageEnd: 5 });
  });
  it("splitLong splits long text by sentences", () => {
    const text = Array.from({ length: 20 }, (_, i) => `Предложение ${i}.`).join(" ");
    const parts = splitLong(text, 20);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(" ")).toBe(text);
  });
});
