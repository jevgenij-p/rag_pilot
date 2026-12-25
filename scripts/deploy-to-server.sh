#!/usr/bin/env bash
# Moves the project from the laptop to the MS-A2 home server and starts all containers.
# Usage: SERVER=user@192.168.0.109 bash scripts/deploy-to-server.sh [--with-data]
#   --with-data  — also transfer documents and the index (backup -> scp -> restore)
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER=${SERVER:?set SERVER=user@host}
REMOTE_DIR=${REMOTE_DIR:-~/rag-pilot}

echo ">> copying sources to $SERVER:$REMOTE_DIR"
rsync -az --delete \
  --exclude node_modules --exclude 'apps/*/dist' --exclude data --exclude backups \
  --exclude .env --exclude 'eval/results-*' \
  ./ "$SERVER:$REMOTE_DIR/"

ssh "$SERVER" "test -f $REMOTE_DIR/.env" || {
  echo "!! $REMOTE_DIR/.env is missing on the server. Create it from .env.example (with different passwords and API_KEY!) and retry."
  exit 1
}

echo ">> building and starting on the server"
ssh "$SERVER" "cd $REMOTE_DIR && docker compose --profile app up -d --build && docker compose ps"

if [ "${1:-}" = "--with-data" ]; then
  echo ">> transferring data"
  bash scripts/backup.sh
  LATEST=$(ls -t backups/rag-*.tar.gz | head -1)
  ssh "$SERVER" "mkdir -p $REMOTE_DIR/backups"
  scp "$LATEST" "$SERVER:$REMOTE_DIR/backups/"
  ssh -t "$SERVER" "cd $REMOTE_DIR && bash scripts/restore.sh backups/$(basename "$LATEST")"
fi

echo ">> checking"
ssh "$SERVER" "cd $REMOTE_DIR && bash scripts/smoke-test.sh http://localhost:8088"
