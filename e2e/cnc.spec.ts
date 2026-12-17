import { expect, fileText, openEditor, previewSvg, replaceFromOutside, test } from "./helpers";

// CodeMirror closes brackets and quotes as they are typed, so sources are loaded with openEditor or replaceFromOutside.

// The only test that asserts the product timings (first preview in 3 s, update within 1 s of typing); the others allow 5 s for a busy dev server.
test("cnc: the DSL example renders within 3 s, and an edit re-renders within 1 s", async ({ page }) => {
  await openEditor(page, "cnc");
  await expect(previewSvg(page)).toBeVisible({ timeout: 3000 });
  await expect(page.locator(".preview-svg")).toContainText("Order Service");
  await expect(page.locator(".preview-svg")).toContainText("C6 · Event Bus");
  await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
  await expect(page.locator(".status-bar")).not.toContainText("warning");
  await expect(page.locator(".status-bar")).not.toContainText("error");

  // No brackets or quotes, so typing is safe. An untyped instance shows up in the preview once the new render is in.
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nZed : component");
  // Wall clock from the last keystroke to the new preview: debounce, parse, layout, SVG and React commit together.
  const typed = Date.now();
  await expect(page.locator(".preview-svg")).toContainText("Zed");
  const elapsed = Date.now() - typed;
  expect(elapsed, `preview updated ${elapsed} ms after typing`).toBeLessThanOrEqual(1000);
  await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
});

test("cnc: an unresolved reference shows its code and line, keeps the last render dimmed, and fixing it clears them", async ({ page }) => {
  await openEditor(page, "cnc");
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  const good = await fileText(page);
  // On line 2, inside the editor's first viewport, so its marks are rendered.
  const [first, ...rest] = good.split("\n");
  const line = 2;
  await replaceFromOutside(page, [first, "Admin.api -[Https]-> Nobody.api", ...rest].join("\n"));

  const banner = page.locator(".error-banner");
  await expect(banner).toContainText(`Parse error on line ${line}`);
  await expect(banner).toContainText("E_UNRESOLVED_REF");
  await expect(page.locator(".status-bar")).toContainText("1 error");
  await expect(page.locator(".cm-error-line")).toHaveCount(1);
  await expect(page.getByText("Showing last valid render")).toBeVisible();
  await expect(page.locator(".preview-svg")).toContainText("Order Service");

  await replaceFromOutside(page, good);
  await expect(banner).toBeHidden();
  await expect(page.locator(".cm-error-line, .cm-error-token")).toHaveCount(0);
  await expect(page.getByText("Showing last valid render")).toBeHidden();
});

test("cnc: warnings render with the diagram and show their count", async ({ page }) => {
  const source = [
    'component Web "web"',
    'connector Https "HTTPS" {',
    "  role client initiator [1]",
    "  role server responder [1]",
    "}",
    "W : Web { port out }",
    "C1 : Https",
    "attach W.out -- C1.client",
    "",
  ].join("\n");
  await openEditor(page, "cnc", { text: source });
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await expect(page.locator(".status-bar")).toContainText("1 warning");
  await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
  await expect(page.locator(".error-banner")).toBeHidden();
  await expect(page.locator(".cm-warning-token").first()).toBeVisible();
});

test("cnc: SVG export saves cnc.svg through the host", async ({ page }) => {
  await openEditor(page, "cnc");
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  const saved = await page.evaluate(() => (window.__diagramPadDev?.saved ?? []).map(({ suggestedName, mimeType }) => ({ suggestedName, mimeType })));
  expect(saved).toEqual([{ suggestedName: "cnc.svg", mimeType: "image/svg+xml" }]);
});

test("markdown: a cnc fence is its own block with a C&C preview", async ({ page }) => {
  const text = ["# Doc", "", "```mermaid", "flowchart LR", "  A --> B", "```", "", "```cnc", 'component Web "web"', "Browser : Web", "```", ""].join("\n");
  await openEditor(page, "markdown", { text });
  const picker = page.getByLabel("Diagram block");
  await expect(picker.locator("option")).toHaveCount(2);
  await picker.selectOption({ index: 1 });
  await expect(page.locator(".preview-svg")).toContainText("Browser", { timeout: 5000 });
  await expect(page.locator(".toolbar, [role=toolbar]").first()).toContainText("C&C");
  await expect(page.locator(".cm-content")).toContainText("component Web");
});

const PNG_SOURCE = ['component Web "web"', "Browser : Web", ""].join("\n");

/** One connector with a [1] role on each side; `server` decides whether the server role is attached. */
const wired = (server: "attached" | "missing" | "unresolved"): string =>
  [
    'component Web "web"',
    'component Api "api"',
    'connector Https "HTTPS" {',
    "  role client initiator [1]",
    "  role server responder [1]",
    "}",
    "W : Web { port out }",
    "A : Api { port in }",
    "C1 : Https",
    "attach W.out -- C1.client",
    ...(server === "attached" ? ["attach A.in -- C1.server"] : server === "unresolved" ? ["attach Nobody.in -- C1.server"] : []),
    "",
  ].join("\n");

test("cnc: warnings, then an error, then a fix come back to a clean render", async ({ page }) => {
  await openEditor(page, "cnc", { text: wired("missing") });
  const status = page.locator(".status-bar");
  const banner = page.locator(".error-banner");
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await expect(status).toContainText("1 warning");
  await expect(status).toContainText(/Rendered in \d+ ms/);
  await expect(banner).toBeHidden();

  await replaceFromOutside(page, wired("unresolved"));
  await expect(banner).toContainText("E_UNRESOLVED_REF");
  await expect(status).toContainText("1 error");
  await expect(page.locator(".cm-error-line")).toHaveCount(1);
  await expect(page.getByText("Showing last valid render")).toBeVisible();
  await expect(previewSvg(page)).toBeVisible();

  await replaceFromOutside(page, wired("attached"));
  await expect(banner).toBeHidden();
  await expect(status).toContainText(/Rendered in \d+ ms/);
  await expect(status).not.toContainText("warning");
  await expect(status).not.toContainText("error");
  await expect(page.locator(".cm-error-line, .cm-error-token, .cm-warning-token")).toHaveCount(0);
  await expect(page.getByText("Showing last valid render")).toBeHidden();
  await expect(previewSvg(page)).toBeVisible();
});

test("cnc: Go to line on the banner moves the cursor to the unresolved reference", async ({ page }) => {
  // The bad reference is on line 6; the cursor starts on line 1.
  const text = ['component Web "web"', "W : Web { port out }", "", "// a comment", "", "W.out -[Nobody]-> Nobody.in", ""].join("\n");
  const line = text.split("\n").findIndex((l) => l.includes("Nobody.in")) + 1;
  await openEditor(page, "cnc", { text });
  const banner = page.locator(".error-banner");
  await expect(banner).toContainText("E_UNRESOLVED_REF");
  await expect(banner).toContainText(`Parse error on line ${line}`);
  await expect(page.locator(".status-bar")).toContainText("Ln 1,");

  await page.getByRole("button", { name: "Go to line" }).click();
  await expect(page.locator(".status-bar")).toContainText(`Ln ${line},`);
  await expect(page.locator(".cm-activeLine")).toContainText("Nobody.in");
});

test("cnc: PNG export prepares first, then saves cnc.png on the Save click", async ({ page }) => {
  await openEditor(page, "cnc", { text: PNG_SOURCE });
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PNG image/ }).click();
  const save = page.locator(".export-bar").getByRole("button", { name: "Save" });
  await expect(save).toBeVisible({ timeout: 5000 });
  expect(await page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(0);
  await save.click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  const request = await page.evaluate(() => {
    const [first] = window.__diagramPadDev?.saved ?? [];
    if (!first || typeof first.data === "string") return null;
    return { suggestedName: first.suggestedName, mimeType: first.mimeType, size: first.data.byteLength, head: String.fromCharCode(...new Uint8Array(first.data).slice(1, 4)) };
  });
  expect(request).toMatchObject({ suggestedName: "cnc.png", mimeType: "image/png", head: "PNG" });
  expect(request?.size).toBeGreaterThan(100);
});

test("markdown: a cnc and a mermaid fence each render when the block is switched, in both directions", async ({ page }) => {
  const text = ["# Doc", "", "```mermaid", "flowchart LR", "  Alpha --> Beta", "```", "", "```cnc", 'component Web "web"', "Browser : Web", "```", ""].join("\n");
  await openEditor(page, "markdown", { text });
  const picker = page.getByLabel("Diagram block");
  const preview = page.locator(".preview-svg");
  await expect(picker.locator("option")).toHaveCount(2);

  await expect(preview).toContainText("Alpha", { timeout: 5000 });
  await expect(page.locator(".cm-content")).toContainText("flowchart LR");
  await expect(preview).not.toContainText("Browser");

  await picker.selectOption({ index: 1 });
  await expect(preview).toContainText("Browser", { timeout: 5000 });
  await expect(preview).not.toContainText("Alpha");
  await expect(page.locator(".cm-content")).toContainText("component Web");
  await expect(page.locator(".error-banner")).toBeHidden();

  await picker.selectOption({ index: 0 });
  await expect(preview).toContainText("Alpha", { timeout: 5000 });
  await expect(preview).not.toContainText("Browser");
  await expect(page.locator(".error-banner")).toBeHidden();
});

test("markdown: editing a cnc fence writes only that fence back, and its export is named cnc-2.svg", async ({ page }) => {
  const text = ["```mermaid", "flowchart LR", "  Alpha --> Beta", "```", "", "```cnc", 'component Web "web"', "```", ""].join("\n");
  await openEditor(page, "markdown", { text });
  await page.getByLabel("Diagram block").selectOption({ index: 1 });
  await expect(page.locator(".cm-content")).toContainText("component Web");
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nBrowser : Web");
  await expect.poll(() => fileText(page)).toBe(text.replace('component Web "web"\n', 'component Web "web"\nBrowser : Web\n'));
  await expect(page.locator(".preview-svg")).toContainText("Browser", { timeout: 5000 });

  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.map((s) => s.suggestedName))).toEqual(["cnc-2.svg"]);
});

test("cnc: an outside replace of the file updates the editor and the preview, and later edits build on it", async ({ page }) => {
  await openEditor(page, "cnc", { text: ['component Web "web"', "Browser : Web", ""].join("\n") });
  const preview = page.locator(".preview-svg");
  await expect(preview).toContainText("Browser", { timeout: 5000 });

  await replaceFromOutside(page, ['component Db "db"', "Ledger : Db", ""].join("\n"));
  await expect(preview).toContainText("Ledger", { timeout: 5000 });
  await expect(preview).not.toContainText("Browser");
  await expect(page.locator(".cm-content")).toContainText("Ledger : Db");
  await expect(page.locator(".cm-content")).not.toContainText("Browser");
  await expect(page.locator(".error-banner")).toBeHidden();

  // An outside replace to an empty file is a valid (empty) C&C file, not the empty-state screen.
  await replaceFromOutside(page, "");
  await expect(page.locator(".cm-content")).not.toContainText("Ledger");
  await expect(page.getByRole("status").filter({ hasText: "no diagram code block" })).toHaveCount(0);

  await replaceFromOutside(page, ['component Db "db"', "Archive : Db", ""].join("\n"));
  await expect(preview).toContainText("Archive", { timeout: 5000 });
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Extra : component");
  await expect.poll(() => fileText(page)).toBe(['component Db "db"', "Archive : Db", "Extra : component"].join("\n"));
  await expect(preview).toContainText("Extra", { timeout: 5000 });
});

test("cnc: a CRLF file keeps its line breaks after an edit", async ({ page }) => {
  const text = 'component Web "web"\r\nBrowser : Web\r\n';
  await openEditor(page, "cnc", { text });
  await expect(page.locator(".preview-svg")).toContainText("Browser", { timeout: 5000 });
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Extra : component\n");
  await expect.poll(() => fileText(page)).toBe(`${text}Extra : component\r\n`);
});

test("cnc: toggle comment adds and removes //, not a Mermaid or PlantUML comment", async ({ page }) => {
  const text = 'component Web "web"\nBrowser : Web\n';
  await openEditor(page, "cnc", { text });
  await expect(page.locator(".preview-svg")).toContainText("Browser", { timeout: 5000 });
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ControlOrMeta+/");
  await expect.poll(() => fileText(page)).toBe('// component Web "web"\nBrowser : Web\n');
  await page.keyboard.press("ControlOrMeta+/");
  await expect.poll(() => fileText(page)).toBe(text);

  // A selection over both lines comments both.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+/");
  await expect.poll(() => fileText(page)).toBe('// component Web "web"\n// Browser : Web\n');
});
