# C&C editor

A `.cnc` file opens in the DiagramPad C&C editor. The whole file is one C&C block. The preview draws it in the current notation, laid out by ELK: component boxes, connector pills, square ports and round roles, and blue dotted binds. Edits re-render within about a second. The first render loads elkjs.

## Sub-features

- `cnc-open`: opening a `.cnc` file renders its diagram and reports the render time.
- `cnc-edit`: typing re-renders the preview and writes the file after the debounce.
- `cnc-highlight`: keywords, strings, numbers, comments and connector operators are colored.
- `cnc-tooltip`: hovering a box, port or role shows its name, desc, caption and props.
- `cnc-comment`: toggle comment adds and removes `//`.
- `cnc-empty`: an empty file opens the editor with an empty preview: no diagram, no error, no empty-state message.

## How to get to it (user POV)

- Open a file with the `.cnc` extension.
- In a Markdown file, choose a `cnc` fence in the block picker. That path is covered in [markdown-blocks](./markdown-blocks.md).

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- The journey opens `cnc` with the sample, or with its own `text`.

- **Open.** `await open("cnc")`. The `.preview-svg` contains `Order Service` and `C6 · Event Bus`, and `.status-bar` reads `Rendered in N ms`.
- **Edit.** Click `getByRole("textbox", { name: "C&C code" })`, press `ControlOrMeta+End`, then `page.keyboard.type("\nZed : component")`. `.preview-svg` contains `Zed`, and `expect.poll(fileText)` contains `Zed : component`.
- **Highlight.** Token classes are generated, so compare colors. Create a probe span with `color: var(--dp-hl-keyword)` in `page.evaluate`. The `.cm-content span` elements with that computed color include `component` and `connector`. Strings use `--dp-hl-string`, and comments use `--dp-hl-comment` in italic.
- **Tooltip.** `page.locator('.preview-svg g[data-id="OrderSvc"] > title').first()` holds `Order Service`, then `replicas = 3` and `runtime = "Go"`, one per line.
- **Comment.** Put the cursor on a line and press `ControlOrMeta+/`. The line starts with `// `, and pressing it again removes that.
- **Empty.** `await open("cnc", { text: "" })`. The `C&C code` textbox is visible and empty. After the render delay, `.preview-svg svg` has a count of 0, `.error-banner` is hidden, and no `status` says "no diagram code block". Typing a component then renders it.
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/cnc-edit.mjs"`. It produces `cnc-edit/01-example.png` through `04-fixed.png` and `steps.json`.

## Gotchas

- The sample diagram is about 3400 px wide. Fit stops at the 25 % minimum zoom, so the right edge is cut off in a 1400 px window. Assert on SVG text, not on what a screenshot shows.
- CodeMirror auto-closes `{`, `[`, `(` and `"`. Typed text with them leaves an extra closing character and a parse error.
- The first C&C render in a page loads the 1.4 MB elkjs chunk from the dev server. Allow 5 s for the first preview.
- Diagnostics are English and carry DSL codes (`E_*`, `W_*`). Assert on the code, not on the message text.
