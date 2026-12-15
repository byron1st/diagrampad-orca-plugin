// Feature diagnostics: errors and warnings in the banner, editor marks and status bar, for C&C and Mermaid.
const CNC_WARN = "connector K { role a initiator [1..1]  role b responder }\nA : component { port p }\nC : K\nattach A.p -- C.b\n";
const CNC_TWO_ERRORS = "A : component { port p }\nattach A.p -- Nope.r\nattach A.p -- Nada.r\n";

export default async function ({ page, expect, open, replaceFromOutside, shot, step }) {
  const status = page.locator(".status-bar");
  const banner = page.locator(".error-banner");

  await step("a C&C warning renders and counts 1 warning, with no banner", async () => {
    await open("cnc", { text: CNC_WARN });
    await expect(page.locator(".preview-svg svg")).toBeVisible({ timeout: 5000 });
    await expect(status).toContainText("1 warning");
    await expect(status).toContainText(/Rendered in \d+ ms/);
    await expect(banner).toBeHidden();
    await expect(page.locator(".cm-warning-token")).not.toHaveCount(0);
    return { status: await status.innerText() };
  });
  await shot("01-warning");

  await step("two C&C errors: banner shows the first with its code and +1 more; both lines are marked", async () => {
    await replaceFromOutside(CNC_TWO_ERRORS);
    await expect(banner).toContainText("Parse error on line 2");
    await expect(banner).toContainText("E_UNRESOLVED_REF");
    await expect(banner).toContainText("+1 more");
    await expect(status).toContainText("2 errors");
    await expect(page.locator(".cm-error-line")).toHaveCount(2);
    return { banner: await banner.innerText() };
  });
  await shot("02-two-errors");

  await step("Go to line puts the cursor on line 2", async () => {
    await page.getByRole("button", { name: "Go to line" }).click();
    await expect(status).toContainText("Ln 2,");
  });

  await step("a Mermaid syntax error still shows one error and keeps the last render dimmed", async () => {
    await page.goto("about:blank");
    await open("mermaid", { text: "flowchart TD\n  A --> B\n" });
    await expect(page.locator(".preview-svg svg")).toBeVisible({ timeout: 5000 });
    await replaceFromOutside("flowchart TD\n  A -->\n");
    await expect(banner).toBeVisible({ timeout: 5000 });
    await expect(status).toContainText("1 error");
    await expect(page.getByText("Showing last valid render")).toBeVisible();
    return { banner: await banner.innerText() };
  });
  await shot("03-mermaid-error");
}
