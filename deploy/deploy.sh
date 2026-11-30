#!/usr/bin/env bash
# Safe, isolated deployment script for DobroSanta on a shared server.
# Does not touch other containers, databases, firewall, or SSH.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

if [ ! -f ".env.production" ]; then
  echo "ERROR: .env.production not found in $APP_DIR"
  echo "Run: cp .env.example .env.production && nano .env.production"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env.production
set +a

PORT="${DOBROSANTA_PORT:-3100}"

# Check if port is already occupied by a NON-dobrosanta process
if ss -tln 2>/dev/null | grep -q ":${PORT} "; then
  if ! docker ps --format '{{.Names}}' | grep -q '^dobrosanta-web$'; then
    echo "ERROR: Port 127.0.0.1:${PORT} is already in use by another project!"
    echo "Set a free port in .env.production, e.g. DOBROSANTA_PORT=3105"
    exit 1
  fi
fi

echo "=== 1. Starting PostgreSQL container ==="
docker compose -f compose.production.yml --env-file .env.production up -d db

echo "=== 2. Building & starting DobroSanta web container on 127.0.0.1:${PORT} ==="
docker compose -f compose.production.yml --env-file .env.production up -d --build web

echo "=== 3. Syncing Prisma schema inside temporary isolated node container ==="
docker run --rm \
  --network dobrosanta_default \
  --env-file .env.production \
  -v "$APP_DIR:/app" \
  -w /app \
  node:22-alpine \
  sh -c "npx --yes prisma@6.19.3 db push --skip-generate"

echo "=== 4. Health check ==="
sleep 2
curl -fsS "http://127.0.0.1:${PORT}/api/public/stats" >/dev/null && echo "OK: DobroSanta is responding on 127.0.0.1:${PORT}"
