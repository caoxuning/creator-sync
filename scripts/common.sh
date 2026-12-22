#!/usr/bin/env bash
# POSIX counterpart of scripts/common.ps1 for macOS/Linux development.
# Windows scripts are unchanged; this file never runs on Windows.
# Contract: local-only binds, random secrets, no data deletion, no SQLite substitute.
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

die() { printf '%s\n' "$*" >&2; exit 1; }

find_docker() {
  command -v docker >/dev/null 2>&1 || die 'Docker is not installed. Install/start Docker first; no alternative database will be substituted.'
  command -v docker
}

find_python312() {
  local candidate
  for candidate in "${PYTHON:-}" python3.12 python3; do
    [ -n "$candidate" ] || continue
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; sys.exit(0 if sys.version_info[:2]==(3,12) else 1)' 2>/dev/null; then
      command -v "$candidate"; return 0
    fi
  done
  die 'Python 3.12 not found. Install it (e.g. brew install python@3.12) or set PYTHON=/path/to/python3.12.'
}

find_free_port() {
  local start="$1" port
  for ((port=start; port<start+100; port++)); do
    if ! python3 - "$port" <<'PY' 2>/dev/null
import socket, sys
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(1)
finally:
    s.close()
PY
    then continue; fi
    printf '%s' "$port"; return 0
  done
  die "No available local port near $start."
}

read_local_environment() {
  local env_file="$PROJECT_ROOT/.env"
  [ -f "$env_file" ] || die 'Run scripts/setup.sh first.'
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ "$line" =~ ^([A-Z_]+)=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"; value="${BASH_REMATCH[2]}"
      export "$key=$value"
    fi
  done < "$env_file"
  export DATABASE_URL="postgresql+psycopg://bcp:${POSTGRES_PASSWORD}@127.0.0.1:${DB_PORT}/bcp"
}

venv_python() { printf '%s' "$PROJECT_ROOT/.venv/bin/python"; }

pid_alive() { kill -0 "$1" 2>/dev/null; }

wait_ready() {
  local url="$1" tries="${2:-60}" i
  for ((i=0; i<tries; i++)); do
    if curl -fsS -o /dev/null --max-time 4 "$url"; then return 0; fi
    sleep 2
  done
  return 1
}
