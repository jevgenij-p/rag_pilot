/** Адрес фрагмента в исходном документе — основа ссылок в ответе. */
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

/** Единица разбора документа: заголовок, абзац или таблица. */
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

/** Источник, переданный в LLM и возвращаемый клиенту. */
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
  /** Лучшая оценка reranker до отсечения по порогу — для калибровки MIN_RERANK_SCORE. */
  topScore: number;
  model?: string;
  latencyMs: number;
}

/** Значение настройки на странице Settings. */
export type SettingValue = string | number | boolean | null;

/** Фактические параметры контейнера TEI (GET /info). */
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

/** Несовместимое сочетание настроек: value параметра key превышает limit. */
export interface SettingsWarning {
  code:
    | "rerank_client_batch" // RETRIEVE_CANDIDATES > rerank max_client_batch_size -> HTTP 413 на каждый вопрос
    | "embed_client_batch" // EMBED_BATCH > embed max_client_batch_size -> HTTP 413 при индексации
    | "hnsw_ef_search" // RETRIEVE_CANDIDATES > hnsw.ef_search -> векторная часть отдаёт не больше ef_search
    | "chunk_vs_rerank_input" // CHUNK_MAX_TOKENS > rerank max_input_length -> фрагменты обрезаются
    | "chunk_vs_embed_input" // CHUNK_MAX_TOKENS > embed max_input_length -> фрагменты обрезаются
    | "top_n_vs_candidates" // RERANK_TOP_N > RETRIEVE_CANDIDATES -> TOP_N фактически = RETRIEVE_CANDIDATES
    | "overlap_vs_chunk"; // CHUNK_OVERLAP_TOKENS >= CHUNK_MAX_TOKENS
  key: string;
  value: number;
  limit: number;
}

/** GET /api/settings — только чтение; секретов (ключи, пароли, DATABASE_URL) нет. */
export interface SettingsResponse {
  /** Значения процесса API на момент его запуска (worker читает .env при своём старте). */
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
