// API contract (mirror of apps/api/src/types.ts). Update both files when the API changes.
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
  /** Start of the last indexing attempt and duration of the last successful one (ms). */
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
export type SettingValue = string | number | boolean | null;
export interface TeiInfo {
  model_id: string; model_dtype: string; max_input_length: number; max_batch_tokens: number;
  max_batch_requests: number | null; max_client_batch_size: number; auto_truncate: boolean; version: string;
}
export interface SettingsWarning {
  code: "rerank_client_batch" | "embed_client_batch" | "hnsw_ef_search" | "chunk_vs_rerank_input"
    | "chunk_vs_embed_input" | "top_n_vs_candidates" | "overlap_vs_chunk";
  key: string; value: number; limit: number;
}
export interface SettingsResponse {
  startedAt: string;
  values: Record<string, SettingValue>;
  defaults: Record<string, SettingValue>;
  services: { embed: TeiInfo | null; rerank: TeiInfo | null; docling: Record<string, string> | null; hnswEfSearch: number | null };
  warnings: SettingsWarning[];
}
export type ActivityLevel = "info" | "warn" | "error";
export type ActivitySource = "api" | "worker";
export interface ActivityEvent {
  id: string; createdAt: string; level: ActivityLevel; source: ActivitySource; kind: string; message: string;
  documentId: string | null; conversationId: string | null; params: Record<string, unknown>;
}
export interface WorkerStatus {
  workerId: string; startedAt: string; heartbeatAt: string; activity: string | null;
  documentId: string | null; activityStartedAt: string | null; alive: boolean;
}
export interface ActivityResponse { serverTime: string; workers: WorkerStatus[]; events: ActivityEvent[] }
