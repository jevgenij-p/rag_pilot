import { config } from "../config.js";

/** Таймаут одного вызова TEI embed/rerank (мс). */
export const TEI_TIMEOUT_MS = 120_000;

/** Клиент Hugging Face Text Embeddings Inference: эмбеддинги BGE-M3. */
export async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += config.EMBED_BATCH) {
    const batch = texts.slice(i, i + config.EMBED_BATCH);
    const res = await fetch(`${config.EMBED_URL}/embed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inputs: batch, normalize: true, truncate: true }),
      signal: AbortSignal.timeout(TEI_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`TEI embed: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
    out.push(...((await res.json()) as number[][]));
  }
  return out;
}

export interface RerankHit {
  index: number;
  score: number;
}

/** Клиент TEI /rerank: bge-reranker-v2-m3, оценка 0..1 (sigmoid). */
export async function rerank(query: string, texts: string[]): Promise<RerankHit[]> {
  if (!texts.length) return [];
  const res = await fetch(`${config.RERANK_URL}/rerank`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, texts, truncate: true, raw_scores: false, return_text: false }),
    signal: AbortSignal.timeout(TEI_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`TEI rerank: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
  return ((await res.json()) as RerankHit[]).sort((a, b) => b.score - a.score);
}

export async function teiHealthy(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}
