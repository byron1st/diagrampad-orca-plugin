#!/usr/bin/env bash
# Stops the dev server this run started (by its PID and process group, never by name) and keeps the evidence.
# Usage: cleanup.sh EVIDENCE_DIR
set -uo pipefail

evidence=${1:?usage: cleanup.sh EVIDENCE_DIR}
env="$evidence/run.env"
[[ -f "$env" ]] || { echo "cleanup: no $env, nothing to stop"; exit 0; }
# shellcheck disable=SC1090
source "$env"

if kill -0 "$PID" 2>/dev/null; then
  kill -TERM -- "-$PID" 2>/dev/null || kill -TERM "$PID" 2>/dev/null
  for _ in $(seq 1 20); do kill -0 "$PID" 2>/dev/null || break; sleep 0.25; done
  kill -0 "$PID" 2>/dev/null && kill -KILL -- "-$PID" 2>/dev/null
fi
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "cleanup: port $PORT still has a listener; check $evidence/vite.log" >&2
  exit 1
fi
mv "$env" "$evidence/run.env.stopped"
echo "cleanup: stopped pid $PID on port $PORT; evidence kept in $evidence"
