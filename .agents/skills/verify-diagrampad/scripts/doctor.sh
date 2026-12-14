#!/usr/bin/env bash
# Read-only check that the instance started by launch.sh is worth driving.
# Usage: doctor.sh EVIDENCE_DIR      Exit 0 when healthy; every line says what was checked.
set -uo pipefail

evidence=${1:?usage: doctor.sh EVIDENCE_DIR}
env="$evidence/run.env"
[[ -f "$env" ]] || { echo "FAIL no $env: this run never launched, or it was cleaned up"; exit 1; }
# shellcheck disable=SC1090
source "$env"
status=0

if kill -0 "$PID" 2>/dev/null; then echo "ok   vite pid $PID is alive"; else echo "FAIL vite pid $PID is gone; see $evidence/vite.log"; status=1; fi

# The port must belong to this run's process group, never to some other server.
owner=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
if [[ -n "$owner" ]] && [[ "$(ps -o pgid= -p "$owner" | tr -d ' ')" == "$PID" ]]; then
  echo "ok   port $PORT is owned by this run (pid $owner, group $PID)"
else
  echo "FAIL port $PORT is not listened on by this run (owner: ${owner:-none})"; status=1
fi

for page in mermaid plantuml markdown cnc; do
  if curl -fsS "$BASE_URL/$page.html" 2>/dev/null | grep -q "\./$page\.tsx"; then
    echo "ok   $BASE_URL/$page.html serves the $page entry"
  else
    echo "FAIL $BASE_URL/$page.html does not serve the $page entry"; status=1
  fi
done

head=$(git rev-parse HEAD)
if [[ "$head" == "$REV" ]]; then echo "ok   revision $REV (launch) is HEAD"; else echo "info HEAD moved from $REV to $head since launch; vite serves the working tree as it is now"; fi
dirty=$(git status --porcelain --untracked-files=no -- src | wc -l | tr -d ' ')
echo "info $dirty tracked file(s) under src/ differ from HEAD; the served code includes them"
exit $status
