import { describe, expect, it } from "vitest";
import { MSG, ProgressSteps, Throttle, formatBytes, formatMs, truncate } from "../src/activity-text.js";
import { parserKind } from "../src/parsing/index.js";

describe("activity text helpers", () => {
  it("formats durations like the web client", () => {
    expect(formatMs(4200)).toBe("4.2 s");
    expect(formatMs(42_000)).toBe("42 s");
    expect(formatMs(725_000)).toBe("12 min 5 s");
    expect(formatMs(3_720_000)).toBe("1 h 02 min");
    expect(formatMs(-5)).toBe("0.0 s");
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(182_000)).toBe("178 KB");
    expect(formatBytes(3_400_000)).toBe("3.2 MB");
  });

  it("truncates long single-line text", () => {
    expect(truncate("a\n  b")).toBe("a b");
    const t = truncate("x".repeat(500), 100);
    expect(t).toHaveLength(100);
    expect(t.endsWith("…")).toBe(true);
  });

  it("throttle lets the first action through only after a full interval, then once per interval", () => {
    let now = 1000;
    const th = new Throttle(300, () => now);
    expect(th.ready()).toBe(false);
    now = 1299;
    expect(th.ready()).toBe(false);
    now = 1300;
    expect(th.ready()).toBe(true);
    now = 1500;
    expect(th.ready()).toBe(false);
    now = 1600;
    expect(th.ready()).toBe(true);
  });

  it("progress steps report once per crossed fraction and never at 100 %", () => {
    const steps = new ProgressSteps(100);
    const reported = [16, 32, 48, 64, 80, 96, 100].filter((d) => steps.next(d));
    expect(reported).toEqual([32, 64, 80]);
  });

  it("progress steps report a jump over several fractions once", () => {
    const steps = new ProgressSteps(100);
    expect(steps.next(60)).toBe(true);
    expect(steps.next(70)).toBe(false);
    expect(steps.next(75)).toBe(true);
  });

  it("parser kind matches the parser routing", () => {
    expect(parserKind("xlsx")).toBe("spreadsheet");
    expect(parserKind("csv")).toBe("spreadsheet");
    expect(parserKind("md")).toBe("text");
    expect(parserKind("pdf")).toBe("docling");
    expect(parserKind("image")).toBe("docling");
  });
});

describe("activity messages", () => {
  it("shows the attempt number only on retries", () => {
    expect(MSG.ingestStarted("a.pdf", 1, 3)).toBe("Indexing “a.pdf” started");
    expect(MSG.ingestStarted("a.pdf", 2, 3)).toBe("Indexing “a.pdf” started (attempt 2 of 3)");
    expect(MSG.failedRetry("a.pdf", 1, 3, "Docling: HTTP 500", 1)).toBe(
      "Indexing “a.pdf” failed (attempt 1 of 3), retrying in 1 min: Docling: HTTP 500",
    );
    expect(MSG.failedFinal("a.pdf", 3, "timeout")).toBe("Indexing “a.pdf” failed after 3 attempts: timeout");
  });

  it("summarizes ready documents and replaced versions", () => {
    expect(MSG.ready("a.pdf", 1, 4200, 0)).toBe("“a.pdf” is ready: 1 chunk, indexed in 4.2 s");
    expect(MSG.ready("a.pdf", 812, 2_160_000, 1)).toBe("“a.pdf” is ready: 812 chunks, indexed in 36 min 0 s; 1 older version no longer searched");
    expect(MSG.parsed("a.pdf", undefined, 3, 1000)).toBe("Parsed “a.pdf” in 1.0 s: 3 chunks");
  });

  const base = { latencyMs: 8200, sources: 6, documents: 2, citations: 3, topScore: 0.412, threshold: 0.2, model: "claude-opus-5-5" };

  it("describes an answered question without its text", () => {
    expect(MSG.answerResult("chat", { ...base, status: "answered" })).toBe(
      "Chat: answered in 8.2 s — 3 citations from 6 excerpts in 2 documents (best score 0.41, claude-opus-5-5)",
    );
  });

  it("distinguishes a threshold refusal (no LLM call) from a model refusal", () => {
    expect(MSG.answerResult("api", { ...base, status: "not_found", sources: 0, documents: 0, citations: 0, topScore: 0.12, latencyMs: 900 })).toBe(
      "API query: not found in 0.9 s — best score 0.12 is below the threshold 0.20, the LLM was not called",
    );
    expect(MSG.answerResult("chat", { ...base, status: "not_found", citations: 0 })).toBe(
      "Chat: not found in 8.2 s — the model found no supported answer in 6 excerpts",
    );
  });
});
