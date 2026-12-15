// Feature export: SVG straight to the save dialog, PNG prepared first and saved from the Save button.
export default async function ({ page, expect, open, saved, shot, step }) {
  await step("open /cnc.html and wait for the preview", async () => {
    await open("cnc");
    await expect(page.locator(".preview-svg svg")).toBeVisible({ timeout: 5000 });
  });

  await step("Export > SVG file records one save request named cnc.svg", async () => {
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /SVG file/ }).click();
    await expect.poll(async () => (await saved()).length).toBe(1);
    const [request] = await saved();
    expect(request).toMatchObject({ suggestedName: "cnc.svg", mimeType: "image/svg+xml", head: "<svg " });
    await expect(page.getByText("Saved")).toBeVisible();
    return request;
  });

  await step("Export > PNG image… prepares, and nothing is saved before the Save click", async () => {
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /PNG image/ }).click();
    const save = page.locator(".export-bar").getByRole("button", { name: "Save" });
    await expect(save).toBeVisible({ timeout: 10000 });
    expect(await saved()).toHaveLength(1);
    return { bar: await page.locator(".export-bar").innerText() };
  });
  await shot("01-png-ready");

  await step("Save records cnc.png with a PNG signature", async () => {
    await page.locator(".export-bar").getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await saved()).length).toBe(2);
    const request = (await saved())[1];
    expect(request).toMatchObject({ suggestedName: "cnc.png", mimeType: "image/png" });
    expect(request.head.slice(1, 4)).toBe("PNG");
    return request;
  });
}
