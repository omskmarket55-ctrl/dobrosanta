#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
app_dir="$PWD"
private_dir="${DOBROSANTA_DEMO_DIR:-$(dirname "$app_dir")/dobrosanta-demo-private}"
mkdir -p "$private_dir"
chmod 700 "$private_dir"
docker run --rm --user "$(id -u):$(id -g)" --network dobrosanta_default --env-file "${DOBROSANTA_ENV_FILE:-.env.production}" \
  -e DEMO_ACCESS_FILE=/access/accounts.json -e npm_config_cache=/tmp/npm-cache -e XDG_CACHE_HOME=/tmp/prisma-cache \
  -v "$app_dir:/project:ro" -v "$private_dir:/access" -w /tmp node:22-alpine sh -eu -c '
    mkdir -p /tmp/dobrosanta-demo
    cd /tmp/dobrosanta-demo
    mkdir -p prisma src/lib
    cp /project/prisma/schema.prisma /project/prisma/demo-corporate.ts prisma/
    cp /project/src/lib/crypto.ts src/lib/
    npm init -y >/dev/null
    npm install --no-audit --no-fund --silent @prisma/client@6.19.3 prisma@6.19.3 tsx@4.19.3
    npx --no-install prisma generate >/dev/null
    npx --no-install tsx prisma/demo-corporate.ts
  '
echo "Логины, пароли и ссылки: $private_dir/accounts.json"
echo "Посмотреть: cat '$private_dir/accounts.json' (не публикуйте содержимое)."
