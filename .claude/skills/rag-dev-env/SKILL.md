---
name: rag-dev-env
description: Запуск, остановка и диагностика локального окружения RAG Pilot на ноутбуке (Docker-инфраструктура + pnpm dev). Использовать, когда нужно поднять систему, проверить health, разобраться, почему не индексируются документы или не отвечает чат.
---

# Локальное окружение RAG Pilot

## Запуск с нуля
1. Проверить инструменты: `docker compose version`, `node -v` (≥ 22), `pnpm -v`. Если нет — `bash scripts/setup-ubuntu.sh`.
2. `.env`: если файла нет — `cp .env.example .env`, сгенерировать `API_KEY` (`openssl rand -hex 24`), задать `POSTGRES_PASSWORD` и `DATABASE_URL` с тем же паролем, ключ LLM (`ANTHROPIC_API_KEY` или `OPENAI_API_KEY`). Не печатать значения ключей в чат.
3. `docker compose up -d` → дождаться готовности (первый запуск скачивает модели BGE-M3 и reranker, ~5 ГБ; одноразовый `docling-models` докачивает EasyOCR `cyrillic_g2` в том `docling-cache`, Docling стартует только после его успешного завершения):
   `docker compose ps -a docling-models` (должен быть `Exited (0)`), затем `curl -s localhost:8081/health; curl -s localhost:8082/health; curl -s localhost:5001/health`
4. `pnpm install && pnpm migrate`
5. В трёх терминалах (или в фоне): `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:web`.
6. Проверка: `curl -s localhost:8080/api/health` → все поля `true`; страница Settings (`http://localhost:5173/#/settings`) — без предупреждений о несовместимых значениях; затем `bash scripts/smoke-test.sh`.

## Диагностика
| Симптом | Где смотреть | Типичная причина |
|---|---|---|
| Документ висит в `queued` | страница Activity (`#/activity`): строка состояния worker'а; запущен ли `pnpm dev:worker` | worker не запущен или не отвечает; повторная попытка после ошибки (сообщение `failed (attempt N of 3), retrying`) |
| Непонятно, что делает система | страница Activity | этап индексации и время в строке состояния, последние сообщения журнала (фильтр «Errors only») |
| Документ `failed` | поле `error` в `GET /api/documents`, лог worker | Docling не ответил (память/таймаут `DOCLING_TIMEOUT_MS`), скан без текста, неверная сигнатура файла |
| Docling HTTP 500 `Missing ... cyrillic_g2.pth` | `docker compose logs docling-models` | модель не скачалась (нет сети при первом запуске) — `docker compose up -d docling-models` повторно |
| Долгий скан, документ долго в `processing` | лог worker, `docker compose logs docling` | норма для CPU: OCR ≈ 7,5 с/страница (270 страниц ≈ 35 мин); предел — `DOCLING_TIMEOUT_MS` (1 ч) |
| `embed`/`rerank` = false | `docker compose logs embed rerank`, `docker compose ps -a` | модель ещё скачивается; не хватает памяти (exit 137 — OOM: `RERANK_MEM` < 5g или повышен `--max-batch-tokens`) |
| Чат: ошибка rerank HTTP 413 | страница Settings | `RETRIEVE_CANDIDATES` больше `--max-client-batch-size` rerank (64) |
| Чат: таймаут rerank (120 с) | лог api | на CPU ≈ 2–3 с на кандидата — уменьшить `RETRIEVE_CANDIDATES` (на ноутбуке 12) |
| Всегда «не найдено» | `pnpm eval`, `topScore` в ответе `/api/query` | порог `MIN_RERANK_SCORE` слишком высок; документ не `ready` |
| 401 в чате | `API_KEY` в `.env` и в форме входа | ключ сменился — выйти и войти заново |
| Ошибка LLM | лог api | нет/неверный ключ LLM, неверное имя `LLM_MODEL` |

## Память ноутбука (16 ГБ)
Лимиты в `docker-compose.yml`: Docling `DOCLING_MEM` (6g), embed 4g, rerank `RERANK_MEM` (5g; в простое ≈ 3,4 ГБ — ниже 5g не ставить), Postgres 2g. Если система «тормозит»: `DOCLING_MEM=4g`, индексировать файлы небольшими партиями, при работе без чата временно `docker compose stop rerank`, при отладке UI использовать мок (`pnpm --filter @rag/web mock`). Подробности и замеры — `docs/configuration.md`.

## Остановка
`docker compose stop` (данные сохраняются в томах). Полная очистка данных — только по явной просьбе пользователя: `docker compose down -v`.
