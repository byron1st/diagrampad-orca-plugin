// Feature markdown-blocks: pick a diagram block in a .md file, edit it, and only that fence changes on disk.
const MD = [
  "# Notes",
  "",
  "```mermaid",
  "flowchart LR",
  "  A --> B",
  "```",
  "",
  "```cnc",
  "Web : component { port api }",
  "Api : component { port in }",
  "Web.api -[call]-> Api.in",
  "```",
  "",
].join("\n");

export default async function ({ page, expect, open, fileText, shot, aria, step }) {
  await step("open /markdown.html with a mermaid and a cnc fence", async () => {
    await open("markdown", { text: MD });
    await expect(page.locator(".preview-svg svg")).toBeVisible({ timeout: 5000 });
    const options = await page.getByLabel("Diagram block").locator("option").allInnerTexts();
    expect(options).toHaveLength(2);
    return { options };
  });

  await step("choose the second block: the preview shows the C&C diagram", async () => {
    await page.getByLabel("Diagram block").selectOption({ index: 1 });
    await expect(page.getByRole("textbox", { name: "C&C code" })).toBeVisible();
    await expect(page.locator(".preview-svg")).toContainText("call");
    await expect(page.locator(".preview-svg")).toContainText("Web");
  });
  await shot("01-cnc-block");
  await aria("01-cnc-block", page.getByRole("toolbar", { name: "Diagram" }));

  await step("type into the cnc block: only the cnc fence changes in the file", async () => {
    await page.getByRole("textbox", { name: "C&C code" }).click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("\nZed : component");
    await expect(page.locator(".preview-svg")).toContainText("Zed");
    await expect.poll(fileText).toContain("Zed : component\n```");
    const text = await fileText();
    expect(text.split("```cnc")[0]).toBe(MD.split("```cnc")[0]);
    return { file: text };
  });

  await step("switch back to the mermaid block", async () => {
    await page.getByLabel("Diagram block").selectOption({ index: 0 });
    await expect(page.getByRole("textbox", { name: "Mermaid code" })).toBeVisible();
    await expect(page.locator(".preview-svg")).not.toContainText("Zed");
  });
  await shot("02-mermaid-block");
}
