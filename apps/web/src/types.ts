// Контракт API (зеркало apps/api/src/types.ts). При изменении API обновлять оба файла.
export interface Locator {
  page?: number; pageEnd?: number; slide?: number; slideEnd?: number;
  sheet?: string; rowStart?: number; rowEnd?: number; cellRange?: string;
  paragraph?: number; paragraphEnd?: number; line?: number; lineEnd?: number; section?: string;
}
export interface Source {
  n: number; chunkId: number; documentId: string; fileName: string; version: number;
  locator: Locator; text: string; score: number;
}
export interface Citation { n: number; quote?: string }
export type AnswerStatus = "answered" | "not_found" | "error";
export interface AnswerResult {
  status: AnswerStatus; answer: string; sources: Source[]; citations: Citation[];
  searchQuery: string; topScore: number; model?: string; latencyMs: number;
}
export type DocStatus = "queued" | "processing" | "ready" | "failed" | "superseded" | "deleted";
export interface DocumentInfo {
  id: string; file_name: string; file_type: string; mime: string | null; size_bytes: number;
  version: number; status: DocStatus; error: string | null; page_count: number | null;
  chunk_count: number; created_at: string; updated_at: string;
  /** Начало последней попытки индексации и длительность последней успешной (мс). */
  indexing_started_at: string | null; index_ms: number | null;
}
export interface Conversation { id: string; title: string; created_at: string; updated_at: string }
export interface StoredMessage {
  id: string; role: "user" | "assistant"; content: string; status: AnswerStatus | null;
  sources: Source[] | null; citations: Citation[] | null; latency_ms: number | null; created_at: string;
}
export type Stage = "rewrite" | "search" | "generate";
export interface UiMessage {
  id: string; role: "user" | "assistant"; content: string;
  status?: AnswerStatus; sources?: Source[]; citations?: Citation[];
  pending?: boolean; stage?: Stage; latencyMs?: number;
}
export interface Health {
  ok: boolean; db: boolean; docling: boolean; embed: boolean; rerank: boolean;
  llm: { provider: string; model: string };
}
