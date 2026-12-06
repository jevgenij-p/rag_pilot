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
