#!/usr/bin/env bash
# Boots MESA in production mode on a throwaway database for Playwright:
# FastAPI serves the built SPA and the API from one origin, exactly as deployed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export MESA_ENVIRONMENT=production
export MESA_DATABASE_URL="${MESA_E2E_DATABASE_URL:-postgresql+psycopg://mesa@127.0.0.1:5544/mesa_e2e}"
export MESA_SECRET_KEY="e2e-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
export MESA_COOKIE_SECURE=false
export MESA_SHOW_DEMO_LOGINS=true
export MESA_ALLOW_DEMO_PASSWORDS=1
export MESA_FRONTEND_DIST="$ROOT/frontend/dist"
cd "$ROOT/backend"
.venv/bin/alembic upgrade head >/dev/null
.venv/bin/python -m app.seed --reset
exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "${MESA_E2E_PORT:-8001}" --log-level warning
