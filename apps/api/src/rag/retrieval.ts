import { config } from "../config.js";
import { pool, toVector } from "../db.js";
import type { Locator, Source } from "../types.js";
import { embed, rerank } from "./tei.js";

interface Row {
  id: string; // bigint arrives as a string
  document_id: string;
  file_name: string;
  version: number;
  locator: Locator;
  context_header: string;
  text: string;
  rrf: number;
}

/** Query for the full-text part: words joined with OR, letters and digits only (no tsquery injection). */
export function toOrTsQuery(q: string): string | null {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 32);
  return words.length ? [...new Set(words)].join(" | ") : null;
}

/** Hybrid search constants (shown on the Settings page). The full-text search configuration
 *  must match the chunks.tsv column in db/migrations/001_init.sql. */
export const RETRIEVAL_CONSTANTS = { rrfK: 60, tsConfig: "simple" } as const;

const HYBRID_SQL = `
WITH vec AS (
  SELECT c.id, row_number() OVER (ORDER BY c.embedding <=> $1::vector) AS r
  FROM chunks c JOIN documents d ON d.id = c.document_id AND d.status = 'ready'
  ORDER BY c.embedding <=> $1::vector
  LIMIT $2
),
kw AS (
  SELECT c.id, row_number() OVER (ORDER BY ts_rank_cd(c.tsv, q) DESC) AS r
  FROM chunks c
  JOIN documents d ON d.id = c.document_id AND d.status = 'ready',
  to_tsquery('${RETRIEVAL_CONSTANTS.tsConfig}', coalesce($3, '')) q
  WHERE $3 IS NOT NULL AND c.tsv @@ q
  ORDER BY ts_rank_cd(c.tsv, q) DESC
  LIMIT $2
),
fused AS (
  SELECT id, sum(1.0 / (${RETRIEVAL_CONSTANTS.rrfK} + r)) AS rrf
  FROM (SELECT * FROM vec UNION ALL SELECT * FROM kw) u
  GROUP BY id
)
SELECT c.id, c.document_id, d.file_name, d.version, c.locator, c.context_header, c.text, f.rrf
FROM fused f
JOIN chunks c ON c.id = f.id
JOIN documents d ON d.id = c.document_id
ORDER BY f.rrf DESC
LIMIT $2`;

export interface RetrievalResult {
  sources: Source[];
  topScore: number;
  candidates: number;
}

/**
 * Hybrid search (BGE-M3 vector + full-text) -> RRF fusion -> reranker
 * -> cut at the MIN_RERANK_SCORE threshold. An empty result means "not found" without calling the LLM.
 */
export async function retrieve(query: string): Promise<RetrievalResult> {
  const [qv] = await embed([query]);
  if (!qv) throw new Error("Empty query embedding");
  const { rows } = await pool.query<Row>(HYBRID_SQL, [toVector(qv), config.RETRIEVE_CANDIDATES, toOrTsQuery(query)]);
  if (!rows.length) return { sources: [], topScore: 0, candidates: 0 };

  const hits = await rerank(query, rows.map((r) => `${r.context_header}\n${r.text}`));
  const topScore = hits[0]?.score ?? 0;
  const sources: Source[] = hits
    .filter((h) => h.score >= config.MIN_RERANK_SCORE)
    .slice(0, config.RERANK_TOP_N)
    .map((h, i) => {
      const r = rows[h.index]!;
      return {
        n: i + 1,
        chunkId: Number(r.id),
        documentId: r.document_id,
        fileName: r.file_name,
        version: r.version,
        locator: r.locator,
        text: r.text,
        score: Number(h.score.toFixed(4)),
      };
    });
  return { sources, topScore, candidates: rows.length };
}
