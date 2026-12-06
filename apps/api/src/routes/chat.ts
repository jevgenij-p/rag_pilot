import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db.js";
import type { ChatTurn } from "../llm/types.js";
import { answer, type AnswerEvent } from "../rag/answer.js";

const HISTORY_TURNS = 6;

const QueryBody = z.object({
  question: z.string().trim().min(1).max(4000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).max(20).optional(),
});

const ChatBody = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000),
});

export async function chatRoutes(app: FastifyInstance) {
  /** Синхронный API для интеграций: вопрос -> JSON с ответом, статусом и источниками. */
  app.post("/api/query", async (req) => {
    const body = QueryBody.parse(req.body);
    return answer(body.question, body.history ?? []);
  });

  /** Чат с потоковой выдачей (Server-Sent Events) и сохранением истории. */
  app.post("/api/chat", async (req, reply) => {
    const body = ChatBody.parse(req.body);

    let conversationId = body.conversationId;
    if (conversationId) {
      const ok = await pool.query("SELECT 1 FROM conversations WHERE id=$1", [conversationId]);
      if (!ok.rowCount) return reply.code(404).send({ error: "not_found", message: "Диалог не найден" });
    } else {
      const c = await pool.query<{ id: string }>("INSERT INTO conversations(title) VALUES ($1) RETURNING id", [body.message.slice(0, 80)]);
      conversationId = c.rows[0]!.id;
    }
    const prev = await pool.query<ChatTurn>(
      `SELECT role, content FROM (SELECT role, content, created_at FROM messages WHERE conversation_id=$1
       ORDER BY created_at DESC LIMIT $2) t ORDER BY created_at`,
      [conversationId, HISTORY_TURNS],
    );
    await pool.query("INSERT INTO messages(conversation_id, role, content) VALUES ($1,'user',$2)", [conversationId, body.message]);

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    const send = (event: string, data: unknown) => raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    send("meta", { conversationId });

    try {
      const result = await answer(body.message, prev.rows, (e: AnswerEvent) => {
        if (e.type === "done") return; // отправляется после сохранения
        send(e.type, e);
      });
      const saved = await pool.query<{ id: string }>(
        `INSERT INTO messages(conversation_id, role, content, status, sources, citations, search_query, llm_model, latency_ms)
         VALUES ($1,'assistant',$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [conversationId, result.answer, result.status, JSON.stringify(result.sources), JSON.stringify(result.citations),
          result.searchQuery, result.model ?? null, result.latencyMs],
      );
      await pool.query("UPDATE conversations SET updated_at=now() WHERE id=$1", [conversationId]);
      send("done", { messageId: saved.rows[0]?.id, result });
    } catch (e) {
      req.log.error(e);
      const message = e instanceof Error ? e.message : String(e);
      await pool.query("INSERT INTO messages(conversation_id, role, content, status) VALUES ($1,'assistant',$2,'error')", [conversationId, message]);
      send("error", { message });
    } finally {
      raw.end();
    }
  });

  app.get("/api/conversations", async () => {
    const { rows } = await pool.query("SELECT id, title, created_at, updated_at FROM conversations ORDER BY updated_at DESC LIMIT 100");
    return { items: rows };
  });

  app.get("/api/conversations/:id/messages", async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { rows } = await pool.query(
      "SELECT id, role, content, status, sources, citations, latency_ms, created_at FROM messages WHERE conversation_id=$1 ORDER BY created_at",
      [id],
    );
    return { items: rows };
  });

  app.delete("/api/conversations/:id", async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await pool.query("DELETE FROM conversations WHERE id=$1", [id]);
    return reply.code(204).send();
  });
}
