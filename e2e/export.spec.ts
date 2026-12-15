import { expect, openEditor, previewSvg, test } from "./helpers";

import type { Page } from "@playwright/test";

type Saved = { suggestedName: string; mimeType: string; size: number; head: string };

/** The dev host's recorded save requests, with binary data reduced to its size and first bytes. */
const saved = (page: Page): Promise<Saved[]> =>
  page.evaluate(() =>
    (window.__diagramPadDev?.saved ?? []).map(({ suggestedName, mimeType, data }) =>
      typeof data === "string"
        ? { suggestedName, mimeType, size: data.length, head: data.slice(0, 4) }
        : { suggestedName, mimeType, size: data.byteLength, head: String.fromCharCode(...new Uint8Array(data).slice(1, 4)) },
    ),
  );

test("SVG export saves through the host", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  const [request] = await saved(page);
  expect(request).toMatchObject({ suggestedName: "flowchart.svg", mimeType: "image/svg+xml", head: "<svg" });
  await expect(page.getByText("Saved")).toBeVisible();
});

test("PNG export prepares first, then saves on the Save click", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PNG image/ }).click();
  const save = page.locator(".export-bar").getByRole("button", { name: "Save" });
  await expect(save).toBeVisible({ timeout: 5000 });
  expect(await saved(page)).toHaveLength(0);
  await save.click();
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  const [request] = await saved(page);
  expect(request).toMatchObject({ suggestedName: "flowchart.png", mimeType: "image/png", head: "PNG" });
});

test("zoom controls change the zoom level", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await expect(previewSvg(page)).toBeVisible();
  const level = page.getByTestId("zoom-level");
  const before = await level.textContent();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(level).not.toHaveText(before ?? "");
});
