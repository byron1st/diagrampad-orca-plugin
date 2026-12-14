import { test as base, expect, type Page } from "@playwright/test";

/** Every spec uses this `test`: it fails the test if the page makes any request outside localhost. */
export const test = base.extend<{ localOnly: void }>({
  localOnly: [
    async ({ page }, use) => {
      const external: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.protocol === "data:" || url.protocol === "blob:") return;
        if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") external.push(request.url());
      });
      await use();
      expect(external, "requests outside localhost").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Opens an editor page with optional initial file text and dev-host flags. */
export async function openEditor(
  page: Page,
  kind: "mermaid" | "plantuml" | "markdown" | "cnc",
  options: { text?: string; readOnly?: boolean; settings?: Record<string, string | number | boolean> } = {},
): Promise<void> {
  await page.addInitScript((opts) => {
    if (opts.text !== undefined) window.__diagramPadDevInitial = opts.text;
    if (opts.readOnly) window.__diagramPadDevReadOnly = true;
    if (opts.settings) window.__diagramPadDevSettings = opts.settings;
  }, options);
  await page.goto(`/${kind}.html`);
}

/** Replaces the whole editor content by typing (select all + type). */
export async function setCode(page: Page, code: string): Promise<void> {
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await editor.pressSequentially(code.replace(/\n\s+/g, "\n"));
}

export const previewSvg = (page: Page) => page.locator(".preview-svg svg");

/** An outside write to the file (agent, git), through the dev host. */
export const replaceFromOutside = (page: Page, text: string) =>
  page.evaluate((next) => {
    const dev = window.__diagramPadDev;
    if (!dev) throw new Error("dev host missing");
    dev.replaceFromOutside(next);
  }, text);

export const fileText = (page: Page) => page.evaluate(() => window.__diagramPadDev?.getFileText() ?? "");
