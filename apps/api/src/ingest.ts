import { config } from "./config.js";
import { pool, toVector, withTx } from "./db.js";
import { parseDocument } from "./parsing/index.js";
import { chunkBlocks } from "./rag/chunking.js";
import { embed } from "./rag/tei.js";
import { absPath } from "./storage.js";
import type { FileType } from "./types.js";

interface DocRow {
  id: string;
  doc_key: string;
  file_name: string;
  file_type: FileType;
  storage_path: string;
}

/** Indexes one document: parsing -> chunks -> embeddings -> write -> replace the old version. */
export async function ingestDocument(documentId: string, log: (m: string) => void = console.log): Promise<void> {
  const { rows } = await pool.query<DocRow>(
    "UPDATE documents SET status='processing', error=NULL, indexing_started_at=now(), index_ms=NULL, updated_at=now() WHERE id=$1 AND status <> 'deleted' RETURNING id, doc_key, file_name, file_type, storage_path",
    [documentId],
  );
  const doc = rows[0];
  if (!doc) return;

  const t0 = Date.now();
  const parsed = await parseDocument(absPath(doc.storage_path), doc.file_name, doc.file_type);
  const chunks = chunkBlocks(parsed.blocks, doc.file_name, {
    maxTokens: config.CHUNK_MAX_TOKENS,
    overlapTokens: config.CHUNK_OVERLAP_TOKENS,
  });
  if (!chunks.length) {
    throw new Error("No text found in the document (possibly an empty file or a scan without recognizable text)");
  }
  const vectors = await embed(chunks.map((c) => `${c.contextHeader}\n${c.text}`));

  await withTx(async (c) => {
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
  });
  log(`ingested ${doc.file_name}: ${chunks.length} chunks in ${Date.now() - t0} ms`);
}
