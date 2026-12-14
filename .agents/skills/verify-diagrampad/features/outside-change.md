# Outside changes

Agents and git edit the file while it is open. An outside write with no pending edit updates the editor and preview quietly. When the user has typed within the last 200 ms and the edit has not reached the file yet, the outside write wins, as in Orca's default behavior. The editor then shows the outside text, and an info toast says the file changed outside the editor.

## Sub-features

- `outside-quiet`: an outside write without a pending edit updates the editor and preview, with no toast.
- `outside-conflict`: an outside write during a pending edit wins and shows the conflict toast.
- `outside-locate`: in a Markdown file, the open block is followed by its content when blocks move.

## How to get to it (user POV)

- An agent, git, or another editor writes the file while DiagramPad has it open.

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- `replaceFromOutside` stands in for the outside writer.

- **Quiet.** `open("cnc", { text: "A : component\n" })`, then `replaceFromOutside("Outside : component\n")`. The `C&C code` textbox contains `Outside : component`, `.preview-svg` contains `Outside`, and `getByText("The file changed outside the editor")` has a count of 0.
- **Conflict.** Type `Mine : component` at the end, then immediately call `replaceFromOutside("Theirs : component\n")`. `getByText("The file changed outside the editor")` is visible, the editor shows `Theirs : component`, and `fileText()` equals `"Theirs : component\n"`.
- **Markdown locate.** Open `markdown` with two mermaid fences, select index 1, then `replaceFromOutside` with a new fence inserted before both. The editor still shows the second original block's text.
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/outside-change.mjs"`. It produces `outside-change/01-conflict-toast.png`.

## Gotchas

- The conflict window is the 200 ms debounce. Call `replaceFromOutside` right after typing, with no waits in between, or the edit is already committed and no conflict happens.
- Orca's own dirty-tab banner is not part of the frame. Only the plugin's toast is verifiable here.
