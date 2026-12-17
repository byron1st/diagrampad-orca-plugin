import { expect, fileText, openEditor, previewSvg, replaceFromOutside, setCode, test } from "./helpers";

const PUML = "' header comment\r\n@startuml\r\nAlice -> Bob: Hello\r\n@enduml\r\n\r\n' between\r\n@startmindmap\r\n* root\r\n** leaf\r\n@endmindmap\r\n";

test("plantuml: a multi-block .puml file edits only the chosen block and keeps CRLF", async ({ page }) => {
  await openEditor(page, "plantuml", { text: PUML });
  const picker = page.getByLabel("Diagram block");
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });
  await picker.selectOption({ index: 1 });
  await expect(page.locator(".cm-content")).toContainText("** leaf");
  await setCode(page, "@startmindmap\n* root\n** changed\n@endmindmap");
  await expect.poll(() => fileText(page)).toBe(PUML.replace("** leaf", "** changed"));
});

test("mermaid: a CRLF .mmd file keeps its line breaks after an edit", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\r\n  A --> B\r\n" });
  await expect(previewSvg(page)).toBeVisible();
  await setCode(page, "flowchart LR\nA --> C\n");
  await expect.poll(() => fileText(page)).toBe("flowchart LR\r\nA --> C\r\n");
});

test("layout: the stored layout opens, and a new choice is stored", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n", settings: { layout: "rows" } });
  await expect(page.locator("main.workspace-rows")).toBeVisible();
  await page.getByRole("button", { name: "Single pane" }).click();
  await expect(page.locator("main.workspace-single")).toBeVisible();
  await expect(page.getByRole("region", { name: "Source" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Preview" })).toBeHidden();
  await page.getByRole("tab", { name: "Preview" }).first().click();
  await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Source" })).toBeHidden();
  const settings = await page.evaluate(() => window.__diagramPadDev?.settings);
  expect(settings).toMatchObject({ layout: "single", singlePane: "preview" });
});

test("markdown: SVG export of the second of several blocks gets a numbered name", async ({ page }) => {
  await openEditor(page, "markdown");
  await page.getByLabel("Diagram block").selectOption({ index: 1 });
  await expect(page.locator(".preview-svg")).toContainText("Alice", { timeout: 5000 });
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.map((s) => s.suggestedName))).toEqual(["sequence-2.svg"]);
});

test("PNG export: a cancelled save dialog keeps the bar, Cancel closes it", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.evaluate(() => {
    const dev = window.__diagramPadDev;
    if (dev) dev.saveResult = "cancelled";
  });
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PNG image/ }).click();
  const bar = page.locator(".export-bar");
  await bar.getByRole("button", { name: "Save" }).click({ timeout: 5000 });
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  await expect(bar.getByRole("button", { name: "Save" })).toBeVisible();
  await bar.getByRole("button", { name: "Cancel PNG export" }).click();
  await expect(bar).toHaveCount(0);
});

test("export without a save dialog says so", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.evaluate(() => {
    const dev = window.__diagramPadDev;
    if (dev) dev.saveResult = "unavailable";
  });
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect(page.getByRole("alert")).toContainText("Export isn't available in this version of Orca.");
});

test("markdown: removing every block shows the empty state, adding one opens it", async ({ page }) => {
  await openEditor(page, "markdown");
  await expect(previewSvg(page)).toBeVisible();
  await replaceFromOutside(page, "# Notes\n\nNo diagrams.\n");
  await expect(page.locator(".empty-state")).toBeVisible();
  await replaceFromOutside(page, "# Notes\n\n```mermaid\nflowchart TD\n  Fresh --> Block\n```\n");
  await expect(page.locator(".cm-content")).toContainText("Fresh --> Block");
  await expect(page.locator(".preview-svg")).toContainText("Fresh", { timeout: 5000 });
});

test("the code font follows Orca's typography changes", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.evaluate(() =>
    window.__diagramPadDev?.setTypography({ cssFontFamily: '"Courier New"', fontSize: 19, fontWeight: "400", lineHeight: 28, fontLigatures: false }),
  );
  await expect.poll(() => page.locator(".cm-content").evaluate((el) => getComputedStyle(el).fontSize)).toBe("19px");
});

test("find and replace inside the block writes the file", async ({ page }) => {
  await openEditor(page, "markdown", { text: "intro A\n\n```mermaid\nflowchart TD\n  A --> B\n  A --> C\n```\n\nA outside\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+f");
  const panel = page.locator(".cm-search");
  await expect(panel).toBeVisible();
  await panel.locator("input[name=search]").fill("A -->");
  await panel.locator("input[name=replace]").fill("Q -->");
  await panel.locator("button[name=replaceAll]").click();
  await expect.poll(() => fileText(page)).toBe("intro A\n\n```mermaid\nflowchart TD\n  Q --> B\n  Q --> C\n```\n\nA outside\n");
});

test("a read-only file can be searched but offers no replace", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n", readOnly: true });
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+f");
  const panel = page.locator(".cm-search");
  await expect(panel.locator("input[name=search]")).toBeVisible();
  await expect(panel.locator("input[name=replace]")).toHaveCount(0);
});
