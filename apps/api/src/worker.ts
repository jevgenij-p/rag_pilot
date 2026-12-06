import { config } from "./config.js";
import { pool } from "./db.js";
import { ingestDocument } from "./ingest.js";

const MAX_ATTEMPTS = 3;
let stopping = false;

interface Job {
  id: string;
  document_id: string;
  attempts: number;
}

/** Забирает одну задачу из очереди PostgreSQL (FOR UPDATE SKIP LOCKED — безопасно для нескольких worker). */
async function claim(): Promise<Job | null> {
  const { rows } = await pool.query<Job>(`
    UPDATE jobs SET status='running', attempts=attempts+1, updated_at=now()
    WHERE id = (SELECT id FROM jobs WHERE status='queued' AND run_after <= now()
                ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING id, document_id, attempts`);
  return rows[0] ?? null;
}

async function runOnce(): Promise<boolean> {
  const job = await claim();
  if (!job) return false;
  try {
    await ingestDocument(job.document_id);
    await pool.query("UPDATE jobs SET status='done', updated_at=now() WHERE id=$1", [job.id]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`job ${job.id} failed (attempt ${job.attempts}): ${msg}`);
    if (job.attempts < MAX_ATTEMPTS) {
      await pool.query(
        "UPDATE jobs SET status='queued', last_error=$2, run_after=now() + interval '1 minute' * $3, updated_at=now() WHERE id=$1",
        [job.id, msg, job.attempts],
      );
      await pool.query("UPDATE documents SET status='queued', error=$2, updated_at=now() WHERE id=$1 AND status<>'deleted'", [job.document_id, msg]);
    } else {
      await pool.query("UPDATE jobs SET status='failed', last_error=$2, updated_at=now() WHERE id=$1", [job.id, msg]);
      await pool.query("UPDATE documents SET status='failed', error=$2, updated_at=now() WHERE id=$1 AND status<>'deleted'", [job.document_id, msg]);
    }
  }
  return true;
}

async function main() {
  // Задачи, «зависшие» в running после аварийной остановки, возвращаются в очередь
  await pool.query("UPDATE jobs SET status='queued', updated_at=now() WHERE status='running'");
  console.log("worker started");
  while (!stopping) {
    const worked = await runOnce().catch((e) => {
      console.error("worker loop error:", e);
      return false;
    });
    if (!worked) await new Promise((r) => setTimeout(r, config.WORKER_POLL_MS));
  }
  await pool.end();
}

for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stopping = true));
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
