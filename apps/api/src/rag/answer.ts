import { config } from "../config.js";
import { getLlm } from "../llm/index.js";
import type { ChatTurn } from "../llm/types.js";
import type { AnswerResult, Citation, Source } from "../types.js";
import { SentinelFilter, sanitizeAnswer } from "./citations.js";
import { formatLocator } from "./locator.js";
import { NOT_FOUND_TOKEN, REWRITE_SYSTEM_PROMPT, notFoundMessage } from "./prompts.js";
import { retrieve } from "./retrieval.js";

export type AnswerEvent =
  | { type: "stage"; stage: "rewrite" | "search" | "generate" }
  | { type: "sources"; sources: Source[] }
  | { type: "delta"; text: string }
  | { type: "done"; result: AnswerResult };

/**
 * Answer pipeline (Advanced RAG + elements of Corrective RAG):
 * query rewrite -> hybrid search -> reranking -> threshold -> generation with citations
 * -> citation check -> answer or an honest "not found".
 */
export async function answer(
  question: string,
  history: ChatTurn[] = [],
  onEvent: (e: AnswerEvent) => void = () => {},
): Promise<AnswerResult> {
  const t0 = Date.now();
  const llm = getLlm();
  const finish = (r: Omit<AnswerResult, "latencyMs">): AnswerResult => {
    const result = { ...r, latencyMs: Date.now() - t0 };
    onEvent({ type: "done", result });
    return result;
  };

  // 1. Standalone search query that takes the conversation history into account
  let searchQuery = question;
  if (history.length && config.QUERY_REWRITE) {
    onEvent({ type: "stage", stage: "rewrite" });
    try {
      const convo = history.map((t) => `${t.role}: ${t.content}`).join("\n");
      const q = await llm.complete(REWRITE_SYSTEM_PROMPT, `${convo}\nuser: ${question}`);
      if (q && q.length < 500) searchQuery = q;
    } catch {
      /* on failure, search with the original question */
    }
  }

  // 2. Retrieval: empty after the threshold -> "not found" without calling the LLM
  onEvent({ type: "stage", stage: "search" });
  const { sources, topScore } = await retrieve(searchQuery);
  const notFound = () =>
    finish({ status: "not_found", answer: notFoundMessage(question), sources, citations: [], searchQuery, topScore, model: undefined });
  if (!sources.length) return notFound();
  onEvent({ type: "sources", sources });

  // 3. Generation only from the retrieved excerpts
  onEvent({ type: "stage", stage: "generate" });
  const filter = new SentinelFilter(NOT_FOUND_TOKEN, (text) => onEvent({ type: "delta", text }));
  const gen = await llm.generate({
    question,
    history,
    sources: sources.map((s) => ({ n: s.n, title: [s.fileName, formatLocator(s.locator)].filter(Boolean).join(" — "), text: s.text })),
    onText: (d) => filter.push(d),
  });
  filter.end();
  if (filter.matched || gen.text.trim() === NOT_FOUND_TOKEN) return notFound();

  // 4. Citation check: only existing sources; no citations means refusal (STRICT_CITATIONS)
  const { text, used } = sanitizeAnswer(gen.text, sources.length);
  const byN = new Map<number, Citation>();
  for (const c of gen.citations) {
    if (c.n < 1 || c.n > sources.length) continue;
    const prev = byN.get(c.n);
    byN.set(c.n, { n: c.n, quote: prev?.quote ?? c.quote });
  }
  for (const n of used) if (!byN.has(n)) byN.set(n, { n });
  const citations = [...byN.values()].sort((a, b) => a.n - b.n);
  if (!text || (config.STRICT_CITATIONS && !citations.length)) return notFound();

  return finish({ status: "answered", answer: text, sources, citations, searchQuery, topScore, model: gen.model });
}
