import { type Config, Env } from "./config.js";
import { DOCLING_OPTIONS } from "./parsing/docling.js";
import { RETRIEVAL_CONSTANTS } from "./rag/retrieval.js";
import { TEI_TIMEOUT_MS } from "./rag/tei.js";
import type { SettingValue, SettingsResponse, SettingsWarning } from "./types.js";

/**
 * .env parameters shown on the Settings page. An allowlist rather than "everything except secrets",
 * so a new secret parameter cannot leak into the response by accident. Never add keys, passwords or DATABASE_URL here.
 */
export const ENV_SETTING_KEYS = [
  "OCR_LANGS",
  "CHUNK_MAX_TOKENS",
  "CHUNK_OVERLAP_TOKENS",
  "EMBED_BATCH",
  "DOCLING_TIMEOUT_MS",
  "MAX_UPLOAD_MB",
  "WORKER_POLL_MS",
  "RETRIEVE_CANDIDATES",
  "RERANK_TOP_N",
  "MIN_RERANK_SCORE",
  "STRICT_CITATIONS",
  "QUERY_REWRITE",
  "LLM_PROVIDER",
  "LLM_MODEL",
  "LLM_EFFORT",
  "LLM_MAX_TOKENS",
] as const satisfies readonly (keyof Config)[];

/** Settings hardcoded in the source (not configurable via .env). */
export const CODE_SETTINGS: Record<string, SettingValue> = {
  DOCLING_DO_OCR: DOCLING_OPTIONS.doOcr,
  DOCLING_TABLE_MODE: DOCLING_OPTIONS.tableMode,
  RRF_K: RETRIEVAL_CONSTANTS.rrfK,
  FULLTEXT_CONFIG: RETRIEVAL_CONSTANTS.tsConfig,
  TEI_TIMEOUT_MS,
};

function pick(cfg: Config): Record<string, SettingValue> {
  const out: Record<string, SettingValue> = {};
  for (const k of ENV_SETTING_KEYS) out[k] = cfg[k];
  // The OpenAI-compatible API URL may contain a token — expose only whether it is set
  out.OPENAI_BASE_URL_SET = Boolean(cfg.OPENAI_BASE_URL);
  return { ...out, ...CODE_SETTINGS };
}

export function settingValues(cfg: Config): Record<string, SettingValue> {
  return pick(cfg);
}

/** Defaults come from the same zod schema as the running configuration. */
export function settingDefaults(): Record<string, SettingValue> {
  return pick(Env.parse({ API_KEY: "x".repeat(16), DATABASE_URL: "postgres://defaults" }));
}

/** Incompatible combinations that have caused, or will cause, failures or silent quality loss. */
export function settingsWarnings(cfg: Config, services: SettingsResponse["services"]): SettingsWarning[] {
  const w: SettingsWarning[] = [];
  const over = (code: SettingsWarning["code"], key: string, value: number, limit: number | null | undefined) => {
    if (limit !== null && limit !== undefined && value > limit) w.push({ code, key, value, limit });
  };
  over("rerank_client_batch", "RETRIEVE_CANDIDATES", cfg.RETRIEVE_CANDIDATES, services.rerank?.max_client_batch_size);
  over("embed_client_batch", "EMBED_BATCH", cfg.EMBED_BATCH, services.embed?.max_client_batch_size);
  over("hnsw_ef_search", "RETRIEVE_CANDIDATES", cfg.RETRIEVE_CANDIDATES, services.hnswEfSearch);
  over("chunk_vs_rerank_input", "CHUNK_MAX_TOKENS", cfg.CHUNK_MAX_TOKENS, services.rerank?.max_input_length);
  over("chunk_vs_embed_input", "CHUNK_MAX_TOKENS", cfg.CHUNK_MAX_TOKENS, services.embed?.max_input_length);
  over("top_n_vs_candidates", "RERANK_TOP_N", cfg.RERANK_TOP_N, cfg.RETRIEVE_CANDIDATES);
  if (cfg.CHUNK_OVERLAP_TOKENS >= cfg.CHUNK_MAX_TOKENS) {
    w.push({ code: "overlap_vs_chunk", key: "CHUNK_OVERLAP_TOKENS", value: cfg.CHUNK_OVERLAP_TOKENS, limit: cfg.CHUNK_MAX_TOKENS - 1 });
  }
  return w;
}
