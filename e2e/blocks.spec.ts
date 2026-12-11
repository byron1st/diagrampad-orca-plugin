import { expect, fileText, openEditor, previewSvg, setCode, test } from "./helpers";

test("markdown: the picker switches blocks and edits touch only that block", async ({ page }) => {
  await openEditor(page, "markdown");
  const picker = page.getByLabel("Diagram block");
  await expect(picker.locator("option")).toHaveCount(3);
  await expect(previewSvg(page)).toBeVisible();

  await picker.selectOption({ index: 2 });
  await expect(page.locator(".preview-svg")).toContainText("Alice", { timeout: 5000 });

  await picker.selectOption({ index: 1 });
  await setCode(page, "sequenceDiagram\nCarol->>Dave: Yo\n");
  await expect.poll(() => fileText(page)).toContain("Carol->>Dave: Yo");
  const text = await fileText(page);
  expect(text).toContain("flowchart LR\n  A --> B --> C");
  expect(text).toContain("@startuml\nAlice -> Bob: Hello\n@enduml");
  expect(text).toContain("Some text between diagrams.");
});

test("markdown: an outside change keeps the open block and refreshes it", async ({ page }) => {
  await openEditor(page, "markdown");
  await expect(previewSvg(page)).toBeVisible();
  await page.evaluate(() => {
    const dev = window.__diagramPadDev;
    if (!dev) throw new Error("dev host missing");
    dev.replaceFromOutside("Intro\n\n```mermaid\nflowchart LR\n  A --> B --> C\n```\n\n```mermaid\nflowchart TD\n  Outside --> Change\n```\n");
  });
  await expect(page.getByLabel("Diagram block").locator("option")).toHaveCount(2);
  await expect(page.locator(".cm-content")).toContainText("A --> B --> C");
});

test("an outside change while an edit is pending shows the conflict toast", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.locator(".cm-content").click();
  await page.keyboard.type("%% draft");
  await page.evaluate(() => window.__diagramPadDev?.replaceFromOutside("flowchart TD\n  Theirs --> Wins\n"));
  await expect(page.getByText("The file changed outside the editor")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("Theirs --> Wins");
});
