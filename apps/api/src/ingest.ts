import { logEvent, setActivity } from "./activity.js";
import { DOCLING_PROGRESS_EVERY_MS, EMBED_PROGRESS_MIN_BATCHES, MSG, ProgressSteps, Throttle } from "./activity-text.js";
import { config } from "./config.js";
import { pool, toVector, withTx } from "./db.js";
import { DOCLING_OPTIONS } from "./parsing/docling.js";
import { parseDocument, parserKind } from "./parsing/index.js";
import { chunkBlocks } from "./rag/chunking.js";
import { embed } from "./rag/tei.js";
import { absPath } from "./storage.js";
import type { FileType } from "./types.js";

/** An error that retrying cannot fix (the file itself has no usable content): the job fails at once. */
export class PermanentIngestError extends Error {}

interface DocRow {
  id: string;
  doc_key: string;
  file_name: string;
  file_type: FileType;
  storage_path: string;
}

/**
 * Indexes one document: parsing -> chunks -> embeddings -> write -> replace the old version.
 * Reports progress to the Activity log and the worker status line. Returns false if the document no longer exists.
 */
export async function ingestDocument(documentId: string): Promise<boolean> {
  const { rows } = await pool.query<DocRow>(
    "UPDATE documents SET status='processing', error=NULL, indexing_started_at=now(), index_ms=NULL, updated_at=now() WHERE id=$1 AND status <> 'deleted' RETURNING id, doc_key, file_name, file_type, storage_path",
    [documentId],
  );
  const doc = rows[0];
  if (!doc) return false;
  const file = doc.file_name;
  const ev = { documentId: doc.id };

  const t0 = Date.now();
  const kind = parserKind(doc.file_type);
  setActivity(MSG.activityParsing(file, kind), doc.id);
  logEvent({ ...ev, kind: "ingest_parsing", message: MSG.parsing(file, kind, DOCLING_OPTIONS.doOcr), params: { parser: kind } });
  const throttle = new Throttle(DOCLING_PROGRESS_EVERY_MS);
  let wasQueued: boolean | undefined;
  const parsed = await parseDocument(absPath(doc.storage_path), file, doc.file_type, (elapsedMs, queued) => {
    if (queued !== wasQueued) {
      setActivity(queued ? MSG.activityDoclingQueued(file) : MSG.activityParsing(file, kind), doc.id, wasQueued !== undefined);
      wasQueued = queued;
    }
    if (throttle.ready()) {
      logEvent({ ...ev, kind: "ingest_docling_progress", message: MSG.doclingProgress(file, elapsedMs, queued), params: { elapsedMs, queued } });
    }
  });
  const chunks = chunkBlocks(parsed.blocks, doc.file_name, {
    maxTokens: config.CHUNK_MAX_TOKENS,
    overlapTokens: config.CHUNK_OVERLAP_TOKENS,
  });
  if (!chunks.length) {
    throw new PermanentIngestError("No text found in the document (possibly an empty file or a scan without recognizable text)");
  }
  const parseMs = Date.now() - t0;
  logEvent({
    ...ev,
    kind: "ingest_parsed",
    message: MSG.parsed(file, parsed.pageCount, chunks.length, parseMs),
    params: { pages: parsed.pageCount ?? null, chunks: chunks.length, parseMs },
  });

  setActivity(MSG.activityEmbedding(file, 0, chunks.length), doc.id);
  const steps = new ProgressSteps(chunks.length);
  const reportSteps = chunks.length >= EMBED_PROGRESS_MIN_BATCHES * config.EMBED_BATCH;
  const vectors = await embed(chunks.map((c) => `${c.contextHeader}\n${c.text}`), (done, total) => {
    setActivity(MSG.activityEmbedding(file, done, total), doc.id, false);
    if (reportSteps && steps.next(done)) {
      logEvent({ ...ev, kind: "ingest_embedding", message: MSG.embedding(file, done, total), params: { done, total } });
    }
  });

  setActivity(MSG.activitySaving(file), doc.id);

  const replaced = await withTx(async (c) => {
    await c.query("DELETE FROM chunks WHERE document_id=$1", [doc.id]);
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i]!;
      await c.query(
        "INSERT INTO chunks(document_id, ord, context_header, text, locator, tokens, embedding) VALUES ($1,$2,$3,$4,$5,$6,$7::vector)",
        [doc.id, ch.ord, ch.contextHeader, ch.text, JSON.stringify(ch.locator), ch.tokens, toVector(vectors[i]!)],
      );
    }
    await c.query(
      // clock_timestamp(), not now(): inside a transaction now() is its start time
      `UPDATE documents SET status='ready', chunk_count=$2, page_count=$3, updated_at=now(),
         index_ms=round(extract(epoch FROM clock_timestamp() - indexing_started_at) * 1000)::int WHERE id=$1`,
      [doc.id, chunks.length, parsed.pageCount ?? null],
    );
    // Previous versions of the document are excluded from search
    const old = await c.query<{ id: string }>(
      "UPDATE documents SET status='superseded', updated_at=now() WHERE doc_key=$1 AND id<>$2 AND status='ready' RETURNING id",
      [doc.doc_key, doc.id],
    );
    for (const o of old.rows) await c.query("DELETE FROM chunks WHERE document_id=$1", [o.id]);
    return old.rows.length;
  });
  const totalMs = Date.now() - t0;
  console.log(`ingested ${file}: ${chunks.length} chunks in ${totalMs} ms`);
  logEvent({
    ...ev,
    kind: "ingest_ready",
    message: MSG.ready(file, chunks.length, totalMs, replaced),
    params: { chunks: chunks.length, totalMs, replaced },
  });
  return true;
}
