# RAG Pilot — инструкции для Claude Code

Пилот RAG-платформы: загрузка многоязычных документов, ответы **только** по ним со ссылками на документ и его часть, честное «не найдено».
Архитектура и решения: `docs/RAG_Pilot_Архитектура.docx`, план: `docs/RAG_Pilot_План.docx`, руководство: `docs/RAG_Pilot_Руководство.docx`.
Справочник параметров индексации и поиска (влияние на качество и скорость, лимиты контейнеров): `docs/configuration.md`.

## Стек (менять только с согласия владельца)
- `apps/api` — Node.js 22+/TypeScript, Fastify 5, pg, zod. Процессы: `server.ts` (HTTP API) и `worker.ts` (очередь индексации в PostgreSQL).
- `apps/web` — React 19 + Vite + TypeScript, без UI-библиотек (чистый CSS, токены в `styles.css`). Разделы: Chat, Documents, Activity (журнал и состояние worker'а, `GET /api/activity`), Settings (только чтение, `GET /api/settings`); маршруты в hash (`#/documents`, `#/activity`, `#/settings`, `#/c/<id>`).
- Инфраструктура в Docker: PostgreSQL 17 + pgvector, Docling Serve (парсинг/OCR; одноразовый сервис `docling-models` докачивает модель EasyOCR `cyrillic_g2`), TEI с BAAI/bge-m3 (эмбеддинги) и BAAI/bge-reranker-v2-m3 (reranker).
- Docling вызывается через асинхронный API (`/v1/convert/file/async` → опрос статуса → результат); синхронный `/v1/convert/file` не использовать — обрывается на долгом OCR.
- LLM — внешний API через адаптер `apps/api/src/llm/` (`anthropic` по умолчанию, `openai` — любой OpenAI-совместимый).

## Жёсткие требования
1. **Только бесплатные компоненты, on-premise, с лицензией для коммерческого использования** (MIT, Apache 2.0, BSD, PostgreSQL; для шрифтов — SIL OFL 1.1, например Inter). Запрещены AGPL/GPL (PyMuPDF, Marker), CC BY-NC (Jina), SSPL/ELv2. Шрифты и иконки — только в составе приложения (npm-пакет или файл в репозитории), без внешних CDN; иконки интерфейса — свои SVG (`apps/web/src/components/Icons.tsx`), эмодзи в интерфейсе не использовать. Перед добавлением зависимости проверь её лицензию и укажи её в PR/коммите.
2. **Не выдумывать факты.** Инварианты конвейера ответа (`apps/api/src/rag/`): порог reranker -> «не найдено» без LLM; системный промпт запрещает внешние знания; каждая фраза со ссылкой; ссылки на несуществующие источники вырезаются; при `STRICT_CITATIONS=true` ответ без ссылок = «не найдено» (текст отказа — на русском, если в вопросе есть кириллица, иначе на английском: `notFoundMessage` в `prompts.ts`). Любое изменение здесь — через skill `rag-grounding-guard`.
3. **Ссылки на часть документа.** Каждый чанк хранит `locator` (страница/слайд/лист+строки+ячейки/абзацы/строки/раздел). Новый парсер обязан заполнять локатор.
4. Секреты только в `.env` (не коммитить). Ключ LLM нигде не логировать. Страница Settings показывает параметры только из белого списка `ENV_SETTING_KEYS` (`apps/api/src/settings.ts`): ключи, пароли, `DATABASE_URL`, `OPENAI_BASE_URL` туда не добавлять.

## Команды
- `docker compose up -d` — инфраструктура (Postgres, `docling-models` → Docling, TEI x2). Первая загрузка моделей — несколько ГБ.
- `pnpm install` · `pnpm migrate` · `pnpm dev:api` · `pnpm dev:worker` · `pnpm dev:web` (http://localhost:5173)
- `pnpm --filter @rag/web mock` + `pnpm dev:web` — интерфейс на мок-данных без backend (`apps/web/mock/mock-api.mjs`).
- `pnpm typecheck` · `pnpm test` (vitest, `apps/api/test`) · `pnpm build`
- `pnpm eval` — прогон `eval/questions.csv`, метрики и подсказка по порогу.
- `bash scripts/smoke-test.sh` — сквозная проверка работающей системы.

## Правила работы
- Разработка и запуск — только на Ubuntu (ноутбук ZenBook, сервер MS-A2). Копия на Windows служит только для правки кода и документации: здесь не запускать `docker compose`, `pnpm dev:*`, `pnpm migrate`, smoke-test и eval.
- ESM + `NodeNext`: относительные импорты в `apps/api` пишутся с `.js`.
- Контракт API продублирован в `apps/web/src/types.ts` — меняешь `apps/api/src/types.ts` или ответы маршрутов → обнови и его, и мок `apps/web/mock/mock-api.mjs` (skill `rag-api-change`).
- Новый параметр `.env`: схема в `apps/api/src/config.ts`, образец в `.env.example`, описание в `docs/configuration.md`; несекретный — добавить в `ENV_SETTING_KEYS`, а если он конфликтует с лимитами сервисов — правило в `settingsWarnings`.
- Журнал активности (`apps/api/src/activity.ts`, тексты — `MSG` в `activity-text.ts`): новый долгий этап индексации или действие пользователя → `logEvent` (и `setActivity` в worker). В сообщения и `params` — только имена файлов, числа и статусы: никогда текст вопросов, фрагменты документов, промпты, секреты. `logEvent` не вызывать внутри `withTx` и в `rag/answer.ts` — события чата пишутся в `routes/chat.ts`; частые события (опрос Docling, пакеты эмбеддингов) — через `Throttle`/`ProgressSteps`.
- Схема БД — только новыми файлами `db/migrations/NNN_*.sql`, старые не редактировать.
- Чистая логика (парсинг, чанкинг, ссылки) покрывается тестами в `apps/api/test`; перед завершением задачи: `pnpm typecheck && pnpm test`.
- Язык: интерфейс, комментарии в коде, сообщения и ошибки сервера, промпты — на английском; документация (`README.md`, `docs/`, `CLAUDE.md`, skills) — на русском; ответы LLM — на языке вопроса.
- Ноутбук ZenBook (16 ГБ ОЗУ, без GPU): не запускать локальные LLM; при нехватке памяти уменьшить `DOCLING_MEM` или временно остановить `rerank`. `RERANK_MEM` не опускать ниже 5g (reranker в простое ≈ 3,4 ГБ); `--max-batch-tokens` TEI не повышать без проверки (падение по OOM при старте).
- Согласованность лимитов: `RETRIEVE_CANDIDATES` ≤ `--max-client-batch-size` rerank (64, иначе HTTP 413), `EMBED_BATCH` ≤ embed (32); на CPU rerank ≈ 2–3 с на кандидата при таймауте TEI 120 с. Текущие значения и предупреждения — на странице Settings.

## Skills проекта (`.claude/skills/`)
`rag-dev-env`, `rag-add-format`, `rag-grounding-guard`, `rag-eval`, `rag-api-change`, `rag-deploy-server`.
