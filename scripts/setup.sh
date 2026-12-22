#!/usr/bin/env bash
# POSIX counterpart of scripts/setup.ps1 (macOS/Linux). Windows flow is unchanged.
# Installs dependencies, generates a random local DB password, starts the PostgreSQL
# container and migrates. No fixed-password demo accounts are created.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
cd "$PROJECT_ROOT"

PYTHON_BIN="$(find_python312)"
RUNTIME="$PROJECT_ROOT/.runtime"
mkdir -p "$RUNTIME"
ENV_PATH="$PROJECT_ROOT/.env"
if [ ! -f "$ENV_PATH" ]; then
  secret="$("$PYTHON_BIN" -c 'import secrets; print(secrets.token_hex(24))')"
  db_port="$(find_free_port 5432)"
  api_port="$(find_free_port 8000)"
  web_port="$(find_free_port 3000)"
  umask 077
  cat > "$ENV_PATH" <<EOF
POSTGRES_PASSWORD=$secret
DB_PORT=$db_port
API_PORT=$api_port
WEB_PORT=$web_port
APP_ORIGINS=http://127.0.0.1:$web_port,http://localhost:$web_port
COOKIE_SECURE=false
ENVIRONMENT=development
WORKER_ENABLED=false
REDIS_URL=redis://127.0.0.1:6379/0
CLEANUP_INTERVAL=60
EOF
fi
read_local_environment

VENV="$PROJECT_ROOT/.venv"
if [ ! -x "$VENV/bin/python" ]; then "$PYTHON_BIN" -m venv "$VENV"; fi
"$VENV/bin/python" -m pip install --upgrade pip >/dev/null
# requirements.lock is generated per platform. The committed lock targets Windows;
# on POSIX regenerate it locally when pip reports a missing/incompatible pin.
if ! "$VENV/bin/python" -m pip install -r "$PROJECT_ROOT/apps/api/requirements.lock"; then
  echo 'Locked install failed on this platform. Resolving from pyproject and regenerating requirements.lock (review the diff before committing).' >&2
  "$VENV/bin/python" -m pip install -e "$PROJECT_ROOT/apps/api[test]"
  (cd "$PROJECT_ROOT/apps/api" && "$VENV/bin/python" scripts/lock_dependencies.py)
fi
if [ -f "$PROJECT_ROOT/package-lock.json" ]; then npm ci --no-audit --no-fund; else npm install; fi

DOCKER="$(find_docker)"
"$DOCKER" info --format '{{.ServerVersion}}' >/dev/null
"$DOCKER" compose --env-file "$ENV_PATH" -f "$PROJECT_ROOT/infra/compose.yaml" up -d --wait db
(cd "$PROJECT_ROOT/apps/api" && "$VENV/bin/python" -m alembic upgrade head)
echo 'Setup complete. Run scripts/start.sh. No demo accounts or fixed passwords were created.'
