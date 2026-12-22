import type { Page } from "@playwright/test";
import { expect, openEditor, previewSvg, setCode, test } from "./helpers";

const DARK_PAPER = "rgb(24, 24, 27)";
const LIGHT_PAPER = "rgb(255, 255, 255)";
const paper = (page: Page) => page.locator(".preview-svg").evaluate((el) => getComputedStyle(el).backgroundColor);
const savedSvg = (page: Page) => page.evaluate(() => String(window.__diagramPadDev?.saved[0]?.data ?? ""));

/** The zoom level once the zoom animation has ended. */
async function settledZoom(page: Page): Promise<string> {
  const level = page.getByTestId("zoom-level");
  let last = "";
  await expect
    .poll(async () => {
      const now = (await level.textContent()) ?? "";
      const same = now === last;
      last = now;
      await page.waitForTimeout(300);
      return same;
    })
    .toBe(true);
  return last;
}

for (const kind of ["mermaid", "plantuml", "cnc"] as const) {
  test(`${kind}: follows the theme in place and exports light from a dark preview`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openEditor(page, kind);
    await expect(previewSvg(page)).toBeVisible({ timeout: 10000 });
    await expect.poll(() => paper(page)).toBe(DARK_PAPER);

    // The theme changes under the open editor: same page, same zoom, new paper and drawing.
    await page.getByRole("button", { name: "Zoom in" }).click();
    const zoom = await settledZoom(page);
    const darkSvg = await page.locator(".preview-svg").innerHTML();
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => paper(page)).toBe(LIGHT_PAPER);
    await expect.poll(() => page.locator(".preview-svg").innerHTML()).not.toBe(darkSvg);
    await expect(page.getByTestId("zoom-level")).toHaveText(zoom);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => paper(page)).toBe(DARK_PAPER);

    // Export is light: a dark preview prepares it first and saves from the Save click.
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /SVG file/ }).click();
    const save = page.locator(".export-bar").getByRole("button", { name: "Save" });
    await expect(save).toBeVisible({ timeout: 10000 });
    expect(await page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(0);
    await save.click();
    await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
    const svg = await savedSvg(page);
    expect(svg).toMatch(/^<svg /);
    expect(svg.toLowerCase()).not.toContain("#18181b");
  });
}

test("a light preview saves SVG with one menu click", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page, "mermaid");
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  await expect(page.locator(".export-bar")).toHaveCount(0);
});

test("a Mermaid block with its own theme stays on white paper in a dark frame", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openEditor(page, "mermaid", { text: '%%{init: {"theme":"forest"}}%%\nflowchart TD\n  A --> B\n' });
  await expect(previewSvg(page)).toBeVisible();
  await expect.poll(() => paper(page)).toBe(LIGHT_PAPER);
});

test("a PlantUML block with its own !theme stays on white paper in a dark frame", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openEditor(page, "plantuml", { text: "@startuml\n!theme plain\nAlice -> Bob: Hello\n@enduml\n" });
  await expect(previewSvg(page)).toBeVisible({ timeout: 10000 });
  await expect.poll(() => paper(page)).toBe(LIGHT_PAPER);
});

test("PlantUML participant figures are drawn in the dark stroke color", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const kinds = ["actor", "boundary", "control", "entity", "database", "queue", "collections"];
  await openEditor(page, "plantuml", { text: `@startuml\n${kinds.map((kind, i) => `${kind} P${i}`).join("\n")}\nP0 -> P1: Hi\n@enduml\n` });
  await expect(previewSvg(page)).toBeVisible({ timeout: 10000 });
  await expect.poll(() => paper(page)).toBe(DARK_PAPER);
  // #181818 is PlantUML's own line color, invisible on the dark paper.
  const strokes = await previewSvg(page).locator("path, ellipse, line, rect").evaluateAll((shapes) => shapes.map((el) => getComputedStyle(el).stroke));
  expect(strokes).toContain("rgb(212, 212, 216)");
  expect(strokes).not.toContain("rgb(24, 24, 24)");
});

test("a theme change while the code has an error redraws the last valid render and keeps the banner", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await setCode(page, "flowchart TD\nA --> B\nB -->\n");
  await expect(page.locator(".error-banner")).toContainText("Parse error");
  const lightSvg = await page.locator(".preview-svg").innerHTML();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => paper(page)).toBe(DARK_PAPER);
  await expect.poll(() => page.locator(".preview-svg").innerHTML()).not.toBe(lightSvg);
  await expect(page.locator(".error-banner")).toContainText("Parse error");
  await expect(page.getByText("Showing last valid render")).toBeVisible();
});

test("a theme switch drops a prepared export and saves nothing", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PNG image/ }).click();
  await expect(page.locator(".export-bar").getByRole("button", { name: "Save" })).toBeVisible({ timeout: 10000 });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator(".export-bar")).toHaveCount(0);
  expect(await page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(0);
});

test("cancelling a prepared dark export saves nothing", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect(page.locator(".export-bar").getByRole("button", { name: "Save" })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Cancel SVG export" }).click();
  await expect(page.locator(".export-bar")).toHaveCount(0);
  expect(await page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(0);
});

test("a dark preview exports a PNG through the Save bar", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PNG image/ }).click();
  const save = page.locator(".export-bar").getByRole("button", { name: "Save" });
  await expect(save).toBeVisible({ timeout: 10000 });
  expect(await page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(0);
  await save.click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.map((s) => s.mimeType))).toEqual(["image/png"]);
});
