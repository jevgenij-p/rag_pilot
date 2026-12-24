-- Длительность индексации документа (для списка документов в UI).
-- indexing_started_at — начало текущей/последней попытки (worker взял документ в работу);
-- index_ms — длительность последней успешной индексации: парсинг + чанкинг + эмбеддинги + запись.
ALTER TABLE documents
  ADD COLUMN indexing_started_at timestamptz,
  ADD COLUMN index_ms integer;
