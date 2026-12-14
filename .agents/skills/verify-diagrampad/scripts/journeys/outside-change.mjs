// Feature outside-change: an agent or git rewrites the file; a pending edit loses and the conflict toast shows.
export default async function ({ page, expect, open, fileText, replaceFromOutside, shot, step }) {
  await step("open /cnc.html with a small file", async () => {
    await open("cnc", { text: "A : component\n" });
    await expect(page.locator(".preview-svg")).toContainText("A");
  });

  await step("an outside write with no pending edit replaces editor and preview silently", async () => {
    await replaceFromOutside("Outside : component\n");
    await expect(page.getByRole("textbox", { name: "C&C code" })).toContainText("Outside : component");
    await expect(page.locator(".preview-svg")).toContainText("Outside");
    await expect(page.getByText("The file changed outside the editor")).toHaveCount(0);
  });

  await step("an outside write during a pending edit wins and shows the conflict toast", async () => {
    await page.getByRole("textbox", { name: "C&C code" }).click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("Mine : component");
    await replaceFromOutside("Theirs : component\n");
    await expect(page.getByText("The file changed outside the editor")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "C&C code" })).toContainText("Theirs : component");
    await expect(page.locator(".preview-svg")).toContainText("Theirs");
    expect(await fileText()).toBe("Theirs : component\n");
  });
  await shot("01-conflict-toast");
}
