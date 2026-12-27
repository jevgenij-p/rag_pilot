import { config } from "../config.js";

/** Timeout of a single TEI embed/rerank call (ms). */
export const TEI_TIMEOUT_MS = 120_000;

/** POST to a TEI service with errors that name the service and the cause instead of a bare "fetch failed". */
async function teiPost(name: string, url: string, body: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TEI_TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new Error(`${name}: no response within ${TEI_TIMEOUT_MS / 1000} s`);
    throw new Error(`${name} is not reachable (${e instanceof Error ? e.message : String(e)}); is the container running?`);
  }
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
  return res;
}

/** Hugging Face Text Embeddings Inference client: BGE-M3 embeddings. onProgress is called after every batch. */
export async function embed(texts: string[], onProgress?: (done: number, total: number) => void): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += config.EMBED_BATCH) {
    const batch = texts.slice(i, i + config.EMBED_BATCH);
    const res = await teiPost("TEI embed", `${config.EMBED_URL}/embed`, { inputs: batch, normalize: true, truncate: true });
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
  const res = await teiPost("TEI rerank", `${config.RERANK_URL}/rerank`, { query, texts, truncate: true, raw_scores: false, return_text: false });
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
