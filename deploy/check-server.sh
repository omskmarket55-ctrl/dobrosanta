#!/usr/bin/env bash
# Read-only server diagnostic script (TZ Section 21.1).
# Makes ZERO changes to the server.
set -euo pipefail

echo "=== 1. System & Resources ==="
whoami
uname -a
uptime
free -h
df -h /

echo ""
echo "=== 2. Listening Ports (check for conflicts before picking DOBROSANTA_PORT) ==="
ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null || true

echo ""
echo "=== 3. Docker & Running Containers ==="
docker --version 2>/dev/null || echo "Docker not found"
docker compose version 2>/dev/null || true
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null || true

echo ""
echo "=== 4. Reverse Proxy ==="
if command -v nginx >/dev/null 2>&1; then
  echo "Nginx installed:"
  ls -la /etc/nginx/sites-enabled/ 2>/dev/null || true
fi
if command -v caddy >/dev/null 2>&1; then
  echo "Caddy installed"
fi
