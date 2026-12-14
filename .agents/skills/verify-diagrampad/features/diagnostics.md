# Diagnostics

When a diagram does not render cleanly, the editor shows why.
- **Errors:** the banner shows the first error with its line, the DSL code when there is one, and "+N more" for the rest. The editor marks every error line, the preview keeps the last valid render dimmed, and the status bar counts the errors.
- **Warnings (C&C only):** the diagram renders, the warning tokens are underlined, and the status bar counts the warnings.

## Sub-features

- `diag-banner`: the first error's line, message and code, and "+N more".
- `diag-marks`: error lines and error or warning tokens are marked in the editor.
- `diag-status`: the status bar reads `N errors` or `N warnings`, including after a successful render.
- `diag-goto`: Go to line moves the cursor to the first error.
- `diag-stale`: the last valid render stays, dimmed, with "Showing last valid render".
- `diag-recover`: fixing the source clears the banner, the marks and the notice.

## How to get to it (user POV)

- Type or paste invalid source in any editor: Mermaid, PlantUML, C&C, or a Markdown block.
- An agent or git writes invalid source to the open file.
- Choose `Go to line` in the banner.

## Driving it with run.mjs

Preconditions:

- Baseline preconditions hold.
- The journey loads the sources below with `open(kind, { text })` or `replaceFromOutside`.

- **Warning.** `open("cnc", { text: "connector K { role a initiator [1..1]  role b responder }\nA : component { port p }\nC : K\nattach A.p -- C.b\n" })`. `.status-bar` contains `1 warning` and `Rendered in`, `.error-banner` is hidden, and `.cm-warning-token` exists.
- **Several errors.** `replaceFromOutside("A : component { port p }\nattach A.p -- Nope.r\nattach A.p -- Nada.r\n")`. `.error-banner` contains `Parse error on line 2`, `E_UNRESOLVED_REF` and `+1 more`. `.status-bar` contains `2 errors`, and `.cm-error-line` has a count of 2.
- **Go to line.** Click `getByRole("button", { name: "Go to line" })`. `.status-bar` contains `Ln 2,`.
- **Mermaid.** `open("mermaid", { text: "flowchart TD\n  A --> B\n" })`, then `replaceFromOutside("flowchart TD\n  A -->\n")`. `.status-bar` contains `1 error`, and `getByText("Showing last valid render")` is visible.
- **Recover.** `replaceFromOutside(<valid text>)`. `.error-banner` is hidden and `.cm-error-line, .cm-error-token` has a count of 0.
- **Proof.** `node "$S/run.mjs" "$E" "$S/journeys/diagnostics.mjs"`.

## Gotchas

- `getByRole("alert")` matches both `.error-banner` and the toast region. Use `.error-banner`.
- One unresolved reference to an undeclared name can produce two errors: one for the owner and one for the port. Count the errors your input really produces before asserting "+N more".
- Editor marks are drawn only for lines inside CodeMirror's viewport. Put the error near the top of the file.
- The banner title reads "Parse error" for semantic C&C errors too. That is current behavior, not a regression.
- Mermaid and PlantUML report at most one error. Only C&C reports several, or reports warnings.
