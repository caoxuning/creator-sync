#!/usr/bin/env bash
# POSIX counterpart of scripts/start.ps1 (macOS/Linux). Windows flow is unchanged.
# Starts the recorded-owned API/web dev processes on local-only ports.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
cd "$PROJECT_ROOT"
read_local_environment

DOCKER="$(find_docker)"
"$DOCKER" compose --env-file "$PROJECT_ROOT/.env" -f "$PROJECT_ROOT/infra/compose.yaml" up -d --wait db

RUNTIME="$PROJECT_ROOT/.runtime"
mkdir -p "$RUNTIME"
PID_FILE="$RUNTIME/processes-posix.json"
if [ -f "$PID_FILE" ]; then
  while read -r pid _rest; do
    [ -n "$pid" ] || continue
    if pid_alive "$pid"; then
      die 'A project process is already running. Use scripts/stop.sh before starting another copy.'
    fi
  done < "$PID_FILE"
fi

API_PORT_FREE="$(find_free_port "$API_PORT")"
WEB_PORT_FREE="$(find_free_port "$WEB_PORT")"
export APP_ORIGINS="http://127.0.0.1:$WEB_PORT_FREE,http://localhost:$WEB_PORT_FREE"
export API_BASE_URL="http://127.0.0.1:$API_PORT_FREE"
PYTHON="$(venv_python)"
NEXT="$PROJECT_ROOT/node_modules/next/dist/bin/next"
[ -x "$PYTHON" ] && [ -f "$NEXT" ] || die 'Dependencies missing. Run scripts/setup.sh.'

(cd "$PROJECT_ROOT/apps/api" && "$PYTHON" -m alembic upgrade head)

# Foreground children of this script; stop.sh kills only these recorded PIDs.
(cd "$PROJECT_ROOT/apps/api" && exec "$PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port "$API_PORT_FREE" --no-access-log) >"$RUNTIME/api.out.log" 2>"$RUNTIME/api.err.log" &
API_PID=$!
(cd "$PROJECT_ROOT" && exec node "$NEXT" dev "$PROJECT_ROOT/apps/web" --hostname 127.0.0.1 --port "$WEB_PORT_FREE") >"$RUNTIME/web.out.log" 2>"$RUNTIME/web.err.log" &
WEB_PID=$!
printf '%s api\n%s web\n' "$API_PID" "$WEB_PID" > "$PID_FILE"

if ! wait_ready "http://127.0.0.1:$API_PORT_FREE/health/ready" || ! wait_ready "http://127.0.0.1:$WEB_PORT_FREE/login"; then
  die 'Startup did not become ready; inspect .runtime logs and use stop.sh to stop owned processes.'
fi
echo "Preview: http://127.0.0.1:$WEB_PORT_FREE/login"
echo "API documentation: http://127.0.0.1:$API_PORT_FREE/docs"
