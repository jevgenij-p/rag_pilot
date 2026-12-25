#!/usr/bin/env bash
# Quick check of a running system: health -> upload a test file -> answerable question -> unanswerable question.
# Usage: bash scripts/smoke-test.sh [base URL, default http://localhost:8080]
set -euo pipefail
cd "$(dirname "$0")/.."
BASE=${1:-http://localhost:8080}
set -a; [ -f .env ] && . ./.env; set +a
AUTH="Authorization: Bearer ${API_KEY:?API_KEY is missing in .env}"

echo ">> health"; curl -fsS "$BASE/api/health"; echo

echo ">> uploading eval/sample/smoke.md"
curl -fsS -H "$AUTH" -F "files=@eval/sample/smoke.md" "$BASE/api/documents"; echo
for i in $(seq 1 60); do
  st=$(curl -fsS -H "$AUTH" "$BASE/api/documents" | grep -o '"file_name":"smoke.md"[^}]*"status":"[a-z]*"' | grep -o 'status":"[a-z]*' | cut -d'"' -f3 || true)
  [ "$st" = "ready" ] && break
  [ "$st" = "failed" ] && { echo "Indexing failed"; exit 1; }
  sleep 2
done
echo "status: ${st:-unknown}"

ask() { curl -fsS -H "$AUTH" -H 'content-type: application/json' -d "{\"question\":\"$1\"}" "$BASE/api/query" | head -c 600; echo; }
echo ">> answerable question";   ask "Какой код подтверждения указан в тестовом документе?"
echo ">> unanswerable question";  ask "Какая погода была на Марсе вчера?"
