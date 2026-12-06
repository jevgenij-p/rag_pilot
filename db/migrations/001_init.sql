-- Схема пилота RAG: реестр документов, чанки с векторами и полнотекстовым индексом,
-- очередь задач, диалоги и журнал ответов (аудит).
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE documents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_key       text NOT NULL,                 -- нормализованное имя файла: версии одного документа
  file_name     text NOT NULL,
  file_type     text NOT NULL,                 -- pdf, docx, xlsx, pptx, csv, txt, md, html, image
  mime          text,
  size_bytes    bigint NOT NULL,
  sha256        text NOT NULL,
  version       int  NOT NULL DEFAULT 1,
  status        text NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','processing','ready','failed','superseded','deleted')),
  error         text,
  storage_path  text NOT NULL,
  page_count    int,
  chunk_count   int NOT NULL DEFAULT 0,
  acl           text[] NOT NULL DEFAULT '{}',  -- задел под права доступа (в пилоте не используется)
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_doc_key_idx ON documents (doc_key);
CREATE INDEX documents_sha_idx ON documents (sha256);
CREATE INDEX documents_status_idx ON documents (status);

CREATE TABLE chunks (
  id             bigserial PRIMARY KEY,
  document_id    uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  ord            int  NOT NULL,                -- порядковый номер чанка в документе
  context_header text NOT NULL DEFAULT '',     -- «[файл] Раздел > Подраздел»
  text           text NOT NULL,
  locator        jsonb NOT NULL DEFAULT '{}',  -- страница/слайд/лист/строки/абзацы/раздел
  tokens         int  NOT NULL,
  embedding      vector(1024) NOT NULL,        -- BGE-M3 dense
  tsv            tsvector GENERATED ALWAYS AS
                 (to_tsvector('simple', context_header || ' ' || text)) STORED
);
CREATE INDEX chunks_doc_idx ON chunks (document_id, ord);
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);

CREATE TABLE jobs (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('ingest')),
  document_id  uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts     int  NOT NULL DEFAULT 0,
  last_error   text,
  run_after    timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_queue_idx ON jobs (status, run_after);

CREATE TABLE conversations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE messages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             text NOT NULL CHECK (role IN ('user','assistant')),
  content          text NOT NULL,
  status           text CHECK (status IN ('answered','not_found','error')),
  sources          jsonb,      -- источники, переданные в LLM, с локаторами
  citations        jsonb,      -- номера источников, на которые сослался ответ, и цитаты
  search_query     text,       -- запрос после переписывания
  llm_model        text,
  latency_ms       int,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv_idx ON messages (conversation_id, created_at);
