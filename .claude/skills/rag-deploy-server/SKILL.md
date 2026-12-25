---
name: rag-deploy-server
description: Перенос RAG Pilot с ноутбука разработки на домашний сервер MINISFORUM MS-A2 (Ubuntu 26.04, 96 ГБ ОЗУ) и обновление уже развёрнутой версии. Использовать при задачах «выкати на сервер», «перенеси документы», «обнови сервер», «сделай бэкап».
---

# Развёртывание на сервер MS-A2

Сервер: Ubuntu 26.04.1, Ryzen 9 9955HX (16/32), 96 ГБ, NVMe 2 ТБ, LAN enp3s0 (адрес в профиле — 192.168.0.109, уточнить у владельца).
Все действия на сервере — с подтверждения владельца; `sudo` не вводить за него: если нужен — попросить выполнить команду самому.

## Первичная установка
1. На сервере: `bash scripts/setup-ubuntu.sh` (Docker, Node, pnpm) — скрипт копируется первым rsync или вручную.
2. Перед запуском проверить gate-пункты профиля сервера: Docker/Compose работают, есть свободное место (`df -h`), бэкап-диск/папка определены.
3. На сервере создать `~/rag-pilot/.env` из `.env.example`: **новые** `API_KEY` и `POSTGRES_PASSWORD`, `NODE_ENV=production`, ключ LLM. Для сервера можно `DOCLING_MEM=12g`, `RETRIEVE_CANDIDATES=20…40` (не больше 64 — `--max-client-batch-size` rerank, иначе HTTP 413; выше 40 векторная часть почти ничего не добавляет из-за `hnsw.ef_search=40`). Подробности — `docs/configuration.md`.
4. С ноутбука: `SERVER=user@host bash scripts/deploy-to-server.sh` (код) или с `--with-data` (код + документы + индекс).
5. Проверка: страница Settings (`http://<server>:8088/#/settings`) без предупреждений, `bash scripts/smoke-test.sh http://<server>:8088`, затем `pnpm eval` против сервера (через `DATABASE_URL`/туннель) или ручные вопросы из `eval/questions.csv`.

## Обновление версии
`git pull`/rsync → `docker compose --profile app up -d --build` → миграции применяются при старте api автоматически → smoke-test.
Перед обновлением с миграциями — `bash scripts/backup.sh`.

## Эксплуатация
- Наружу открыт только порт веб-интерфейса `WEB_PORT` (8088) в локальной сети; Postgres, Docling, TEI, API слушают 127.0.0.1. Публикация в интернет — отдельная задача (TLS, reverse proxy, firewall), без неё не открывать.
- Бэкап: `bash scripts/backup.sh` по cron (ежедневно) + копия архива вне сервера (единственный SSD — точка отказа).
- Логи: `docker compose logs -f api worker`; состояние: `docker compose ps`, `curl localhost:8080/api/health`.
- Откат: `bash scripts/restore.sh backups/<архив>` + предыдущая версия кода.
