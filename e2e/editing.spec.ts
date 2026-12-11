import { expect, fileText, openEditor, previewSvg, setCode, test } from "./helpers";

test("mermaid: typing updates the preview and writes the file", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await setCode(page, "flowchart TD\nStartNode --> EndNode\n");
  await expect(page.locator(".preview-svg")).toContainText("StartNode", { timeout: 2000 });
  await expect.poll(() => fileText(page)).toContain("StartNode --> EndNode");
});

test("mermaid: a syntax error shows the banner and keeps the last good render", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await setCode(page, "flowchart TD\nA -->\n");
  await expect(page.locator(".error-banner")).toBeVisible();
  await expect(previewSvg(page)).toBeVisible();
});

test("plantuml: the engine loads lazily and renders", async ({ page }) => {
  await openEditor(page, "plantuml");
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await expect(page.locator(".preview-svg")).toContainText("Alice");
});

test("read-only file: editing is disabled and nothing is written", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n", readOnly: true });
  await expect(page.getByText("Read-only")).toBeVisible();
  await page.locator(".cm-content").click();
  await page.keyboard.type("X");
  expect(await page.evaluate(() => window.__diagramPadDev?.changeCount())).toBe(0);
});

test("empty markdown file shows the empty state", async ({ page }) => {
  await openEditor(page, "markdown", { text: "# Notes\n\nNo diagrams here.\n" });
  await expect(page.locator(".empty-state")).toBeVisible();
});
