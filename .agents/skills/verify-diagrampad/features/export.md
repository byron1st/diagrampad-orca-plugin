# Export

The user exports the current block from the Export menu. SVG goes straight to the save dialog. PNG is prepared first. A bar then shows its size, and the save dialog opens only when the user clicks Save. A toast confirms the save. File names follow the diagram type: `flowchart.svg`, `cnc.png`, and `cnc-2.svg` for the second block of a Markdown file.

## Sub-features

- `export-svg`: Export > SVG file saves an `image/svg+xml` file.
- `export-png-prepare`: Export > PNG image… prepares and shows the size, and saves nothing yet.
- `export-png-save`: Save in the PNG bar saves an `image/png` file.
- `export-png-cancel`: Cancel PNG export closes the bar without saving.
- `export-name`: the suggested name is the diagram type, with `-N` for later blocks.

## How to get to it (user POV)

- Choose `Export` in the toolbar, then `SVG file` or `PNG image…`.
- In the PNG bar, choose `Save` or `Cancel PNG export`.

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- The preview has rendered, with `.preview-svg svg` visible.

- **SVG.** Click `getByRole("button", { name: "Export" })`, then `getByRole("menuitem", { name: /SVG file/ })`. `saved()` has one entry `{ suggestedName: "cnc.svg", mimeType: "image/svg+xml", head: "<svg " }`, and `getByText("Saved")` is visible.
- **PNG prepare.** Click `Export`, then `getByRole("menuitem", { name: /PNG image/ })`. `.png-bar` shows a `Save` button and the size, and `saved()` has not grown.
- **PNG save.** Click `.png-bar` > `getByRole("button", { name: "Save" })`. The new `saved()` entry has `mimeType: "image/png"`, and its `head` starts with `\x89PNG`.
- **Cancel.** Prepare again, then click `getByRole("button", { name: "Cancel PNG export" })`. The bar is gone, and `saved()` has not grown.
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/export.mjs"`. It produces `export/01-png-ready.png`, with the save requests in `steps.json`.

## Gotchas

- `saved()` records the request to Orca's `files.saveAs`, not a file on disk. Writing to disk is unverified here.
- Saving must happen in the Save click handler, not after an async gap. A journey that awaits between preparing and saving still passes here but would fail in Orca, so keep Save a direct click.
- Setting `window.__diagramPadDev.saveResult` to `"cancelled"` or another value changes the next answer, and the toast changes with it. Reset it if you set it.
- A large C&C diagram can take a few seconds to rasterize. Wait up to 10 s for the PNG bar.
