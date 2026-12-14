# DiagramPad verification map

This directory is the maintained source for verifying what a user does in the DiagramPad editor frame. Read this index before driving, then use the matching feature file as the recipe. Commands assume the repository root and `S=.agents/skills/verify-diagrampad/scripts`.

## Baseline preconditions

- `E=$("$S/launch.sh" "$EVIDENCE_DIR")` has started a private dev server for this run, and `"$S/doctor.sh" "$E"` prints no `FAIL`.
- Each page load starts with the dev host's sample file for that editor unless the journey passes `text`:
  - `mermaid.html` holds a flowchart with nodes `Start`, `Check`, `Done` and `Retry`.
  - `plantuml.html` holds one `@startuml` block with Alice and Bob.
  - `markdown.html` holds three fences: mermaid `flowchart LR`, mermaid `sequenceDiagram`, and `plantuml`.
  - `cnc.html` holds the docs/DSL.md chapter 2 example, with `Order Service` and `C6 · Event Bus`.
- No Orca, no network, no disk writes. The file lives in the page's memory and is gone on reload.
- Never drive an instance that was not started by this verification run.
- Evidence goes to `$E`, never to the working tree.

## Driving conventions

- Every journey runs through `node "$S/run.mjs" "$E" <journey.mjs>`, with `ctx` as described in SKILL.md "Drive".
- Prefer roles and accessible names, then the stable class names listed in SKILL.md.
- Text with `{`, `[`, `(` or `"` goes in through `open(kind, { text })` or `replaceFromOutside`, because CodeMirror auto-closes brackets and quotes while typing.
- Wait on visible results (`toContainText`, `toBeVisible`, `expect.poll(fileText)`), never on fixed sleeps. Renders run 200 ms after the last keystroke, and the first PlantUML or C&C render also loads its engine.
- The only hook a proof may use is `replaceFromOutside`, which stands for an agent or git writing the file.

## Proof and skip reporting

- Each proof has a `steps.json` plus a screenshot of the state that proves it. Edits also need `fileText()`, and exports need `saved()`.
- Every journey must pass the runner's zero-external-requests check. A request outside localhost is a product defect, not a flaky test.
- Record which editor (`kind`) and which entry point a proof used.
- Orca-only behavior is unverified here and must be reported as such. That covers real save dialogs, Orca's dirty and conflict banners, `orcaHost` error codes and the injected dark theme. The manual check is `orca plugin shot`.
- Do not report an entry point as verified through a different one. Clicking the menu and typing a shortcut are different proofs.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph that describes the user-visible behavior. It then has exactly four H2 sections, in this order:

1. `Sub-features`: short IDs, with one line per behavior.
2. `How to get to it (user POV)`: every entry point a user has.
3. `Driving it with run.mjs`: starts with `Preconditions:`, then labeled bullets, each pairing a user action with the exact call and its observable result.
4. `Gotchas`: traps that can waste or invalidate a run.

## Features

- [C&C editor](./cnc-editor.md): `.cnc` files and `cnc` fences render C&C diagrams with ELK.
- [Diagnostics](./diagnostics.md): errors and warnings in the banner, the editor and the status bar, for every syntax.
- [Export](./export.md): SVG and PNG through the save dialog.
- [Markdown blocks](./markdown-blocks.md): picking and editing one diagram fence among several.
- [Outside changes](./outside-change.md): agent or git writes, and the conflict toast.
