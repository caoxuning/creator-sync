#!/usr/bin/env bash
# POSIX counterpart of scripts/stop.ps1 (macOS/Linux). Windows flow is unchanged.
# Stops only the recorded API/web PIDs. The database container and volume are preserved.
# Never run `docker compose down -v`: it deletes the database volume.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"
PID_FILE="$PROJECT_ROOT/.runtime/processes-posix.json"
if [ ! -f "$PID_FILE" ]; then echo 'No owned processes recorded.'; exit 0; fi
while read -r pid name; do
  [ -n "$pid" ] || continue
  if pid_alive "$pid"; then
    kill "$pid" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do pid_alive "$pid" || break; sleep 0.3; done
    if pid_alive "$pid"; then kill -9 "$pid" 2>/dev/null || true; fi
    echo "Stopped $name (pid $pid)."
  fi
done < "$PID_FILE"
rm -f "$PID_FILE"
echo 'Stopped only the recorded API/web processes. PostgreSQL data and container were preserved.'
