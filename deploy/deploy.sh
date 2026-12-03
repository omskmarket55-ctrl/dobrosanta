#!/usr/bin/env bash
# Zero-touch, isolated deployment script for DobroSanta on a shared server.
# Auto-generates .env.production secrets, picks a free localhost port,
# starts isolated Docker containers, syncs Prisma schema, and seeds initial data.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

# 1. Auto-create .env.production with strong cryptographic secrets if missing
if [ ! -f ".env.production" ]; then
  echo "=== Creating .env.production with auto-generated secrets ==="
  gen_hex() {
    if command -v openssl >/dev/null 2>&1; then
      openssl rand -hex "$1"
    else
      head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'
    fi
  }

  PG_PASS="$(gen_hex 16)"
  SESS_SEC="$(gen_hex 32)"
  PICKUP_KEY="$(gen_hex 32)"

  # Pick first free port starting from 3100
  FREE_PORT=3100
  while ss -tln 2>/dev/null | grep -q ":${FREE_PORT} "; do
    FREE_PORT=$((FREE_PORT + 1))
  done

  cat > .env.production <<EOF
APP_URL=https://dobrosanta.ru
NODE_ENV=production
DOBROSANTA_PORT=${FREE_PORT}
POSTGRES_USER=dobrosanta
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=dobrosanta
DATABASE_URL=postgresql://dobrosanta:${PG_PASS}@db:5432/dobrosanta?schema=public
SESSION_SECRET=${SESS_SEC}
PICKUP_SECRET_ENCRYPTION_KEY=${PICKUP_KEY}
TBANK_MODE=sandbox
TBANK_TERMINAL_KEY=DemoTerminalKey
TBANK_PASSWORD=DemoTerminalPassword
TBANK_API_URL=https://rest-api-test.tinkoff.ru/v2
CHARITY_PAYMENTS_ENABLED=false
DEMO_AUTH_ENABLED=false
WILDBERRIES_DELEGATION_ENABLED=false
EOF
  chmod 600 .env.production
  echo "Created .env.production (port 127.0.0.1:${FREE_PORT})"
fi

set -a
# shellcheck disable=SC1091
source .env.production
set +a

PORT="${DOBROSANTA_PORT:-3100}"

echo "=== 1. Starting PostgreSQL container ==="
docker compose -f compose.production.yml --env-file .env.production up -d --wait db
for sql in deploy/company-tariff.sql deploy/corporate-options.sql deploy/pickup-details.sql deploy/organizer-exchange.sql deploy/technical-errors.sql; do
  docker compose -f compose.production.yml --env-file .env.production exec -T db \
    sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$sql"
done

echo "=== 2. Building & starting DobroSanta web container on 127.0.0.1:${PORT} ==="
docker compose -f compose.production.yml --env-file .env.production up -d --build web

echo "=== 3. Syncing Prisma schema, removing demo data & bootstrapping production ==="
docker run --rm \
  --network dobrosanta_default \
  --env-file .env.production \
  -v "$APP_DIR:/app" \
  -w /app \
  node:22-alpine \
  sh -c "npx --yes prisma@6.19.3 db push --skip-generate && mkdir -p /tmp/s && cp -r /app/prisma /app/src /tmp/s/ && cd /tmp/s && npm init -y >/dev/null && npm install --silent @prisma/client@6.19.3 && npx --yes prisma@6.19.3 generate >/dev/null && npx --yes tsx@4.19.3 prisma/clean-demo.ts && npx --yes tsx@4.19.3 prisma/seed-prod.ts"

echo "=== 4. Health check ==="
sleep 2
curl -fsS "http://127.0.0.1:${PORT}/api/public/stats" >/dev/null && echo "OK: DobroSanta running on 127.0.0.1:${PORT}"
