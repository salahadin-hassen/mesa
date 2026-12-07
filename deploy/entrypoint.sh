#!/usr/bin/env sh
# Migrate, seed what is missing (the seed is idempotent), then serve.
set -eu
cd /app/backend
alembic upgrade head
if [ "${MESA_SEED:-1}" = "1" ]; then
  if [ "${MESA_SEED_DEMO_ORDERS:-0}" = "1" ]; then
    python -m app.seed --demo-orders
  else
    python -m app.seed
  fi
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips='*'
