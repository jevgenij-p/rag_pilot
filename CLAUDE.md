# RAG Pilot — инструкции для Claude Code

Пилот RAG-платформы: загрузка многоязычных документов, ответы **только** по ним со ссылками на документ и его часть, честное «не найдено».
Архитектура и решения: `../RAG_Pilot_Архитектура.docx`, план: `../RAG_Pilot_План.docx`.

## Стек (менять только с согласия владельца)
- `apps/api` — Node.js 22+/TypeScript, Fastify 5, pg, zod. Процессы: `server.ts` (HTTP API) и `worker.ts` (очередь индексации в PostgreSQL).
- `apps/web` — React 19 + Vite + TypeScript, без UI-библиотек (чистый CSS, токены в `styles.css`).
- Инфраструктура в Docker: PostgreSQL 17 + pgvector, Docling Serve (парсинг/OCR), TEI с BAAI/bge-m3 (эмбеддинги) и BAAI/bge-reranker-v2-m3 (reranker).
- LLM — внешний API через адаптер `apps/api/src/llm/` (`anthropic` по умолчанию, `openai` — любой OpenAI-совместимый).

## Жёсткие требования
1. **Только бесплатные компоненты, on-premise, с лицензией для коммерческого использования** (MIT, Apache 2.0, BSD, PostgreSQL). Запрещены AGPL/GPL (PyMuPDF, Marker), CC BY-NC (Jina), SSPL/ELv2. Перед добавлением зависимости проверь её лицензию и укажи её в PR/коммите.
2. **Не выдумывать факты.** Инварианты конвейера ответа (`apps/api/src/rag/`): порог reranker -> «не найдено» без LLM; системный промпт запрещает внешние знания; каждая фраза со ссылкой; ссылки на несуществующие источники вырезаются; при `STRICT_CITATIONS=true` ответ без ссылок = «не найдено». Любое изменение здесь — через skill `rag-grounding-guard`.
3. **Ссылки на часть документа.** Каждый чанк хранит `locator` (страница/слайд/лист+строки+ячейки/абзацы/строки/раздел). Новый парсер обязан заполнять локатор.
4. Секреты только в `.env` (не коммитить). Ключ LLM нигде не логировать.

## Команды
- `docker compose up -d` — инфраструктура (Postgres, Docling, TEI x2). Первая загрузка моделей — несколько ГБ.
- `pnpm install` · `pnpm migrate` · `pnpm dev:api` · `pnpm dev:worker` · `pnpm dev:web` (http://localhost:5173)
- `pnpm --filter @rag/web mock` + `pnpm dev:web` — интерфейс на мок-данных без backend.
- `pnpm typecheck` · `pnpm test` (vitest, `apps/api/test`) · `pnpm build`
- `pnpm eval` — прогон `eval/questions.csv`, метрики и подсказка по порогу.
- `bash scripts/smoke-test.sh` — сквозная проверка работающей системы.

## Правила работы
- ESM + `NodeNext`: относительные импорты в `apps/api` пишутся с `.js`.
- Контракт API продублирован в `apps/web/src/types.ts` — меняешь `apps/api/src/types.ts` или ответы маршрутов → обнови и его (skill `rag-api-change`).
- Схема БД — только новыми файлами `db/migrations/NNN_*.sql`, старые не редактировать.
- Чистая логика (парсинг, чанкинг, ссылки) покрывается тестами в `apps/api/test`; перед завершением задачи: `pnpm typecheck && pnpm test`.
- Тексты интерфейса — на русском; ответы LLM — на языке вопроса.
- Ноутбук ZenBook (16 ГБ ОЗУ, без GPU): не запускать локальные LLM; при нехватке памяти уменьшить `DOCLING_MEM` или временно остановить `rerank`.

## Skills проекта (`.claude/skills/`)
`rag-dev-env`, `rag-add-format`, `rag-grounding-guard`, `rag-eval`, `rag-api-change`, `rag-deploy-server`.
