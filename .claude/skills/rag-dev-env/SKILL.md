---
name: rag-dev-env
description: Запуск, остановка и диагностика локального окружения RAG Pilot на ноутбуке (Docker-инфраструктура + pnpm dev). Использовать, когда нужно поднять систему, проверить health, разобраться, почему не индексируются документы или не отвечает чат.
---

# Локальное окружение RAG Pilot

## Запуск с нуля
1. Проверить инструменты: `docker compose version`, `node -v` (≥ 22), `pnpm -v`. Если нет — `bash scripts/setup-ubuntu.sh`.
2. `.env`: если файла нет — `cp .env.example .env`, сгенерировать `API_KEY` (`openssl rand -hex 24`), задать `POSTGRES_PASSWORD` и `DATABASE_URL` с тем же паролем, ключ LLM (`ANTHROPIC_API_KEY` или `OPENAI_API_KEY`). Не печатать значения ключей в чат.
3. `docker compose up -d` → дождаться готовности (первый запуск скачивает модели BGE-M3 и reranker, ~5 ГБ):
   `curl -s localhost:8081/health; curl -s localhost:8082/health; curl -s localhost:5001/health`
4. `pnpm install && pnpm migrate`
5. В трёх терминалах (или в фоне): `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:web`.
6. Проверка: `curl -s localhost:8080/api/health` → все поля `true`; затем `bash scripts/smoke-test.sh`.

## Диагностика
| Симптом | Где смотреть | Типичная причина |
|---|---|---|
| Документ висит в `queued` | запущен ли `pnpm dev:worker` | worker не запущен |
| Документ `failed` | поле `error` в `GET /api/documents`, лог worker | Docling не ответил (память/таймаут), скан без текста, неверная сигнатура файла |
| `embed`/`rerank` = false | `docker compose logs embed rerank` | модель ещё скачивается; не хватает памяти |
| Всегда «не найдено» | `pnpm eval`, `topScore` в ответе `/api/query` | порог `MIN_RERANK_SCORE` слишком высок; документ не `ready` |
| 401 в чате | `API_KEY` в `.env` и в форме входа | ключ сменился — выйти и войти заново |
| Ошибка LLM | лог api | нет/неверный ключ LLM, неверное имя `LLM_MODEL` |

## Память ноутбука (16 ГБ)
Пик: Docling ≈ 3–6 ГБ, два TEI ≈ 2–3 ГБ каждый, Postgres < 1 ГБ. Если система «тормозит»: `DOCLING_MEM=4g`, индексировать файлы небольшими партиями, при отладке UI использовать мок (`pnpm --filter @rag/web mock`).

## Остановка
`docker compose stop` (данные сохраняются в томах). Полная очистка данных — только по явной просьбе пользователя: `docker compose down -v`.
