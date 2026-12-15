#!/usr/bin/env bash
# Starts a private Vite dev server (in-memory devHost, no Orca) on a free port for one verification run.
# Usage: launch.sh [EVIDENCE_DIR]
# Prints the evidence directory on stdout; run.env inside it records PORT, PID, BASE_URL and REV for doctor/run/cleanup.
set -euo pipefail

repo=$(git rev-parse --show-toplevel)
evidence=${1:-"$(git rev-parse --absolute-git-dir)/verify/diagrampad/$(date -u +%Y%m%dT%H%M%SZ)"}
mkdir -p "$evidence"
evidence=$(cd "$evidence" && pwd)
if [[ -f "$evidence/run.env" ]]; then
  echo "launch: $evidence/run.env exists; clean up that run first or pick a new evidence directory" >&2
  exit 1
fi

if [[ ! -d "$repo/node_modules" ]]; then
  (cd "$repo" && pnpm install --frozen-lockfile) >&2
fi

# A free port chosen by the OS, so this run never shares the default 5173 with another server.
port=$(node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')

cd "$repo"
# A detached spawn gives the server its own process group (macOS has no setsid), so cleanup can stop vite
# and its children by this PID only.
pid=$(LOG="$evidence/vite.log" PORT="$port" node -e '
  const { spawn } = require("node:child_process");
  const out = require("node:fs").openSync(process.env.LOG, "a");
  // Vite runs directly under node: "pnpm exec" would put it in a process group of its own.
  const args = ["node_modules/vite/bin/vite.js", "--port", process.env.PORT, "--strictPort", "--host", "127.0.0.1"];
  const child = spawn(process.execPath, args, { detached: true, stdio: ["ignore", out, out] });
  console.log(child.pid);
  child.unref();
')

base="http://127.0.0.1:$port"
cat >"$evidence/run.env" <<EOF
PORT=$port
PID=$pid
BASE_URL=$base
REV=$(git rev-parse HEAD)
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

# Ready means the editor entry is served and transformed, not only that the port answers.
for _ in $(seq 1 120); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "launch: vite exited; see $evidence/vite.log" >&2
    exit 1
  fi
  if curl -fsS "$base/cnc.html" 2>/dev/null | grep -q './cnc.tsx' \
    && curl -fsS -o /dev/null "$base/cnc.tsx" 2>/dev/null; then
    echo "$evidence"
    exit 0
  fi
  sleep 0.5
done
echo "launch: not ready after 60 s; see $evidence/vite.log" >&2
exit 1
