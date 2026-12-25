import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { WORKER_ALIVE_MS } from "../activity.js";
import { pool } from "../db.js";
import type { ActivityEvent, ActivityResponse, WorkerStatus } from "../types.js";

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** info — everything; warn — warnings and errors; error — errors only. */
  minLevel: z.enum(["info", "warn", "error"]).default("info"),
});
const LEVELS = { info: ["info", "warn", "error"], warn: ["warn", "error"], error: ["error"] } as const;

export async function activityRoutes(app: FastifyInstance) {
  /** Activity page: latest log messages (newest first) and the state of indexing workers. */
  app.get("/api/activity", async (req): Promise<ActivityResponse> => {
    const q = Query.parse(req.query);
    const [events, workers, now] = await Promise.all([
      // ORDER BY events.id, not id: a bare "id" refers to the text alias and sorts "9" above "13"
      pool.query<ActivityEvent>(
        `SELECT id::text AS id, created_at AS "createdAt", level, source, kind, message,
                document_id AS "documentId", conversation_id AS "conversationId", params
         FROM events WHERE level = ANY($1::text[]) ORDER BY events.id DESC LIMIT $2`,
        [[...LEVELS[q.minLevel]], q.limit],
      ),
      pool.query<WorkerStatus>(
        `SELECT worker_id AS "workerId", started_at AS "startedAt", heartbeat_at AS "heartbeatAt", activity,
                document_id AS "documentId", activity_started_at AS "activityStartedAt",
                heartbeat_at > now() - make_interval(secs => $1) AS alive
         FROM workers ORDER BY heartbeat_at DESC`,
        [WORKER_ALIVE_MS / 1000],
      ),
      pool.query<{ now: string }>("SELECT now() AS now"),
    ]);
    return { serverTime: now.rows[0]!.now, workers: workers.rows, events: events.rows };
  });
}
