# Export

The user exports the current block from the Export menu. Exports are always light, whatever theme the frame shows. While the preview is light, SVG goes straight to the save dialog. PNG, and SVG while the preview is dark, are prepared first (a dark preview is drawn light again): a bar then shows its state, and the save dialog opens only when the user clicks Save. A toast confirms the save. File names follow the diagram type: `flowchart.svg`, `cnc.png`, and `cnc-2.svg` for the second block of a Markdown file.

## Sub-features

- `export-svg`: in a light frame, Export > SVG file saves an `image/svg+xml` file in one click.
- `export-svg-dark`: in a dark frame, Export > SVG file prepares a light SVG, shows the bar, and saves nothing yet. Save in the bar saves it, and it holds no dark paper color (`#18181B`).
- `export-png-prepare`: Export > PNG image… prepares and shows the size, and saves nothing yet. In a dark frame the PNG is made from the light render.
- `export-png-save`: Save in the export bar saves an `image/png` file.
- `export-cancel`: Cancel PNG export / Cancel SVG export closes the bar without saving.
- `export-discard`: a theme switch while the bar is up or preparing closes it; a source edit keeps it and shows "The diagram changed after this … was prepared".
- `export-name`: the suggested name is the diagram type, with `-N` for later blocks.

## How to get to it (user POV)

- Choose `Export` in the toolbar, then `SVG file` or `PNG image…`.
- In the export bar, choose `Save` or `Cancel PNG export` / `Cancel SVG export`.
- Switch the frame theme with `page.emulateMedia({ colorScheme: "dark" | "light" })`. `devHost` follows `prefers-color-scheme` and puts `dark` or `light` on `<html>`, as Orca does. Call it before `open(...)` to start dark, or after to switch in place.

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- The preview has rendered, with `.preview-svg svg` visible.

- **SVG (light frame).** Click `getByRole("button", { name: "Export" })`, then `getByRole("menuitem", { name: /SVG file/ })`. `saved()` has one entry `{ suggestedName: "cnc.svg", mimeType: "image/svg+xml", head: "<svg " }`, and `getByText("Saved")` is visible.
- **SVG (dark frame).** `page.emulateMedia({ colorScheme: "dark" })` before `open(kind)`; the paper is `rgb(24, 24, 27)` (`.preview-svg` computed `backgroundColor`). Click `Export`, then `/SVG file/`. `.export-bar` shows `Preparing SVG…`, then `SVG ready` and a `Save` button, and `saved()` has not grown. Click `Save`: `saved()` has one entry `{ mimeType: "image/svg+xml" }` whose text is a light SVG, so it does not contain `#18181B` (case-insensitive; read the data through `window.__diagramPadDev.saved[0].data`, since `head` is only the first bytes).
- **PNG prepare.** Click `Export`, then `getByRole("menuitem", { name: /PNG image/ })`. `.export-bar` shows a `Save` button and the size, and `saved()` has not grown.
- **PNG save.** Click `.export-bar` > `getByRole("button", { name: "Save" })`. The new `saved()` entry has `mimeType: "image/png"`, and its `head` starts with `\x89PNG`.
- **Cancel.** Prepare again, then click `getByRole("button", { name: "Cancel PNG export" })` (`Cancel SVG export` for a prepared SVG). The bar is gone, and `saved()` has not grown.
- **Theme switch.** With the bar up, `page.emulateMedia({ colorScheme: "light" })`: the bar is gone and the paper becomes `rgb(255, 255, 255)`. The zoom level and the editor text are unchanged.
- **Blocks that stay light.** In a dark frame, a Mermaid block starting with `%%{init: {"theme":"forest"}}%%` and a PlantUML `@startdot`, `@startsalt` or `!theme plain` block sit on a white paper, and Export > SVG file saves in one click (no bar), since the visible render is already light.
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/export.mjs"`. It produces `export/01-png-ready.png`, with the save requests in `steps.json`.

## Gotchas

- `saved()` records the request to Orca's `files.saveAs`, not a file on disk. Writing to disk is unverified here.
- The dark-frame SVG check only counts if the dark preview really contains `#18181B`: confirm that on the preview's own SVG (`.preview-svg` innerHTML): PlantUML and C&C draw it as a background or rect, and Mermaid's dark SVG has it once in its style.
- Saving must happen in the Save click handler, not after an async gap. A journey that awaits between preparing and saving still passes here but would fail in Orca, so keep Save a direct click.
- Setting `window.__diagramPadDev.saveResult` to `"cancelled"` or another value changes the next answer, and the toast changes with it. Reset it if you set it.
- A large C&C diagram can take a few seconds to rasterize. Wait up to 10 s for the PNG bar.
