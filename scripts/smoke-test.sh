#!/usr/bin/env bash
# Быстрая проверка работающей системы: health -> загрузка тестового файла -> вопрос с ответом -> вопрос без ответа.
# Использование: bash scripts/smoke-test.sh [базовый URL, по умолчанию http://localhost:8080]
set -euo pipefail
cd "$(dirname "$0")/.."
BASE=${1:-http://localhost:8080}
set -a; [ -f .env ] && . ./.env; set +a
AUTH="Authorization: Bearer ${API_KEY:?нет API_KEY в .env}"

echo ">> health"; curl -fsS "$BASE/api/health"; echo

echo ">> загрузка eval/sample/smoke.md"
curl -fsS -H "$AUTH" -F "files=@eval/sample/smoke.md" "$BASE/api/documents"; echo
for i in $(seq 1 60); do
  st=$(curl -fsS -H "$AUTH" "$BASE/api/documents" | grep -o '"file_name":"smoke.md"[^}]*"status":"[a-z]*"' | grep -o 'status":"[a-z]*' | cut -d'"' -f3 || true)
  [ "$st" = "ready" ] && break
  [ "$st" = "failed" ] && { echo "Индексация не удалась"; exit 1; }
  sleep 2
done
echo "статус: ${st:-unknown}"

ask() { curl -fsS -H "$AUTH" -H 'content-type: application/json' -d "{\"question\":\"$1\"}" "$BASE/api/query" | head -c 600; echo; }
echo ">> вопрос с ответом";   ask "Какой код подтверждения указан в тестовом документе?"
echo ">> вопрос без ответа";  ask "Какая погода была на Марсе вчера?"
