-- Activity log for the Activity page: short user-readable messages about what the system is doing.
-- Written by the API and the worker; old rows are pruned by the application (latest ~1000 are kept).
-- Never store question text, document excerpts, prompts or secrets here.
CREATE TABLE events (
  id               bigserial PRIMARY KEY,
  created_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  level            text NOT NULL CHECK (level IN ('info','warn','error')),
  source           text NOT NULL CHECK (source IN ('api','worker')),
  kind             text NOT NULL,          -- machine-readable type, e.g. ingest_ready, chat_answered
  message          text NOT NULL,          -- ready-to-show English text
  document_id      uuid,                   -- no FK: the log outlives documents and conversations
  conversation_id  uuid,
  params           jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX events_level_idx ON events (level, id);

-- Indexing workers: heartbeat and current activity for the status line on the Activity page.
-- One row per worker process; the row is removed on a clean shutdown.
CREATE TABLE workers (
  worker_id            text PRIMARY KEY,   -- hostname:pid
  started_at           timestamptz NOT NULL DEFAULT now(),
  heartbeat_at         timestamptz NOT NULL DEFAULT now(),
  activity             text,               -- null = idle
  document_id          uuid,
  activity_started_at  timestamptz
);
