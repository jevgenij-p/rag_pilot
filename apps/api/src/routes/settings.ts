import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { pool } from "../db.js";
import { settingDefaults, settingValues, settingsWarnings } from "../settings.js";
import type { SettingsResponse, TeiInfo } from "../types.js";

const startedAt = new Date(Date.now() - process.uptime() * 1000).toISOString();

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

async function teiInfo(url: string): Promise<TeiInfo | null> {
  const i = await getJson<TeiInfo & Record<string, unknown>>(`${url}/info`);
  if (!i) return null;
  return {
    model_id: i.model_id,
    model_dtype: i.model_dtype,
    max_input_length: i.max_input_length,
    max_batch_tokens: i.max_batch_tokens,
    max_batch_requests: i.max_batch_requests ?? null,
    max_client_batch_size: i.max_client_batch_size,
    auto_truncate: i.auto_truncate,
    version: i.version,
  };
}

/** Фактический hnsw.ef_search. Параметр появляется в сессии только после загрузки библиотеки pgvector. */
async function hnswEfSearch(): Promise<number | null> {
  const c = await pool.connect().catch(() => null);
  if (!c) return null;
  try {
    await c.query("SELECT '[1]'::vector");
    const { rows } = await c.query<{ v: string | null }>("SELECT current_setting('hnsw.ef_search', true) AS v");
    return rows[0]?.v ? Number(rows[0].v) : null;
  } catch {
    return null;
  } finally {
    c.release();
  }
}

export async function settingsRoutes(app: FastifyInstance) {
  /** Текущие настройки индексации и поиска (только чтение) + живые параметры сервисов + предупреждения. */
  app.get("/api/settings", async (): Promise<SettingsResponse> => {
    const [embed, rerank, docling, ef] = await Promise.all([
      teiInfo(config.EMBED_URL),
      teiInfo(config.RERANK_URL),
      getJson<Record<string, string>>(`${config.DOCLING_URL}/version`),
      hnswEfSearch(),
    ]);
    const services = { embed, rerank, docling, hnswEfSearch: ef };
    return {
      startedAt,
      values: settingValues(config),
      defaults: settingDefaults(),
      services,
      warnings: settingsWarnings(config, services),
    };
  });
}
