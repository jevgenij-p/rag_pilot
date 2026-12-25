# RAG Pilot

Пилот RAG-платформы: загрузка многоязычных документов разных форматов, ответы на вопросы **только по ним** — со ссылками на документ и его часть и честным «не найдено».

- Чат и REST API — React + TypeScript + Node.js (Fastify).
- Только бесплатные компоненты, on-premise, с лицензиями для коммерческого использования.
- Генерация ответа — внешняя LLM по API (Claude по умолчанию; поддерживается любой OpenAI-совместимый API).
- Разработка на ноутбуке ASUS ZenBook UX425EA, эксплуатация на сервере MINISFORUM MS-A2 (оба — Ubuntu 26.04).

Документы проекта (Word): `docs/RAG_Pilot_План.docx`, `docs/RAG_Pilot_Архитектура.docx`, `docs/RAG_Pilot_Руководство.docx`.
Параметры индексации и поиска (влияние на качество и скорость): [`docs/configuration.md`](docs/configuration.md). Текущие значения и предупреждения о несовместимых сочетаниях — в интерфейсе на странице **Settings** (`#/settings`).

## Быстрый старт (ноутбук)
```bash
bash scripts/setup-ubuntu.sh          # Docker, Node.js 24, pnpm (один раз)
cp .env.example .env                  # задать API_KEY, POSTGRES_PASSWORD (и в DATABASE_URL), ANTHROPIC_API_KEY
docker compose up -d                  # Postgres+pgvector, Docling, TEI (BGE-M3, reranker)
pnpm install && pnpm migrate
pnpm dev:api & pnpm dev:worker & pnpm dev:web   # чат: http://localhost:5173
bash scripts/smoke-test.sh            # сквозная проверка
```

## Сервер
```bash
SERVER=user@192.168.0.109 bash scripts/deploy-to-server.sh --with-data   # чат: http://<server>:8088
```

## Структура
```
apps/api      API + worker индексации (Node.js, Fastify, TypeScript)
apps/web      чат, управление документами, страницы Activity и Settings (React, Vite)
db/migrations схема PostgreSQL (pgvector + полнотекстовый индекс)
eval/         тестовые вопросы и результаты оценки
scripts/      установка, бэкап/восстановление, перенос на сервер, smoke-test
.claude/      Skills для Claude Code; CLAUDE.md — правила проекта
docs/         документы проекта (Word), справочник параметров configuration.md
docs/ui       скриншоты интерфейса
docs/icons    логотипы и иконки (SVG), описание и примеры подключения — docs/icons/README.md
```

## Форматы
| Формат | Парсер | Локатор в ссылке |
|---|---|---|
| PDF (текст и сканы), изображения | Docling (+OCR) | страница |
| DOCX, HTML | Docling | раздел, абзацы |
| PPTX | Docling | слайд |
| XLSX, CSV | ExcelJS | лист, строки, ячейки |
| TXT, MD | встроенный | раздел, строки |

## API (все, кроме health, — с заголовком `Authorization: Bearer <API_KEY>`)
| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/health` | состояние БД, Docling, TEI, модель LLM |
| POST | `/api/documents` | загрузка файлов (multipart, поле `files`) |
| GET | `/api/documents` | список документов, статусы и длительность индексации |
| GET | `/api/documents/:id` | карточка документа |
| GET | `/api/documents/:id/file` | оригинал файла |
| GET | `/api/documents/:id/chunks` | фрагменты документа с локаторами |
| GET | `/api/chunks/:id` | один фрагмент |
| POST | `/api/documents/:id/reindex` | переиндексация |
| DELETE | `/api/documents/:id` | удаление документа, его фрагментов и файла |
| POST | `/api/query` | вопрос → JSON `{status, answer, sources, citations}` |
| POST | `/api/chat` | вопрос в диалоге, потоковый ответ (SSE) |
| GET | `/api/conversations`, `/api/conversations/:id/messages` | история чата |
| DELETE | `/api/conversations/:id` | удаление диалога |
| GET | `/api/activity?limit=50&minLevel=info` | журнал активности (новые сверху, `limit` 1–200, `minLevel` `info`/`warn`/`error`) и состояние worker'а индексации: чем занят, когда последний раз отвечал |
| GET | `/api/settings` | текущие настройки индексации и поиска (только чтение, без секретов), параметры TEI и Docling, предупреждения о несовместимых значениях |

Пример:
```bash
curl -s -H "Authorization: Bearer $API_KEY" -H 'content-type: application/json' \
  -d '{"question":"Какой срок поставки по договору?"}' http://localhost:8080/api/query
```

## Проверки
`pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm eval` · `bash scripts/smoke-test.sh`
