import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { logEvent } from "../activity.js";
import { MSG, errorText } from "../activity-text.js";
import { config } from "../config.js";
import { pool, withTx } from "../db.js";
import { detectFileType } from "../parsing/detect.js";
import { absPath, removeOriginal, sha256File, storageRoot, storeOriginal } from "../storage.js";

const DOC_COLUMNS =
  "id, file_name, file_type, mime, size_bytes, version, status, error, page_count, chunk_count, created_at, updated_at, indexing_started_at, index_ms";
const IdParam = z.object({ id: z.string().uuid() });

async function registerUpload(tmp: string, fileName: string) {
  if ((await stat(tmp)).size === 0) throw new Error("File is empty");
  const { type, mime } = await detectFileType(tmp, fileName);
  const sha = await sha256File(tmp);
  const size = (await stat(tmp)).size;

  const dup = await pool.query(
    `SELECT ${DOC_COLUMNS} FROM documents WHERE sha256=$1 AND status IN ('queued','processing','ready') LIMIT 1`,
    [sha],
  );
  if (dup.rows[0]) {
    await rm(tmp, { force: true });
    return { duplicate: true, document: dup.rows[0] };
  }

  const id = randomUUID();
  const docKey = fileName.normalize("NFC").toLowerCase();
  const storagePath = await storeOriginal(tmp, id, fileName);
  const document = await withTx(async (c) => {
    const v = await c.query<{ v: number }>("SELECT coalesce(max(version),0)+1 AS v FROM documents WHERE doc_key=$1", [docKey]);
    const ins = await c.query(
      `INSERT INTO documents(id, doc_key, file_name, file_type, mime, size_bytes, sha256, version, storage_path)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${DOC_COLUMNS}`,
      [id, docKey, fileName, type, mime ?? null, size, sha, v.rows[0]?.v ?? 1, storagePath],
    );
    await c.query("INSERT INTO jobs(kind, document_id) VALUES ('ingest', $1)", [id]);
    return ins.rows[0];
  });
  return { duplicate: false, document };
}

export async function documentRoutes(app: FastifyInstance) {
  /** Upload of one or more files (multipart, field files). Indexing runs asynchronously in the worker. */
  app.post("/api/documents", async (req, reply) => {
    const tmpDir = path.join(storageRoot, "_tmp");
    await mkdir(tmpDir, { recursive: true });
    const items: unknown[] = [];
    for await (const part of req.files({
      limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024 },
      // Report an oversized file as this file's error (below), not as a request-wide HTTP 413
      throwFileSizeLimit: false,
    })) {
      const tmp = path.join(tmpDir, randomUUID());
      const fileName = part.filename;
      try {
        await pipeline(part.file, createWriteStream(tmp));
        if (part.file.truncated) throw new Error(`File is larger than ${config.MAX_UPLOAD_MB} MB`);
        const r = await registerUpload(tmp, fileName);
        items.push({ fileName, ...r });
        const d = r.document as { id: string; size_bytes: string | number; version: number };
        if (r.duplicate) logEvent({ kind: "upload_duplicate", documentId: d.id, message: MSG.duplicate(fileName) });
        else {
          logEvent({
            kind: "upload_accepted",
            documentId: d.id,
            message: MSG.uploaded(fileName, Number(d.size_bytes), d.version),
            params: { bytes: Number(d.size_bytes), version: d.version },
          });
        }
      } catch (e) {
        await rm(tmp, { force: true });
        items.push({ fileName, error: e instanceof Error ? e.message : String(e) });
        logEvent({ level: "warn", kind: "upload_rejected", message: MSG.uploadRejected(fileName, errorText(e)) });
      }
    }
    return reply.code(201).send({ items });
  });

  app.get("/api/documents", async (req) => {
    const all = (req.query as { all?: string }).all === "1";
    const { rows } = await pool.query(
      `SELECT ${DOC_COLUMNS} FROM documents WHERE status <> 'deleted' ${all ? "" : "AND status <> 'superseded'"} ORDER BY created_at DESC`,
    );
    return { items: rows };
  });

  app.get("/api/documents/:id", async (req, reply) => {
    const { id } = IdParam.parse(req.params);
    const { rows } = await pool.query(`SELECT ${DOC_COLUMNS} FROM documents WHERE id=$1 AND status<>'deleted'`, [id]);
    return rows[0] ?? reply.code(404).send({ error: "not_found" });
  });

  /** Original file — opened from a link in an answer. */
  app.get("/api/documents/:id/file", async (req, reply) => {
    const { id } = IdParam.parse(req.params);
    const { rows } = await pool.query<{ file_name: string; mime: string | null; storage_path: string }>(
      "SELECT file_name, mime, storage_path FROM documents WHERE id=$1 AND status<>'deleted'",
      [id],
    );
    const d = rows[0];
    if (!d) return reply.code(404).send({ error: "not_found" });
    reply.header("content-type", d.mime ?? "application/octet-stream");
    reply.header("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(d.file_name)}`);
    return reply.send(createReadStream(absPath(d.storage_path)));
  });

  app.get("/api/documents/:id/chunks", async (req) => {
    const { id } = IdParam.parse(req.params);
    const q = z.object({ offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
    const { rows } = await pool.query(
      "SELECT id, ord, context_header, text, locator, tokens FROM chunks WHERE document_id=$1 ORDER BY ord OFFSET $2 LIMIT $3",
      [id, q.offset, q.limit],
    );
    return { items: rows };
  });

  app.get("/api/chunks/:id", async (req, reply) => {
    const { id } = z.object({ id: z.coerce.number().int() }).parse(req.params);
    const { rows } = await pool.query(
      `SELECT c.id, c.ord, c.context_header, c.text, c.locator, d.id AS document_id, d.file_name, d.version
       FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.id=$1`,
      [id],
    );
    return rows[0] ?? reply.code(404).send({ error: "not_found" });
  });

  app.post("/api/documents/:id/reindex", async (req, reply) => {
    const { id } = IdParam.parse(req.params);
    const res = await pool.query<{ file_name: string }>(
      "UPDATE documents SET status='queued', error=NULL, updated_at=now() WHERE id=$1 AND status IN ('ready','failed') RETURNING file_name",
      [id],
    );
    if (!res.rowCount) return reply.code(409).send({ error: "conflict", message: "Document is not ready for reindexing" });
    await pool.query("INSERT INTO jobs(kind, document_id) VALUES ('ingest', $1)", [id]);
    logEvent({ kind: "reindex_requested", documentId: id, message: MSG.reindexRequested(res.rows[0]!.file_name) });
    return reply.code(202).send({ id, status: "queued" });
  });

  /** Deletion: the original, chunks and jobs are removed; the record stays with status deleted (audit). */
  app.delete("/api/documents/:id", async (req, reply) => {
    const { id } = IdParam.parse(req.params);
    const fileName = await withTx(async (c) => {
      await c.query("DELETE FROM chunks WHERE document_id=$1", [id]);
      await c.query("DELETE FROM jobs WHERE document_id=$1", [id]);
      const d = await c.query<{ file_name: string }>(
        "UPDATE documents SET status='deleted', chunk_count=0, updated_at=now() WHERE id=$1 AND status<>'deleted' RETURNING file_name",
        [id],
      );
      return d.rows[0]?.file_name;
    });
    await removeOriginal(id);
    if (fileName) logEvent({ kind: "document_deleted", documentId: id, message: MSG.deleted(fileName) });
    return reply.code(204).send();
  });
}
