import os from "node:os";
import { truncate } from "./activity-text.js";
import { pool } from "./db.js";
import type { ActivityLevel, ActivitySource } from "./types.js";

/** Rows kept in the events table; older ones are pruned hourly by the API and the worker. */
export const KEEP_EVENTS = 1000;
/** The worker updates its heartbeat this often; without one for WORKER_ALIVE_MS it is shown as not responding. */
export const HEARTBEAT_MS = 15_000;
export const WORKER_ALIVE_MS = 60_000;

let source: ActivitySource = "api";
export const setActivitySource = (s: ActivitySource) => {
  source = s;
};

/**
 * Writes are fire-and-forget and serialized per process: the order of messages is kept,
 * the caller never waits for the log, and a failed write never breaks indexing or an answer.
 * Do not call from inside a transaction callback (a rollback must not lose the message) — call after it.
 */
let tail: Promise<unknown> = Promise.resolve();
let closing = false;
function enqueue(sql: string, params: unknown[]): void {
  if (closing) return; // after flushActivity(): the pool is about to end (e.g. a late heartbeat tick)
  tail = tail
    .then(() => pool.query(sql, params))
    .catch((e: unknown) => console.error(`activity log write failed: ${e instanceof Error ? e.message : String(e)}`));
}

/** Waits for all queued log writes and stops accepting new ones (call right before pool.end()). */
export async function flushActivity(): Promise<void> {
  closing = true;
  await tail;
}

export interface EventInput {
  level?: ActivityLevel;
  /** Machine-readable type, e.g. ingest_ready. */
  kind: string;
  /** User-readable English text (see MSG in activity-text.ts). */
  message: string;
  documentId?: string | null;
  conversationId?: string | null;
  /** Numbers and statuses only — never question text, excerpts or secrets. */
  params?: Record<string, unknown>;
}

export function logEvent(e: EventInput): void {
  const level = e.level ?? "info";
  enqueue(
    "INSERT INTO events(level, source, kind, message, document_id, conversation_id, params) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [level, source, e.kind, truncate(e.message, 600), e.documentId ?? null, e.conversationId ?? null, JSON.stringify(e.params ?? {})],
  );
  if (level !== "info") console.error(`[${level}] ${e.message}`);
}

export function pruneEvents(): void {
  enqueue("DELETE FROM events WHERE id <= (SELECT id FROM events ORDER BY id DESC OFFSET $1 LIMIT 1)", [KEEP_EVENTS]);
}

export function startPruning(): void {
  pruneEvents();
  setInterval(pruneEvents, 3_600_000).unref();
}

// ---- Indexing worker status (status line on the Activity page) ----

export const workerId = `${os.hostname()}:${process.pid}`;

/** Registers this worker; rows of crashed workers of the same host and very old rows are removed. */
export async function registerWorker(): Promise<void> {
  await pool.query(
    `DELETE FROM workers WHERE heartbeat_at < now() - interval '1 day'
       OR (worker_id LIKE $1 AND heartbeat_at < now() - make_interval(secs => $2))`,
    [`${os.hostname()}:%`, WORKER_ALIVE_MS / 1000],
  );
  await pool.query(
    `INSERT INTO workers(worker_id) VALUES ($1)
     ON CONFLICT (worker_id) DO UPDATE SET started_at=now(), heartbeat_at=now(), activity=NULL, document_id=NULL, activity_started_at=NULL`,
    [workerId],
  );
}

export function startHeartbeat(): void {
  setInterval(() => enqueue("UPDATE workers SET heartbeat_at=now() WHERE worker_id=$1", [workerId]), HEARTBEAT_MS).unref();
}

/**
 * Current activity of this worker. restart=false keeps the stage start time (progress updates of the same stage).
 * null = idle.
 */
export function setActivity(text: string | null, documentId: string | null = null, restart = true): void {
  if (text === null) {
    enqueue(
      "UPDATE workers SET activity=NULL, document_id=NULL, activity_started_at=NULL, heartbeat_at=now() WHERE worker_id=$1",
      [workerId],
    );
    return;
  }
  enqueue(
    `UPDATE workers SET activity=$2, document_id=$3, heartbeat_at=now(),
       activity_started_at = CASE WHEN $4::boolean OR activity_started_at IS NULL THEN now() ELSE activity_started_at END
     WHERE worker_id=$1`,
    [workerId, truncate(text, 300), documentId, restart],
  );
}

export function unregisterWorker(): void {
  enqueue("DELETE FROM workers WHERE worker_id=$1", [workerId]);
}
