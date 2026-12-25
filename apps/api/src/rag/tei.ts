import { config } from "../config.js";

/** Timeout of a single TEI embed/rerank call (ms). */
export const TEI_TIMEOUT_MS = 120_000;

/** Hugging Face Text Embeddings Inference client: BGE-M3 embeddings. onProgress is called after every batch. */
export async function embed(texts: string[], onProgress?: (done: number, total: number) => void): Promise<number[][]> {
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
    onProgress?.(out.length, texts.length);
  }
  return out;
}

export interface RerankHit {
  index: number;
  score: number;
}

/** TEI /rerank client: bge-reranker-v2-m3, score 0..1 (sigmoid). */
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
