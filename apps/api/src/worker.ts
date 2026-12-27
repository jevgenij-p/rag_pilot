import {
  flushActivity,
  logEvent,
  registerWorker,
  setActivity,
  setActivitySource,
  startHeartbeat,
  startPruning,
  unregisterWorker,
} from "./activity.js";
import { MSG, errorText } from "./activity-text.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { PermanentIngestError, ingestDocument } from "./ingest.js";
import { pendingMigrations } from "./migrate.js";

const MAX_ATTEMPTS = 3;
let stopping = false;
setActivitySource("worker");

interface Job {
  id: string;
  document_id: string;
  attempts: number;
  file_name: string;
}

/** Takes one job from the PostgreSQL queue (FOR UPDATE SKIP LOCKED — safe with several workers). */
async function claim(): Promise<Job | null> {
  const { rows } = await pool.query<Job>(`
    UPDATE jobs SET status='running', attempts=attempts+1, updated_at=now()
    WHERE id = (SELECT id FROM jobs WHERE status='queued' AND run_after <= now()
                ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING id, document_id, attempts, (SELECT file_name FROM documents d WHERE d.id = jobs.document_id) AS file_name`);
  return rows[0] ?? null;
}

async function runOnce(): Promise<boolean> {
  const job = await claim();
  if (!job) return false;
  const ev = { documentId: job.document_id, params: { jobId: job.id, attempt: job.attempts } };
  setActivity(MSG.activityStarting(job.file_name), job.document_id);
  logEvent({ ...ev, kind: "ingest_started", message: MSG.ingestStarted(job.file_name, job.attempts, MAX_ATTEMPTS) });
  try {
    const found = await ingestDocument(job.document_id);
    if (!found) logEvent({ ...ev, kind: "ingest_skipped", message: MSG.ingestSkipped(job.file_name) });
    await pool.query("UPDATE jobs SET status='done', updated_at=now() WHERE id=$1", [job.id]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (job.attempts < MAX_ATTEMPTS && !(e instanceof PermanentIngestError)) {
      logEvent({
        ...ev,
        level: "warn",
        kind: "ingest_retry",
        message: MSG.failedRetry(job.file_name, job.attempts, MAX_ATTEMPTS, errorText(e), job.attempts),
      });
      await pool.query(
        "UPDATE jobs SET status='queued', last_error=$2, run_after=now() + interval '1 minute' * $3, updated_at=now() WHERE id=$1",
        [job.id, msg, job.attempts],
      );
      await pool.query("UPDATE documents SET status='queued', error=$2, updated_at=now() WHERE id=$1 AND status<>'deleted'", [job.document_id, msg]);
    } else {
      logEvent({ ...ev, level: "error", kind: "ingest_failed", message: MSG.failedFinal(job.file_name, job.attempts, errorText(e)) });
      await pool.query("UPDATE jobs SET status='failed', last_error=$2, updated_at=now() WHERE id=$1", [job.id, msg]);
      await pool.query("UPDATE documents SET status='failed', error=$2, updated_at=now() WHERE id=$1 AND status<>'deleted'", [job.document_id, msg]);
    }
  } finally {
    setActivity(null);
  }
  return true;
}

const SCHEMA_WAIT_MS = 2000;
const SCHEMA_WAIT_LOG_MS = 30_000;

/**
 * Migrations are applied by the API on its startup. A worker started at the same time (pnpm dev,
 * docker compose after an update) waits for them instead of failing on missing tables.
 */
async function waitForSchema(): Promise<void> {
  let lastLog = 0;
  while (!stopping) {
    const pending = await pendingMigrations().catch((e: unknown) => [`(database not reachable: ${errorText(e)})`]);
    if (!pending.length) return;
    if (Date.now() - lastLog >= SCHEMA_WAIT_LOG_MS) {
      console.log(`worker: waiting for the API to apply migrations: ${pending.join(", ")}`);
      lastLog = Date.now();
    }
    await new Promise((r) => setTimeout(r, SCHEMA_WAIT_MS));
  }
}

async function main() {
  await waitForSchema();
  if (stopping) return void (await pool.end());
  // Jobs stuck in running after a crash are returned to the queue
  const requeued = await pool.query("UPDATE jobs SET status='queued', updated_at=now() WHERE status='running'");
  await registerWorker();
  startHeartbeat();
  startPruning();
  console.log("worker started");
  logEvent({ kind: "worker_started", message: MSG.workerStarted() });
  if (requeued.rowCount) {
    logEvent({ level: "warn", kind: "jobs_requeued", message: MSG.jobsRequeued(requeued.rowCount), params: { count: requeued.rowCount } });
  }
  let lastLoopError = { text: "", at: 0 };
  while (!stopping) {
    const worked = await runOnce().catch((e) => {
      // The loop retries every WORKER_POLL_MS: log a repeating error at most once per 5 minutes
      const text = errorText(e);
      if (text !== lastLoopError.text || Date.now() - lastLoopError.at > 5 * 60_000) {
        logEvent({ level: "error", kind: "worker_error", message: MSG.workerError(text) });
        lastLoopError = { text, at: Date.now() };
      }
      return false;
    });
    if (!worked) await new Promise((r) => setTimeout(r, config.WORKER_POLL_MS));
  }
  logEvent({ kind: "worker_stopped", message: MSG.workerStopped() });
  unregisterWorker();
  await flushActivity();
  await pool.end();
}

for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stopping = true));
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
