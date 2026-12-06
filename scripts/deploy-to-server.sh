#!/usr/bin/env bash
# Перенос проекта с ноутбука на домашний сервер MS-A2 и запуск всех контейнеров.
# Использование: SERVER=user@192.168.0.109 bash scripts/deploy-to-server.sh [--with-data]
#   --with-data  — дополнительно перенести документы и индекс (backup -> scp -> restore)
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER=${SERVER:?задайте SERVER=user@host}
REMOTE_DIR=${REMOTE_DIR:-~/rag-pilot}

echo ">> копирование исходников на $SERVER:$REMOTE_DIR"
rsync -az --delete \
  --exclude node_modules --exclude 'apps/*/dist' --exclude data --exclude backups \
  --exclude .env --exclude 'eval/results-*' \
  ./ "$SERVER:$REMOTE_DIR/"

ssh "$SERVER" "test -f $REMOTE_DIR/.env" || {
  echo "!! На сервере нет $REMOTE_DIR/.env. Создайте его из .env.example (другие пароли и API_KEY!) и повторите."
  exit 1
}

echo ">> сборка и запуск на сервере"
ssh "$SERVER" "cd $REMOTE_DIR && docker compose --profile app up -d --build && docker compose ps"

if [ "${1:-}" = "--with-data" ]; then
  echo ">> перенос данных"
  bash scripts/backup.sh
  LATEST=$(ls -t backups/rag-*.tar.gz | head -1)
  ssh "$SERVER" "mkdir -p $REMOTE_DIR/backups"
  scp "$LATEST" "$SERVER:$REMOTE_DIR/backups/"
  ssh -t "$SERVER" "cd $REMOTE_DIR && bash scripts/restore.sh backups/$(basename "$LATEST")"
fi

echo ">> проверка"
ssh "$SERVER" "cd $REMOTE_DIR && bash scripts/smoke-test.sh http://localhost:8088"
