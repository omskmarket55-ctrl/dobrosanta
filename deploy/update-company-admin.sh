#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
compose=(docker compose -f compose.production.yml --env-file .env.production)
"${compose[@]}" up -d --wait db
for sql in deploy/company-tariff.sql deploy/corporate-options.sql deploy/pickup-details.sql deploy/organizer-exchange.sql deploy/technical-errors.sql deploy/acquiring-settings.sql; do
  "${compose[@]}" exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$sql"
done
"${compose[@]}" up -d --build --no-deps web
address="$("${compose[@]}" port web 3000)"
curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 "http://${address}/api/public/stats" > /dev/null
echo 'Приложение обновлено. База сохранена, API отвечает.'
