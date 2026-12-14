// Feature cnc-editor: open the DSL example in the .cnc editor, edit it, break it, fix it.
export default async function ({ page, expect, open, fileText, replaceFromOutside, shot, aria, step }) {
  await step("open /cnc.html with the dev sample (DSL chapter 2 example)", async () => {
    await open("cnc");
    await expect(page.locator(".preview-svg svg")).toBeVisible({ timeout: 5000 });
    await expect(page.locator(".preview-svg")).toContainText("Order Service");
    await expect(page.locator(".preview-svg")).toContainText("C6 · Event Bus");
    await expect(page.locator(".status-bar")).toContainText(/Rendered in \d+ ms/);
    return { status: await page.locator(".status-bar").innerText() };
  });
  await shot("01-example");
  await aria("01-example", page.getByRole("toolbar", { name: "Diagram" }));

  await step("type a new component at the end of the source", async () => {
    await page.getByRole("textbox", { name: "C&C code" }).click();
    await page.keyboard.press("ControlOrMeta+End");
    const typed = Date.now();
    await page.keyboard.type("\nZed : component");
    await expect(page.locator(".preview-svg")).toContainText("Zed");
    const ms = Date.now() - typed;
    await expect.poll(fileText).toContain("Zed : component");
    return { previewUpdatedAfterMs: ms, fileEndsWith: (await fileText()).slice(-20) };
  });
  await shot("02-edited");

  const good = await fileText();
  await step("an outside write adds an unresolved reference on line 2", async () => {
    const [first, ...rest] = good.split("\n");
    await replaceFromOutside([first, "Admin.api -[Https]-> Nobody.api", ...rest].join("\n"));
    const banner = page.locator(".error-banner");
    await expect(banner).toContainText("E_UNRESOLVED_REF");
    await expect(banner).toContainText("line 2");
    await expect(page.getByText("Showing last valid render")).toBeVisible();
    await expect(page.locator(".status-bar")).toContainText("1 error");
    return { banner: await banner.innerText() };
  });
  await shot("03-error");

  await step("Go to line moves the cursor to the error", async () => {
    await page.getByRole("button", { name: "Go to line" }).click();
    await expect(page.locator(".status-bar")).toContainText("Ln 2,");
  });

  await step("restoring the text clears the error", async () => {
    await replaceFromOutside(good);
    await expect(page.locator(".error-banner")).toBeHidden();
    await expect(page.getByText("Showing last valid render")).toBeHidden();
    await expect(page.locator(".status-bar")).not.toContainText("error");
  });
  await shot("04-fixed");
}
