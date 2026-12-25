#!/usr/bin/env bash
# Restore from backups/rag-<date>.tar.gz. WARNING: replaces the current data.
# Usage: bash scripts/restore.sh backups/rag-20261206-120000.tar.gz
set -euo pipefail
cd "$(dirname "$0")/.."
ARCHIVE=${1:?specify the archive}
set -a; [ -f .env ] && . ./.env; set +a
read -r -p "Current documents and index will be replaced. Continue? [y/N] " ok
[ "$ok" = "y" ] || exit 1

TMP=$(mktemp -d)
tar -C "$TMP" -xzf "$ARCHIVE"
DIR=$(find "$TMP" -maxdepth 1 -type d -name 'rag-*' | head -1)

echo ">> database"
docker compose up -d postgres
until docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-rag}" >/dev/null; do sleep 2; done
docker compose exec -T postgres pg_restore -U "${POSTGRES_USER:-rag}" -d "${POSTGRES_DB:-rag}" --clean --if-exists --no-owner < "$DIR/db.dump"

echo ">> original documents"
if docker compose --profile app ps --services --status running 2>/dev/null | grep -qx api; then
  docker compose exec -T api sh -c 'rm -rf /data/storage/* && tar -C /data/storage -xf -' < "$DIR/storage.tar"
else
  mkdir -p "${STORAGE_DIR:-./data/storage}"
  tar -C "${STORAGE_DIR:-./data/storage}" -xf "$DIR/storage.tar"
fi
rm -rf "$TMP"
echo "Done. Check with: bash scripts/smoke-test.sh"
