#!/usr/bin/env bash
# Backup: PostgreSQL dump + original documents -> backups/rag-<date>.tar.gz
# Works both on the laptop (./data/storage) and on the server (the containers' storage volume).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
TS=$(date +%Y%m%d-%H%M%S)
OUT=backups/rag-$TS
mkdir -p "$OUT"

echo ">> pg_dump"
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-rag}" -d "${POSTGRES_DB:-rag}" -Fc > "$OUT/db.dump"

echo ">> original documents"
if docker compose ps --services --status running | grep -qx api; then
  docker compose exec -T api tar -C /data/storage -cf - . > "$OUT/storage.tar"
else
  tar -C "${STORAGE_DIR:-./data/storage}" -cf "$OUT/storage.tar" .
fi

tar -C backups -czf "backups/rag-$TS.tar.gz" "rag-$TS" && rm -rf "$OUT"
echo "Done: backups/rag-$TS.tar.gz"
