import { useEffect, useState } from "react";
import { api } from "../api";
import { formatDuration } from "../locator";
import type { SettingValue, SettingsResponse, SettingsWarning, TeiInfo } from "../types";

/** How to change: env — edit .env and restart the API and worker; reindex — additionally reindex documents. */
type Applies = "env" | "reindex" | "code";
interface Meta { key: string; label: string; effect: string; applies: Applies; unit?: "ms" }

const SECTIONS: { title: string; items: Meta[] }[] = [
  {
    title: "Indexing",
    items: [
      { key: "OCR_LANGS", label: "OCR languages", effect: "Languages for scanned pages. A wrong language gives garbage text.", applies: "reindex" },
      { key: "CHUNK_MAX_TOKENS", label: "Chunk size, tokens", effect: "Larger: more context per chunk, less precise search, slower rerank. Smaller: more precise, but facts may split.", applies: "reindex" },
      { key: "CHUNK_OVERLAP_TOKENS", label: "Chunk overlap, tokens", effect: "Keeps facts on chunk borders. More overlap means more chunks and slower indexing.", applies: "reindex" },
      { key: "EMBED_BATCH", label: "Embedding batch", effect: "Chunks per embed request. Little effect on speed: TEI splits by its own batch limit.", applies: "env" },
      { key: "DOCLING_TIMEOUT_MS", label: "Docling timeout", effect: "Limit for parsing one file. A 270-page scan takes ~35 min on the laptop.", applies: "env", unit: "ms" },
      { key: "DOCLING_TABLE_MODE", label: "Table mode", effect: "accurate parses PDF tables better than fast, but slower.", applies: "code" },
      { key: "DOCLING_DO_OCR", label: "OCR", effect: "Recognize text in images and scans.", applies: "code" },
      { key: "MAX_UPLOAD_MB", label: "Max upload, MB", effect: "Largest file accepted.", applies: "env" },
      { key: "WORKER_POLL_MS", label: "Worker poll interval", effect: "How soon the worker picks up a new upload.", applies: "env", unit: "ms" },
    ],
  },
  {
    title: "Retrieval",
    items: [
      { key: "RETRIEVE_CANDIDATES", label: "Candidates for rerank", effect: "Fewer: faster, but the right chunk may be missed. Main latency factor on CPU (~2–3 s per candidate on the laptop).", applies: "env" },
      { key: "RERANK_TOP_N", label: "Sources sent to the LLM", effect: "More: fuller answers to complex questions, more noise, more LLM tokens.", applies: "env" },
      { key: "MIN_RERANK_SCORE", label: "Relevance threshold", effect: "“Not found” threshold. Higher: more honest and more false refusals. Lower: risk of answering from irrelevant chunks. Calibrate with pnpm eval.", applies: "env" },
      { key: "RRF_K", label: "RRF constant", effect: "How vector and full-text rankings are fused.", applies: "code" },
      { key: "FULLTEXT_CONFIG", label: "Full-text dictionary", effect: "simple: no stemming, word forms are different words; vector search compensates.", applies: "code" },
      { key: "TEI_TIMEOUT_MS", label: "Embed/rerank timeout", effect: "A request fails if rerank of all candidates takes longer.", applies: "code", unit: "ms" },
    ],
  },
  {
    title: "Answer generation",
    items: [
      { key: "LLM_PROVIDER", label: "LLM provider", effect: "anthropic or any OpenAI-compatible API.", applies: "env" },
      { key: "LLM_MODEL", label: "LLM model", effect: "Quality vs speed and cost: Opus best, Sonnet and Haiku cheaper and faster.", applies: "env" },
      { key: "LLM_EFFORT", label: "Effort", effect: "Reasoning depth. medium/high help when several chunks must be combined; slower and costlier.", applies: "env" },
      { key: "LLM_MAX_TOKENS", label: "Max answer tokens", effect: "Matters only if answers hit the limit.", applies: "env" },
      { key: "STRICT_CITATIONS", label: "Strict citations", effect: "An answer without a single citation is replaced with “not found”.", applies: "env" },
      { key: "QUERY_REWRITE", label: "Query rewrite", effect: "Follow-up questions are rewritten with chat history. One extra LLM call, only in a dialog.", applies: "env" },
    ],
  },
];

const APPLIES: Record<Applies, { text: string; title: string }> = {
  env: { text: ".env + restart", title: "Change in .env, then restart the API and the worker" },
  reindex: { text: ".env + reindex", title: "Change in .env, restart the API and the worker, then reindex documents" },
  code: { text: "code", title: "Hardcoded; changing it needs a code change" },
};

function show(v: SettingValue | undefined, unit?: "ms"): string {
  if (v === undefined || v === null) return "—";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (unit === "ms" && typeof v === "number") return formatDuration(v);
  if (v === "") return "(engine default)";
  return String(v);
}

function warningText(w: SettingsWarning): string {
  switch (w.code) {
    case "rerank_client_batch": return `RETRIEVE_CANDIDATES (${w.value}) exceeds rerank max client batch (${w.limit}): every question will fail with HTTP 413.`;
    case "embed_client_batch": return `EMBED_BATCH (${w.value}) exceeds embed max client batch (${w.limit}): indexing will fail with HTTP 413.`;
    case "hnsw_ef_search": return `RETRIEVE_CANDIDATES (${w.value}) exceeds hnsw.ef_search (${w.limit}): vector search returns at most ${w.limit} candidates.`;
    case "chunk_vs_rerank_input": return `CHUNK_MAX_TOKENS (${w.value}) exceeds rerank max input (${w.limit} tokens): chunks are silently truncated for reranking.`;
    case "chunk_vs_embed_input": return `CHUNK_MAX_TOKENS (${w.value}) exceeds embed max input (${w.limit} tokens): chunks are silently truncated for embedding.`;
    case "top_n_vs_candidates": return `RERANK_TOP_N (${w.value}) exceeds RETRIEVE_CANDIDATES (${w.limit}): at most ${w.limit} sources reach the LLM.`;
    case "overlap_vs_chunk": return `CHUNK_OVERLAP_TOKENS (${w.value}) must be smaller than CHUNK_MAX_TOKENS (${w.limit + 1}).`;
  }
}

function TeiRow({ name, info }: { name: string; info: TeiInfo | null }) {
  if (!info) return <tr><td>{name}</td><td colSpan={6} className="st-bad">unavailable</td></tr>;
  return (
    <tr>
      <td>{name}</td><td>{info.model_id}</td><td>{info.model_dtype}</td>
      <td>{info.max_input_length}</td><td>{info.max_batch_tokens}</td><td>{info.max_client_batch_size}</td><td>{info.version}</td>
    </tr>
  );
}

export function SettingsView() {
  const [s, setS] = useState<SettingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.settings().then(setS, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main className="docs settings">
      <div className="docs-head">
        <div>
          <h2>Settings</h2>
          <div className="muted small">
            Read-only. Values of the API process, loaded at its start
            {s ? ` on ${new Date(s.startedAt).toLocaleString("en-GB")}` : ""}. The indexing worker reads <code>.env</code> at its
            own start — after editing <code>.env</code>, restart both. Reference: <code>docs/configuration.md</code>.
          </div>
        </div>
      </div>

      {error && <div className="notice notice-error"><strong>Error</strong><div>{error}</div></div>}
      {s && s.warnings.length > 0 && (
        <div className="notice notice-warn">
          <strong>Conflicting settings</strong>
          <ul className="report">{s.warnings.map((w) => <li key={w.code}>{warningText(w)}</li>)}</ul>
        </div>
      )}

      {s && SECTIONS.map((sec) => (
        <section key={sec.title} className="settings-section">
          <h3>{sec.title}</h3>
          <table className="table table-fixed">
            <colgroup><col style={{ width: "24%" }} /><col style={{ width: "14%" }} /><col /><col style={{ width: "13%" }} /></colgroup>
            <thead>
              <tr><th>Setting</th><th>Value</th><th>Effect</th><th>How to change</th></tr>
            </thead>
            <tbody>
              {sec.items.map((m) => {
                const v = s.values[m.key];
                const d = s.defaults[m.key];
                const changed = m.applies !== "code" && v !== d;
                return (
                  <tr key={m.key}>
                    <td>{m.label}<div className="small muted mono">{m.key}</div></td>
                    <td className="nowrap">
                      <strong>{show(v, m.unit)}</strong>
                      {changed && <div className="small st-wait">default: {show(d, m.unit)}</div>}
                    </td>
                    <td className="small">{m.effect}</td>
                    <td className="nowrap"><span className="small muted" title={APPLIES[m.applies].title}>{APPLIES[m.applies].text}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      {s && (
        <section className="settings-section">
          <h3>Models and services</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Service</th><th>Model</th><th>dtype</th><th title="Longer inputs are truncated">Max input</th>
                <th title="Tokens per internal batch (memory vs speed)">Batch tokens</th>
                <th title="Max texts per request">Client batch</th><th>Version</th>
              </tr>
            </thead>
            <tbody>
              <TeiRow name="Embeddings" info={s.services.embed} />
              <TeiRow name="Reranker" info={s.services.rerank} />
            </tbody>
          </table>
          <div className="small muted">
            Docling:{" "}
            {s.services.docling
              ? Object.entries(s.services.docling).filter(([k]) => k.startsWith("docling")).map(([k, v]) => `${k} ${v}`).join(" · ")
              : <span className="st-bad">unavailable</span>}
            {" · "}pgvector hnsw.ef_search: {show(s.services.hnswEfSearch)}
            {" · "}Memory limits and TEI flags are set in <code>docker-compose.yml</code>.
          </div>
        </section>
      )}
    </main>
  );
}
