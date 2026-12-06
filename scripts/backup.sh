#!/usr/bin/env bash
# Резервная копия: дамп PostgreSQL + оригиналы документов -> backups/rag-<дата>.tar.gz
# Работает и на ноутбуке (хранилище ./data/storage), и на сервере (том storage контейнеров).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
TS=$(date +%Y%m%d-%H%M%S)
OUT=backups/rag-$TS
mkdir -p "$OUT"

echo ">> pg_dump"
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-rag}" -d "${POSTGRES_DB:-rag}" -Fc > "$OUT/db.dump"

echo ">> оригиналы документов"
if docker compose ps --services --status running | grep -qx api; then
  docker compose exec -T api tar -C /data/storage -cf - . > "$OUT/storage.tar"
else
  tar -C "${STORAGE_DIR:-./data/storage}" -cf "$OUT/storage.tar" .
fi

tar -C backups -czf "backups/rag-$TS.tar.gz" "rag-$TS" && rm -rf "$OUT"
echo "Готово: backups/rag-$TS.tar.gz"
