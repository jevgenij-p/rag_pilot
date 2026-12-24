import { describe, expect, it } from "vitest";
import { Env } from "../src/config.js";
import { settingDefaults, settingValues, settingsWarnings } from "../src/settings.js";
import type { SettingsResponse, TeiInfo } from "../src/types.js";

const SECRETS = {
  API_KEY: "secret-api-key-0123456789",
  DATABASE_URL: "postgres://rag:db-password-xyz@localhost:5432/rag",
  ANTHROPIC_API_KEY: "sk-ant-secret-value",
  OPENAI_API_KEY: "sk-openai-secret-value",
  OPENAI_BASE_URL: "https://proxy.example/v1?token=url-token-secret",
};
const cfg = (over: Record<string, string> = {}) => Env.parse({ ...SECRETS, ...over });

const tei = (over: Partial<TeiInfo> = {}): TeiInfo => ({
  model_id: "m", model_dtype: "float32", max_input_length: 2048, max_batch_tokens: 2048,
  max_batch_requests: 4, max_client_batch_size: 64, auto_truncate: true, version: "1.8.3", ...over,
});
const ok: SettingsResponse["services"] = { embed: tei({ max_client_batch_size: 32, max_input_length: 4096 }), rerank: tei(), docling: null, hnswEfSearch: 40 };

describe("settings", () => {
  it("не отдаёт секреты: ни ключи, ни DATABASE_URL, ни адрес OpenAI-совместимого API", () => {
    const values = settingValues(cfg());
    const json = JSON.stringify(values);
    for (const s of Object.values(SECRETS)) expect(json).not.toContain(s);
    for (const k of ["API_KEY", "DATABASE_URL", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL", "POSTGRES_PASSWORD"]) {
      expect(values).not.toHaveProperty(k);
    }
    expect(values.OPENAI_BASE_URL_SET).toBe(true);
  });

  it("значения по умолчанию берутся из схемы, константы кода — как в коде", () => {
    const d = settingDefaults();
    expect(d).toMatchObject({ RETRIEVE_CANDIDATES: 40, RERANK_TOP_N: 6, MIN_RERANK_SCORE: 0.2, CHUNK_MAX_TOKENS: 450, OPENAI_BASE_URL_SET: false });
    expect(d).toMatchObject({ RRF_K: 60, FULLTEXT_CONFIG: "simple", DOCLING_TABLE_MODE: "accurate", DOCLING_DO_OCR: true, TEI_TIMEOUT_MS: 120000 });
    expect(settingValues(cfg({ RETRIEVE_CANDIDATES: "12" })).RETRIEVE_CANDIDATES).toBe(12);
  });

  it("без конфликтов — без предупреждений", () => {
    expect(settingsWarnings(cfg({ RETRIEVE_CANDIDATES: "12" }), ok)).toEqual([]);
  });

  it("находит несовместимые сочетания", () => {
    const codes = (over: Record<string, string>, services = ok) => settingsWarnings(cfg(over), services).map((w) => w.code);
    expect(codes({ RETRIEVE_CANDIDATES: "80" })).toEqual(expect.arrayContaining(["rerank_client_batch", "hnsw_ef_search"]));
    expect(codes({ RETRIEVE_CANDIDATES: "40" }, { ...ok, rerank: tei({ max_client_batch_size: 32 }) })).toEqual(["rerank_client_batch"]);
    expect(codes({ EMBED_BATCH: "64" })).toEqual(["embed_client_batch"]);
    expect(codes({ CHUNK_MAX_TOKENS: "3000" })).toEqual(["chunk_vs_rerank_input"]);
    expect(codes({ RERANK_TOP_N: "8", RETRIEVE_CANDIDATES: "5" })).toEqual(["top_n_vs_candidates"]);
    expect(codes({ CHUNK_OVERLAP_TOKENS: "450" })).toEqual(["overlap_vs_chunk"]);
    expect(settingsWarnings(cfg({ RETRIEVE_CANDIDATES: "80" }), ok)[0]).toMatchObject({ key: "RETRIEVE_CANDIDATES", value: 80, limit: 64 });
  });

  it("недоступный сервис не даёт ложных предупреждений", () => {
    const down = { embed: null, rerank: null, docling: null, hnswEfSearch: null };
    expect(settingsWarnings(cfg({ RETRIEVE_CANDIDATES: "80" }), down)).toEqual([]);
  });
});
