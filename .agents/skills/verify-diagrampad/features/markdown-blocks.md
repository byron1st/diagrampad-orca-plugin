# Markdown blocks

A Markdown file can hold several diagram fences: `mermaid`, `plantuml` or `puml`, and `cnc`. The block picker lists them with their syntax and line. Choosing one loads it into the matching editor and preview. Editing it rewrites only that fence. Every other byte of the file stays as it was.

## Sub-features

- `md-picker`: the picker lists each diagram fence as `i / n · syntax · Lline`.
- `md-switch`: choosing a block switches the editor language, the preview and the type chip.
- `md-edit`: editing a block rewrites only its fence.
- `md-empty`: a file without diagram fences shows the empty-state message, which lists every supported fence.

## How to get to it (user POV)

- Open a `.md` file and use the `Diagram block` picker at the left of the toolbar.

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- The journey opens `markdown` with its own `text`. The sample has no `cnc` fence.

- **List.** `open("markdown", { text: MD })`, where `MD` has one `mermaid` and one `cnc` fence. `getByLabel("Diagram block").locator("option")` has 2 entries.
- **Switch.** `getByLabel("Diagram block").selectOption({ index: 1 })`. `getByRole("textbox", { name: "C&C code" })` is visible, and `.preview-svg` contains the C&C names.
- **Edit.** Type `\nZed : component` at the end of the C&C editor. `expect.poll(fileText)` contains `Zed : component\n```` `, and the text before the cnc fence equals the original.
- **Back.** `selectOption({ index: 0 })`. `getByRole("textbox", { name: "Mermaid code" })` is visible.
- **Empty.** `open("markdown", { text: "# No diagrams\n" })`. A `status` region reads `This file has no diagram code block. Add a block fenced with ```mermaid, ```plantuml, ```puml or ```cnc in the Source view.`
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/markdown-blocks.mjs"`.

## Gotchas

- `e2e/blocks.spec.ts` asserts the sample's picker count of 3. Do not add fences to the dev sample to make a journey easier. Pass `text` instead.
- Fence matching uses the first word of the info string, case-insensitive. `cncx` is not a C&C fence.
- Adding or removing blocks is done in Orca's Source view by design. The plugin has no UI for it.
