/** Location of an excerpt in the source document — the basis of citations in answers. */
export interface Locator {
  page?: number;
  pageEnd?: number;
  slide?: number;
  slideEnd?: number;
  sheet?: string;
  rowStart?: number;
  rowEnd?: number;
  cellRange?: string;
  paragraph?: number;
  paragraphEnd?: number;
  line?: number;
  lineEnd?: number;
  section?: string;
}

export interface TableRow {
  text: string;
  loc: Locator;
}

/** Unit of a parsed document: heading, paragraph or table. */
export type Block =
  | { kind: "heading"; text: string; level: number; loc: Locator }
  | { kind: "text"; text: string; loc: Locator }
  | { kind: "table"; header: string; rows: TableRow[]; loc: Locator };

export interface ParsedDocument {
  blocks: Block[];
  pageCount?: number;
}

export interface Chunk {
  ord: number;
  contextHeader: string;
  text: string;
  locator: Locator;
  tokens: number;
}

export type FileType = "pdf" | "docx" | "pptx" | "xlsx" | "csv" | "txt" | "md" | "html" | "image";

/** Source passed to the LLM and returned to the client. */
export interface Source {
  n: number;
  chunkId: number;
  documentId: string;
  fileName: string;
  version: number;
  locator: Locator;
  text: string;
  score: number;
}

export interface Citation {
  n: number;
  quote?: string;
}

export type AnswerStatus = "answered" | "not_found" | "error";

export interface AnswerResult {
  status: AnswerStatus;
  answer: string;
  sources: Source[];
  citations: Citation[];
  searchQuery: string;
  /** Best reranker score before the threshold cut — for calibrating MIN_RERANK_SCORE. */
  topScore: number;
  model?: string;
  latencyMs: number;
}

/** Setting value on the Settings page. */
export type SettingValue = string | number | boolean | null;

/** Actual parameters of a TEI container (GET /info). */
export interface TeiInfo {
  model_id: string;
  model_dtype: string;
  max_input_length: number;
  max_batch_tokens: number;
  max_batch_requests: number | null;
  max_client_batch_size: number;
  auto_truncate: boolean;
  version: string;
}

/** Incompatible combination of settings: value of parameter key exceeds limit. */
export interface SettingsWarning {
  code:
    | "rerank_client_batch" // RETRIEVE_CANDIDATES > rerank max_client_batch_size -> HTTP 413 on every question
    | "embed_client_batch" // EMBED_BATCH > embed max_client_batch_size -> HTTP 413 during indexing
    | "hnsw_ef_search" // RETRIEVE_CANDIDATES > hnsw.ef_search -> the vector part returns at most ef_search
    | "chunk_vs_rerank_input" // CHUNK_MAX_TOKENS > rerank max_input_length -> chunks are truncated
    | "chunk_vs_embed_input" // CHUNK_MAX_TOKENS > embed max_input_length -> chunks are truncated
    | "top_n_vs_candidates" // RERANK_TOP_N > RETRIEVE_CANDIDATES -> TOP_N is effectively RETRIEVE_CANDIDATES
    | "overlap_vs_chunk"; // CHUNK_OVERLAP_TOKENS >= CHUNK_MAX_TOKENS
  key: string;
  value: number;
  limit: number;
}

/** GET /api/settings — read-only; contains no secrets (keys, passwords, DATABASE_URL). */
export interface SettingsResponse {
  /** Values of the API process at its start (the worker reads .env when it starts). */
  startedAt: string;
  values: Record<string, SettingValue>;
  defaults: Record<string, SettingValue>;
  services: {
    embed: TeiInfo | null;
    rerank: TeiInfo | null;
    docling: Record<string, string> | null;
    hnswEfSearch: number | null;
  };
  warnings: SettingsWarning[];
}

export type ActivityLevel = "info" | "warn" | "error";
export type ActivitySource = "api" | "worker";

/** Activity log entry: a user-readable message about what the system did (no question text or excerpts). */
export interface ActivityEvent {
  id: string;
  createdAt: string;
  level: ActivityLevel;
  source: ActivitySource;
  /** Machine-readable type, e.g. ingest_ready, chat_answered. */
  kind: string;
  message: string;
  documentId: string | null;
  conversationId: string | null;
  params: Record<string, unknown>;
}

/** Indexing worker: heartbeat and current activity (null = idle). */
export interface WorkerStatus {
  workerId: string;
  startedAt: string;
  heartbeatAt: string;
  activity: string | null;
  documentId: string | null;
  activityStartedAt: string | null;
  /** Heartbeat within the last minute. */
  alive: boolean;
}

/** GET /api/activity — newest events first. */
export interface ActivityResponse {
  /** Server clock, for elapsed times independent of the browser clock. */
  serverTime: string;
  workers: WorkerStatus[];
  events: ActivityEvent[];
}
