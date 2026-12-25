/**
 * Texts of the Activity log and helpers that keep it readable (no DB access) — covered by tests.
 * Messages name files, counts and durations only: never question text, document excerpts, prompts or secrets.
 */

export type ParserKind = "docling" | "spreadsheet" | "text";
export type AnswerChannel = "chat" | "api";

/** Docling progress is logged at most this often (the status line shows live elapsed time anyway). */
export const DOCLING_PROGRESS_EVERY_MS = 5 * 60_000;
/** Embedding progress is logged at these fractions, and only for documents of at least this many batches. */
export const EMBED_PROGRESS_FRACTIONS = [0.25, 0.5, 0.75] as const;
export const EMBED_PROGRESS_MIN_BATCHES = 4;

const q = (fileName: string) => `“${fileName}”`;

/** Same format as formatDuration in the web client: 4.2 s · 42 s · 12 min 5 s · 1 h 02 min. */
export function formatMs(ms: number): string {
  if (ms < 9950) return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function truncate(s: string, max = 400): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export const errorText = (e: unknown) => truncate(e instanceof Error ? e.message : String(e));

/** Lets an action through at most once per interval; the first one only after a full interval. */
export class Throttle {
  private last: number;
  constructor(
    private readonly intervalMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.last = now();
  }
  ready(): boolean {
    const t = this.now();
    if (t - this.last < this.intervalMs) return false;
    this.last = t;
    return true;
  }
}

/** Reports progress once per crossed fraction (25 %, 50 %, 75 %) instead of on every step. */
export class ProgressSteps {
  private nextIdx = 0;
  constructor(
    private readonly total: number,
    private readonly fractions: readonly number[] = EMBED_PROGRESS_FRACTIONS,
  ) {}
  next(done: number): boolean {
    let crossed = false;
    while (this.nextIdx < this.fractions.length && done >= this.total * this.fractions[this.nextIdx]! && done < this.total) {
      this.nextIdx++;
      crossed = true;
    }
    return crossed;
  }
}

/** Summary of an answer for the log (no question or answer text). */
export interface AnswerSummary {
  status: "answered" | "not_found" | "error";
  latencyMs: number;
  sources: number;
  documents: number;
  citations: number;
  topScore: number;
  threshold: number;
  model?: string;
}

const channelName = (c: AnswerChannel) => (c === "chat" ? "Chat" : "API query");

export const MSG = {
  apiStarted: (provider: string, model: string) => `API started (LLM: ${provider}, ${model})`,
  workerStarted: () => "Indexing worker started",
  workerStopped: () => "Indexing worker stopped",
  jobsRequeued: (n: number) => `${plural(n, "interrupted indexing job")} returned to the queue after a worker restart`,
  workerError: (error: string) => `Indexing worker error: ${error}`,

  ingestStarted: (file: string, attempt: number, max: number) =>
    `Indexing ${q(file)} started${attempt > 1 ? ` (attempt ${attempt} of ${max})` : ""}`,
  ingestSkipped: (file: string) => `Indexing of ${q(file)} skipped: the document was deleted`,
  parsing: (file: string, kind: ParserKind, ocr: boolean) =>
    kind === "docling"
      ? `Parsing ${q(file)} with Docling${ocr ? " (OCR on)" : ""}`
      : kind === "spreadsheet"
        ? `Reading sheets and tables of ${q(file)}`
        : `Reading text of ${q(file)}`,
  doclingProgress: (file: string, elapsedMs: number, queued: boolean) =>
    queued
      ? `${q(file)} is still waiting in the Docling queue (${formatMs(elapsedMs)})`
      : `Docling is still processing ${q(file)} (${formatMs(elapsedMs)} elapsed)`,
  parsed: (file: string, pages: number | undefined, chunks: number, ms: number) =>
    `Parsed ${q(file)} in ${formatMs(ms)}: ${pages ? `${plural(pages, "page")}, ` : ""}${plural(chunks, "chunk")}`,
  embedding: (file: string, done: number, total: number) => `Embeddings for ${q(file)}: ${done} of ${total} chunks`,
  ready: (file: string, chunks: number, ms: number, replaced: number) =>
    `${q(file)} is ready: ${plural(chunks, "chunk")}, indexed in ${formatMs(ms)}` +
    (replaced ? `; ${plural(replaced, "older version")} no longer searched` : ""),
  failedRetry: (file: string, attempt: number, max: number, error: string, retryMin: number) =>
    `Indexing ${q(file)} failed (attempt ${attempt} of ${max}), retrying in ${plural(retryMin, "min", "min")}: ${error}`,
  failedFinal: (file: string, attempts: number, error: string) =>
    `Indexing ${q(file)} failed after ${plural(attempts, "attempt")}: ${error}`,

  uploaded: (file: string, bytes: number, version: number) =>
    `Uploaded ${q(file)} (${formatBytes(bytes)}${version > 1 ? `, version ${version}` : ""}), queued for indexing`,
  duplicate: (file: string) => `${q(file)} is already uploaded (same content), skipped`,
  uploadRejected: (file: string, error: string) => `Upload of ${q(file)} rejected: ${error}`,
  reindexRequested: (file: string) => `Reindexing of ${q(file)} requested`,
  deleted: (file: string) => `${q(file)} deleted`,

  questionReceived: (c: AnswerChannel, rewrite: boolean) =>
    `${channelName(c)}: question received, ${rewrite ? "rewriting it with chat history and searching" : "searching"} the documents`,
  answerResult: (c: AnswerChannel, a: AnswerSummary) => {
    const name = channelName(c);
    const t = formatMs(a.latencyMs);
    if (a.status === "answered") {
      return `${name}: answered in ${t} — ${plural(a.citations, "citation")} from ${plural(a.sources, "excerpt")} in ${plural(a.documents, "document")}` +
        ` (best score ${a.topScore.toFixed(2)}${a.model ? `, ${a.model}` : ""})`;
    }
    if (a.sources === 0) {
      return `${name}: not found in ${t} — best score ${a.topScore.toFixed(2)} is below the threshold ${a.threshold.toFixed(2)}, the LLM was not called`;
    }
    return `${name}: not found in ${t} — the model found no supported answer in ${plural(a.sources, "excerpt")}`;
  },
  answerFailed: (c: AnswerChannel, error: string) => `${channelName(c)}: answer failed: ${error}`,

  activityStarting: (file: string) => `Starting to index ${q(file)}`,
  activityParsing: (file: string, kind: ParserKind) =>
    kind === "docling" ? `Parsing ${q(file)} with Docling` : `Reading ${q(file)}`,
  activityDoclingQueued: (file: string) => `Waiting in the Docling queue: ${q(file)}`,
  activityEmbedding: (file: string, done: number, total: number) => `Creating embeddings for ${q(file)}: ${done} of ${total} chunks`,
  activitySaving: (file: string) => `Saving ${q(file)} to the index`,
};
