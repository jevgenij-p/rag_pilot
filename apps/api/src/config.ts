import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

export const Env = z.object({
  NODE_ENV: z.string().default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().default(8080),
  API_KEY: z.string().min(16, "API_KEY должен содержать не менее 16 символов"),
  DATABASE_URL: z.string().min(1),

  STORAGE_DIR: z.string().default("./data/storage"),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(50),

  DOCLING_URL: z.string().url().default("http://localhost:5001"),
  DOCLING_TIMEOUT_MS: z.coerce.number().int().default(3_600_000),
  OCR_LANGS: z.string().default(""),
  EMBED_URL: z.string().url().default("http://localhost:8081"),
  RERANK_URL: z.string().url().default("http://localhost:8082"),
  EMBED_BATCH: z.coerce.number().int().positive().default(16),

  CHUNK_MAX_TOKENS: z.coerce.number().int().positive().default(450),
  CHUNK_OVERLAP_TOKENS: z.coerce.number().int().nonnegative().default(60),
  RETRIEVE_CANDIDATES: z.coerce.number().int().positive().default(40),
  RERANK_TOP_N: z.coerce.number().int().positive().default(6),
  MIN_RERANK_SCORE: z.coerce.number().min(0).max(1).default(0.2),
  STRICT_CITATIONS: bool.default("true"),
  QUERY_REWRITE: bool.default("true"),

  LLM_PROVIDER: z.enum(["anthropic", "openai"]).default("anthropic"),
  LLM_MODEL: z.string().default("claude-opus-5-5"),
  LLM_EFFORT: z.enum(["low", "medium", "high"]).default("low"),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().default(8000),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().optional(),

  WORKER_POLL_MS: z.coerce.number().int().positive().default(2000),
});

export type Config = z.infer<typeof Env>;

function load(): Config {
  const parsed = Env.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Ошибка конфигурации (.env):\n${issues}`);
  }
  return parsed.data;
}

export const config = load();
export const ocrLangs = config.OCR_LANGS.split(",").map((s) => s.trim()).filter(Boolean);
