import { describe, expect, it } from "vitest";
import { SentinelFilter, extractMarkers, sanitizeAnswer } from "../src/rag/citations.js";
import { NOT_FOUND_TOKEN } from "../src/rag/prompts.js";

describe("citations", () => {
  it("extracts citation numbers", () => {
    expect(extractMarkers("Срок 30 дней [1]. Неустойка [2, 3][2].")).toEqual([1, 2, 3]);
  });
  it("removes citations of non-existent sources", () => {
    const r = sanitizeAnswer("Факт A [1]. Факт B [7]. Факт C [2, 9].", 3);
    expect(r.text).toBe("Факт A [1]. Факт B . Факт C [2].");
    expect(r.used).toEqual([1, 2]);
  });
});

describe("SentinelFilter", () => {
  const run = (deltas: string[]) => {
    let out = "";
    const f = new SentinelFilter(NOT_FOUND_TOKEN, (s) => (out += s));
    deltas.forEach((d) => f.push(d));
    f.end();
    return { out, matched: f.matched };
  };
  it("hides a refusal marker that arrives in parts", () => {
    expect(run(["[[NOT", "_FOU", "ND]]"])).toEqual({ out: "", matched: true });
  });
  it("passes a normal answer through intact", () => {
    expect(run(["Срок поставки", " — 30 дней [1]."])).toEqual({ out: "Срок поставки — 30 дней [1].", matched: false });
  });
  it("passes an answer that starts with a citation", () => {
    expect(run(["[1", "] Срок"])).toEqual({ out: "[1] Срок", matched: false });
  });
});
