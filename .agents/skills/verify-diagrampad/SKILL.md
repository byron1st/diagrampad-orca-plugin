---
name: verify-diagrampad
description: Drive the DiagramPad editor UI (Mermaid, PlantUML, C&C and Markdown editors) in real Chromium against a private Vite dev server with the in-memory devHost, and capture screenshots, ARIA snapshots, file text and save requests as proof. Use it to reproduce a bug or prove a feature in the editor frame without Orca.
---

# Verify DiagramPad

DiagramPad is an Orca custom-editor plugin. In Orca each editor runs in a sandboxed frame. For verification, the same React app runs on the Vite dev server with `devHost` (`src/host/devHost.ts`) in place of Orca. `devHost` keeps the file in memory and records every save dialog request. It also exposes `window.__diagramPadDev` for writes from outside the editor. Each verification run starts its own server on a free port, drives it with Playwright, and stops it again.

What this does not cover: the Orca host itself, meaning `src/host/orcaHost.ts`, real file I/O, Orca's dirty and conflict banners, and the theme Orca injects. It also does not cover the built `editor/` bundle, which needs `window.orca`. Those are checked by hand with `orca plugin shot` in light and dark mode (see AGENTS.md). Do not report a frame behavior as verified in Orca.

Read [features/README.md](features/README.md) before driving, then use the feature file that matches what you are proving.

## Launch

```bash
S=.agents/skills/verify-diagrampad/scripts    # from the repository root
E=$("$S/launch.sh" "$EVIDENCE_DIR")           # omit the argument for .git/verify/diagrampad/<UTC timestamp>/
```

- `launch.sh` runs `pnpm install --frozen-lockfile` when `node_modules` is missing.
- It starts `node node_modules/vite/bin/vite.js --port <free port> --strictPort --host 127.0.0.1` as a detached process group, logging to `$E/vite.log`.
- It writes `$E/run.env` with `PORT`, `PID`, `BASE_URL`, `REV` and `STARTED`.
- It returns only when `/cnc.html` is served and its `./cnc.tsx` entry transforms. That is the ready condition: the server answering alone does not count.
- It prints the evidence directory. Keep that value as `$E`: every other script takes it.
- No seed data or migrations exist. Each page load starts from the `devHost` sample for that editor, or from the text the journey passes in.

Isolation: each run gets its own port and process group, so runs can be side by side with each other and with `pnpm dev` on 5173. Never point a journey at a server this run did not start, including the default 5173 that `pnpm dev` and `pnpm test-e2e` use (`reuseExistingServer`).

## Doctor

```bash
"$S/doctor.sh" "$E"
```

This is read-only, and it exits non-zero on any `FAIL`. Run it before driving, and again whenever something looks off. It checks:

- the PID from `run.env` is alive, and the port's listener belongs to that process group;
- each of `/mermaid.html`, `/plantuml.html`, `/markdown.html` and `/cnc.html` serves its entry;
- `HEAD` against the launch revision;
- how many tracked files under `src/` differ from `HEAD`.

Vite serves the working tree as it is, so uncommitted edits are part of what you verify.

## Drive

```bash
node "$S/run.mjs" "$E" "$S/journeys/cnc-edit.mjs" [more journeys...]
```

`run.mjs` opens headless Chromium at 1400×900 and deviceScaleFactor 1. Each journey gets a fresh browser context. A journey fails on any request outside 127.0.0.1 or localhost, because the plugin must make zero network requests. It also fails on an uncaught page error or a failed `expect`. On failure the runner saves `failure.png`. The exit code is 0 only when every journey passes.

A journey is an ES module, `export default async function (ctx)`. It can live anywhere. Write ad-hoc journeys in the evidence directory or a scratch directory, not in the repository. `ctx` provides these members.

**Page and assertions:**
- `page`: the Playwright `Page`.
- `expect`: Playwright's `expect`, with web-first assertions and `expect.poll`.

**Host:**
- `open(kind, { text?, readOnly?, settings? })`: loads `/<kind>.html`, where kind is `mermaid`, `plantuml`, `markdown` or `cnc`. `text` replaces the sample file. `readOnly` simulates Orca refusing edits. `settings` seeds `settings.get`.
- `replaceFromOutside(text)`: an agent or git rewriting the file. This is Orca's `onReplace` path, and it reports a conflict when an edit is pending.
- `fileText()`: the file as the host holds it. Edits reach it after the 200 ms debounce, so wait with `expect.poll(fileText)`.
- `saved()`: every save dialog request, as `{ suggestedName, mimeType, size, head }`. `head` is the first bytes; a PNG's starts with `\x89PNG`.

**Evidence:**
- `shot(label)`: a screenshot at `<journey dir>/<label>.png`.
- `aria(label, locator?)`: an ARIA snapshot at `<journey dir>/<label>.aria.yml`.
- `step(label, fn)`: runs one user action and records its duration and return value in `steps.json`.
- `base` and `dir`: the server URL and this journey's evidence directory.

Stable handles in this app. Prefer roles and names, and use the class names only where no role is unique.

| Element | How to reach it |
|---|---|
| Source editor | `getByRole("textbox", { name: "<label> code" })`. The label is `Mermaid`, `PlantUML` or `C&C` |
| Preview SVG | `.preview-svg svg`; the text inside it is `.preview-svg` |
| Status bar | `.status-bar`. It reads `Rendered in N ms`, `N errors`, `N warnings` and `Ln X, Col Y` |
| Error banner | `.error-banner`. `getByRole("alert")` also matches the toast region, so don't use it |
| Go to line | `getByRole("button", { name: "Go to line" })` |
| Stale render notice | `getByText("Showing last valid render")` |
| Block picker | `getByLabel("Diagram block")`, a native select; use `selectOption({ index })` |
| Export menu | `getByRole("button", { name: "Export" })`, then `getByRole("menuitem", { name: /SVG file/ })` or `/PNG image/` |
| Export save bar (PNG, and SVG in a dark frame) | `.export-bar` with `getByRole("button", { name: "Save" })` |
| Layout | buttons `Side by side`, `Stacked` and `Single pane` |
| Zoom | buttons `Zoom in`, `Zoom out` and `Fit`, with level `getByTestId("zoom-level")` |
| Toolbar | `getByRole("toolbar", { name: "Diagram" })` |

CodeMirror closes `{`, `[`, `(` and `"` as they are typed. Load text with brackets or quotes through `open(kind, { text })` or `replaceFromOutside`. Type with `page.keyboard.type` only text that has none of them.

Shipped journeys, one per feature in the map. They are also examples to copy:

| Journey | Proves |
|---|---|
| `journeys/cnc-edit.mjs` | C&C editor: example preview, typing, an outside write that breaks it, Go to line, fix |
| `journeys/diagnostics.mjs` | Warnings, several errors with "+N more", editor marks, Mermaid's single error |
| `journeys/export.mjs` | SVG and PNG export through the save dialog, PNG only from the Save click |
| `journeys/markdown-blocks.mjs` | Block picker in `.md`, editing one fence leaves the others byte-identical |
| `journeys/outside-change.mjs` | Outside writes, and a pending edit losing with the conflict toast |

## Evidence

The evidence directory is the one the caller named, or `.git/verify/diagrampad/<UTC timestamp>/` inside the git directory. It is never in the working tree. It holds:

- `vite.log`;
- `run.env`, renamed `run.env.stopped` after cleanup;
- one folder per journey with `steps.json`, `console.txt`, the screenshots, the ARIA snapshots, and `failure.png` when the journey failed.

Proof standards:
- Drive the real user path: clicks, typing, the menu, the picker. The only devHost hook a proof may use is `replaceFromOutside`, which stands for a real outside writer; never call React state or internal modules.
- Capture the action and the resulting state with `step` plus `shot`, not only the final screen.
- Check side effects next to what is visible. For an edit, check `fileText()`; for an export, check `saved()` and the "Saved" toast.
- A save is a recorded `saveAs` request, not a file on disk. Saying a file was written is an Orca claim this harness cannot make.
- Timing in `steps.json` comes from a dev server, so it is not a product measurement. Compare it with the Fast Preview targets in AGENTS.md only as a sanity check.

## Cleanup

```bash
"$S/cleanup.sh" "$E"
```

This stops the process group that `run.env` names, waiting up to about 5 s before sending `SIGKILL`. It never kills by process name. It confirms the port is free and renames `run.env` to `run.env.stopped`, and it keeps every evidence file. Run it after every attempt, failed ones included. `launch.sh` refuses to reuse an evidence directory whose run was not cleaned up.

## Helpers

All helpers are in `scripts/`, are executable, and run from the repository root.

| Script | Invocation |
|---|---|
| `launch.sh` | `E=$(.agents/skills/verify-diagrampad/scripts/launch.sh [EVIDENCE_DIR])` |
| `doctor.sh` | `.agents/skills/verify-diagrampad/scripts/doctor.sh "$E"` |
| `run.mjs` | `node .agents/skills/verify-diagrampad/scripts/run.mjs "$E" JOURNEY.mjs [...]` |
| `cleanup.sh` | `.agents/skills/verify-diagrampad/scripts/cleanup.sh "$E"` |
| `journeys/*.mjs` | arguments to `run.mjs` |

Requirements: Node, pnpm, `curl` and `lsof`, plus a Chromium that the repository's `@playwright/test` can launch. In a fresh macOS checkout, run `pnpm exec playwright install chromium` once.
