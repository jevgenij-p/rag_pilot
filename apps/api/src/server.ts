import multipart from "@fastify/multipart";
import Fastify from "fastify";
import { ZodError } from "zod";
import { flushActivity, logEvent, startPruning } from "./activity.js";
import { MSG } from "./activity-text.js";
import { requireApiKey } from "./auth.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./migrate.js";
import { teiHealthy } from "./rag/tei.js";
import { activityRoutes } from "./routes/activity.js";
import { chatRoutes } from "./routes/chat.js";
import { documentRoutes } from "./routes/documents.js";
import { settingsRoutes } from "./routes/settings.js";

const app = Fastify({ logger: { level: config.NODE_ENV === "production" ? "info" : "debug" }, bodyLimit: 1024 * 1024 });

await app.register(multipart, { limits: { files: 20, fileSize: config.MAX_UPLOAD_MB * 1024 * 1024 } });

app.addHook("onRequest", async (req, reply) => {
  if (req.url.startsWith("/api/") && !req.url.startsWith("/api/health")) await requireApiKey(req, reply);
});

app.setErrorHandler((err, req, reply) => {
  if (err instanceof ZodError) return reply.code(400).send({ error: "bad_request", issues: err.issues });
  req.log.error(err);
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  return reply.code(status).send({ error: status >= 500 ? "internal_error" : "request_error", message: err instanceof Error ? err.message : String(err) });
});

/** Readiness check of all dependencies (no key required: for monitoring and the docker healthcheck). */
app.get("/api/health", async () => {
  const db = await pool.query("SELECT 1").then(() => true, () => false);
  const docling = await fetch(`${config.DOCLING_URL}/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
  const [embed, rerank] = await Promise.all([teiHealthy(config.EMBED_URL), teiHealthy(config.RERANK_URL)]);
  return { ok: db && docling && embed && rerank, db, docling, embed, rerank, llm: { provider: config.LLM_PROVIDER, model: config.LLM_MODEL } };
});

await app.register(documentRoutes);
await app.register(chatRoutes);
await app.register(settingsRoutes);
await app.register(activityRoutes);

await migrate();
await app.listen({ host: config.API_HOST, port: config.API_PORT });
startPruning();
logEvent({ kind: "api_started", message: MSG.apiStarted(config.LLM_PROVIDER, config.LLM_MODEL) });

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await app.close();
    await flushActivity();
    await pool.end();
    process.exit(0);
  });
}
