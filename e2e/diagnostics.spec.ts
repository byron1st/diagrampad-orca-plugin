import { expect, openEditor, previewSvg, setCode, test } from "./helpers";

test("mermaid: a syntax error is marked in the editor, the banner and the status bar, and fixing it clears them", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await expect(page.getByText(/Rendered in \d+ ms/)).toBeVisible();

  await setCode(page, "flowchart TD\nA --> B\nB -->\n");
  const banner = page.locator(".error-banner");
  await expect(banner).toContainText("Parse error on line 3");
  await expect(banner).not.toContainText("more");
  await expect(page.locator(".status-bar")).toContainText("1 error");
  await expect(page.locator(".status-bar")).not.toContainText("warning");
  // The editor marks the failing line and its line number; the last good render stays, dimmed.
  await expect(page.locator(".cm-error-line")).toHaveCount(1);
  await expect(page.locator(".cm-error-line")).toContainText("B -->");
  await expect(page.locator(".cm-lineNumbers .cm-error-gutter")).toHaveText("3");
  await expect(page.locator(".cm-error-token").first()).toBeVisible();
  await expect(page.getByText("Showing last valid render")).toBeVisible();
  await expect(previewSvg(page)).toBeVisible();

  await page.getByRole("button", { name: "Go to line" }).click();
  await expect(page.locator(".status-bar")).toContainText("Ln 3,");

  await setCode(page, "flowchart TD\nA --> B\nB --> C\n");
  await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
  await expect(banner).toBeHidden();
  await expect(page.locator(".cm-error-line, .cm-error-token, .cm-error-gutter")).toHaveCount(0);
  await expect(page.getByText("Showing last valid render")).toBeHidden();
});

test("plantuml: a syntax error shows its line in the banner, the status bar and the editor", async ({ page }) => {
  await openEditor(page, "plantuml", { text: "@startuml\nAlice -> Bob: Hello\n@enduml\n" });
  await expect(previewSvg(page)).toBeVisible({ timeout: 5000 });

  await setCode(page, "@startuml\nAlice -> Bob: Hello\nfoo ((\n@enduml\n");
  const banner = page.locator(".error-banner");
  await expect(banner).toContainText(/Parse error on line \d+/, { timeout: 5000 });
  await expect(banner).not.toContainText("more");
  await expect(page.locator(".status-bar")).toContainText("1 error");
  await expect(page.locator(".cm-error-line")).toHaveCount(1);
  await expect(page.locator(".cm-lineNumbers .cm-error-gutter")).toHaveCount(1);
  await expect(page.getByText("Showing last valid render")).toBeVisible();

  await setCode(page, "@startuml\nAlice -> Bob: Hello\n@enduml\n");
  await expect(banner).toBeHidden({ timeout: 5000 });
  await expect(page.locator(".cm-error-line")).toHaveCount(0);
  await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
});

test("single pane: an error flags the Source tab while Preview shows", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n", settings: { layout: "single", singlePane: "source" } });
  await expect(page.getByText(/Rendered in \d+ ms/)).toBeVisible();
  await setCode(page, "flowchart TD\nA -->\n");
  await expect(page.locator(".error-banner")).toBeVisible();
  await page.getByRole("tab", { name: "Preview" }).first().click();
  await expect(page.getByRole("img", { name: "has errors" })).toBeVisible();
  await expect(page.getByText("Showing last valid render")).toBeVisible();
});
