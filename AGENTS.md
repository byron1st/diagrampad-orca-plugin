# DiagramPad for Orca

Orca custom-editor plugin that brings DiagramPad's Mermaid/PlantUML/C&C editing (CodeMirror editor, live preview, render errors, SVG/PNG export) to `.mmd`, `.puml`, `.cnc`, and diagram fences in `.md` files.
Stack: TypeScript (strict), React 19, Vite 8 multi-entry build, CodeMirror 6, `mermaid` 13.0.0 (with `@mermaid-js/plugin-hand-drawn` and `plugin-math` 13.0.0), `@plantuml/core` 1.2026.10, `elkjs` 0.12.2, pnpm 12.30.1, Node 26.

## Key Requirements

- Minimal Dependencies: Prefer the standard library over external ones.
- Fast Preview: Mermaid (≤50 nodes) refreshes within 1s of typing; PlantUML first render within 3s including engine load; C&C first render within 3s including ELK load, edits re-render within 1s.
- Fast Block Ops: Block extraction and replacement on a 1 MB `.md` take ≤50 ms.
- Zero Network: The plugin makes no network requests; every asset is bundled and served from the plugin origin.
- Install Size: Stay inside Orca limits (2000 files, 50 MiB total, 16 MiB per script); `postbuild` enforces this.
- Least Privilege: Request only the `settings:own` capability.

## Core Commands

- `pnpm format`: Auto-fix lint and formatting with ESLint.
- `pnpm lint`: Run ESLint without fixing.
- `pnpm typecheck`: Run `tsc --noEmit`.
- `pnpm check`: `format` + `lint` + `typecheck`. Run after every TS/React change.
- `pnpm test`: Run Vitest unit and component tests.
- `pnpm test-e2e`: Run Playwright (Chromium) against the Vite dev server with `devHost`.
- `pnpm coverage`: Vitest with coverage.
- `pnpm build`: Typecheck, build `editor/`, regenerate `THIRD_PARTY_NOTICES.md`, then check plugin size.
- `pnpm dev`: Start the Vite dev server (in-memory `devHost`, no Orca needed).
- `pnpm plugin-validate`: Validate `orca-plugin.json` with the Orca CLI.
- `pnpm plugin-load`: Load this repo into Orca as a dev plugin.
- `pnpm plugin-logs`: Tail plugin logs (`console.error` output from the frame).

## Architecture Overview

- `orca-plugin.json`: Manifest: four custom editors (`mermaid`, `plantuml`, `cnc`, `markdown`), settings, `settings:own`.
- `editor/`: Committed build output (`mermaid.html`, `plantuml.html`, `markdown.html`, `cnc.html`, `assets/`).
- `src/entries/`: One entry per editor; each starts `EditorApp` with a fixed `FileKind`.
- `src/host/`: The only layer that touches Orca. `types.ts` (`EditorHost`), `orcaHost.ts` (session, flush, settings, saveAs, typography, theme), `devHost.ts` (in-memory host for dev/E2E).
- `src/doc/`: File text ↔ `DiagramBlock[]`: md fences, `.puml` `@start…/@end…` blocks, `blockView` reassembly, `locate` after external changes.
- `src/lib/`: Syntax adapters (`DiagramSyntax` + `SYNTAXES`), renderers, highlighting, SVG sanitizing, export, settings. Knows nothing about `host`.
- `src/components/`: React UI: toolbar, block picker, editor, preview (zoom/pan), export menu, export save bar, toasts.
- `src/styles/`: `theme.css` maps `--orca-*`; `workbench.css` holds only values Orca does not provide; `search.css` styles the CodeMirror search panel.
- `scripts/check-plugin-size.mjs`: Orca install-limit check, run as `postbuild`.
- Dependency direction: `components → lib, doc, host/types`; `doc → lib/syntax`. A new syntax = one `DiagramSyntax` adapter in `lib/` + `SYNTAXES` entry (+ optional manifest editor and entry).

## Code Conventions

- No `any`, tests included. Take unknown values as `unknown` and narrow them.
- Call `window.orca` only in `src/host/orcaHost.ts`. Components and `lib` see only the `EditorHost` interface; components get render/highlight/type info only through `DiagramSyntax`, never by importing a specific syntax module.
- Never swallow errors: render failures go to the editor error banner; export, settings, and session failures go to a toast; always `console.error` the cause. Log Orca error codes as-is and treat unknown codes as `action_failed`.
- Chrome colors, radius, and UI fonts use `--orca-*` variables only. Use Workbench tokens (`--dp-*`) only for values Orca does not provide. Never hardcode colors. Diagrams follow the frame theme (`dark` class on `<html>`) with the palette of their scheme and the paper that goes with it; blocks that cannot take a theme (Mermaid `theme`/`themeVariables`, PlantUML raw or `!theme`) stay light on white. Exports are always light.
- Vendored files: when you edit a file copied from `mermaid-studio-orca`, update its "intended differences" row in `docs/VENDORED.md` in the same commit.
- Source changes ship with a fresh `pnpm build`: commit `editor/` and `THIRD_PARTY_NOTICES.md` in the same commit.
- Naming: components `PascalCase.tsx`, everything else `camelCase.ts`.

## Testing

- Unit/component: Vitest + Testing Library, `*.test.ts(x)` next to the source. Mock Orca with `mockEditorHost` from `orca/testing`; use Vitest `vi` for everything else.
- Focus areas: `doc/` (fence and `.puml` extraction, replacement, locate), `host/orcaHost.ts` (readOnly, onReplace, flush, conflict toast), `lib/`, components.
- E2E: Playwright specs in `e2e/`, run against the dev server with `devHost`. Every E2E must make zero requests outside localhost. PNG/SVG export is asserted through `devHost`'s recorded `saveAs` calls.
- Real Orca rendering is checked manually with `orca plugin shot` (light and dark).
- Before commit: `pnpm check && pnpm test` (add `pnpm test-e2e` for UI workflow changes).

## Boundaries

- NEVER switch `execution` to `trusted-worker`; keep `sandboxed-ui` and solve it inside the frame.
- NEVER add capabilities beyond `settings:own`; change `docs/SPEC.md` first if one is truly needed.
- NEVER use `navigator.clipboard`, `document.execCommand('copy')`, `<a download>`, or `window.open`; export through `host.saveAs` (Orca `files.saveAs`) called from a click handler.
- NEVER call `host.saveAs` after an async gap; for PNG, and for SVG while the preview is dark (the export is drawn light again), prepare first, then save from the "Save" button's click handler.
- NEVER `fetch` remote URLs or load fonts/assets at runtime; bundle them (WOFF/WOFF2 only, no TTF/OTF).
- NEVER use `localStorage`, `sessionStorage`, or IndexedDB; persist preferences through `settings.set`.
- NEVER pass `merge` to `document.session` or build a custom conflict UI; follow Orca's default conflict behavior and show the conflict toast.
- NEVER modify PlantUML source written to the file; inject `themeStyle(fontName, palette)` only into the render input.
- NEVER set Mermaid `themeCSS`, a global `layout`, or CSS that targets Mermaid SVG; configure through `diagramPadConfig` in `diagramTheme.ts`.
- NEVER render an SVG without `sanitizeSvg`.
- NEVER add plugin-specific shortcuts, `newFiles`, canvas editing, manual layout, or block add/delete; edit blocks in Orca's Source view instead.
- NEVER add path-based features (recent block memory, filename-based export names); the frame does not know the file path.
- NEVER add non-macOS-specific code paths; target latest macOS + latest Orca desktop.
- NEVER gitignore or leave `editor/` stale; rebuild and commit it with the source change.

## References

- [docs/SPEC.md](docs/SPEC.md): Requirements, architecture, and decision log (Korean).
- [docs/VENDORED.md](docs/VENDORED.md): Origin, base commit, and intended differences for every copied file; follow its sync rules.
