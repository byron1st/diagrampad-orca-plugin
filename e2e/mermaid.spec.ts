import type { Page } from "@playwright/test";
import { expect, openEditor, previewSvg, test } from "./helpers";

const status = (page: Page) => page.locator(".status-bar");
const rendered = (page: Page) => expect(status(page)).toContainText(/Rendered in \d+ ms/);

const C4 = `C4Context
  System(requester, "Requester")
  System(responder, "Responder (Security Service)")
  System(collector, "Collector")
  Rel(requester, responder, "Invocation Pipes(R/W)")
  Rel(requester, collector, "Collection Pipe")
  Rel(responder, collector, "Collection Pipe")
`;

test("C4 connectors go around the nodes they do not end at, and labels cover no node", async ({ page }, testInfo) => {
  await openEditor(page, "mermaid", { text: C4 });
  await rendered(page);
  const overlaps = await previewSvg(page).evaluate((svg) => {
    const nodes = [...svg.querySelectorAll<SVGGElement>("g.c4-shape")].map((g) => ({ id: g.dataset.id ?? "", box: g.getBBox() }));
    const found: string[] = [];
    const paths = [...svg.querySelectorAll<SVGPathElement>("path.c4-rel")];
    for (const path of paths) {
      const rel = path.dataset.id ?? "";
      const ends = rel.split("->");
      const length = path.getTotalLength();
      for (const { id, box } of nodes.filter((n) => !ends.includes(n.id))) {
        for (let at = 0; at <= length; at += 1) {
          const { x, y } = path.getPointAtLength(at);
          if (x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height) {
            found.push(`line ${rel} crosses ${id}`);
            break;
          }
        }
      }
    }
    const labels = [...svg.querySelectorAll<SVGGElement>(".c4-relation .edgeLabel")];
    for (const label of labels) {
      const a = label.getBBox();
      for (const { id, box: b } of nodes) {
        if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) found.push(`label ${label.dataset.id ?? ""} covers ${id}`);
      }
    }
    return { nodes: nodes.length, paths: paths.length, labels: labels.length, found };
  });
  expect(overlaps).toEqual({ nodes: 3, paths: 3, labels: 3, found: [] });
  await page.locator(".preview-svg").screenshot({ path: testInfo.outputPath("c4.png") });
});

test("a syntax error after front matter and comments is marked on its source line", async ({ page }) => {
  await openEditor(page, "mermaid", { text: "---\ntitle: Orders\n---\n%% note\nflowchart TD\n  A --> B\n  %% another\n  B -->" });
  await expect(page.locator(".error-banner-title")).toHaveText("Parse error on line 8");
  await expect(page.locator(".cm-lineNumbers .cm-error-gutter")).toHaveText("8");
  await expect(page.locator(".cm-error-line")).toContainText("B -->");
  await expect(status(page)).toContainText("1 error");
});

test("a source past 50,000 characters is one error without a line", async ({ page }) => {
  await openEditor(page, "mermaid", { text: `flowchart TD\n  A --> B\n  %% ${"x".repeat(50_000)}\n` });
  await expect(page.locator(".error-banner-title")).toHaveText("Parse error");
  await expect(page.locator(".error-banner-message")).toContainText("50000");
  await expect(status(page)).toContainText("1 error");
  await expect(page.getByRole("button", { name: "Go to line" })).toHaveCount(0);
  await expect(page.locator(".cm-error-line")).toHaveCount(0);
  await expect(previewSvg(page)).toHaveCount(0);
});

test("a hand-drawn block is sketched", async ({ page }) => {
  // A plain rectangle node is a <rect>; the sketched one is roughjs paths.
  const shapes = () => previewSvg(page).evaluate((svg) => ({ rects: svg.querySelectorAll("g.node rect").length, paths: svg.querySelectorAll("g.node path").length }));
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A --> B\n" });
  await rendered(page);
  expect(await shapes()).toEqual({ rects: 2, paths: 0 });

  await openEditor(page, "mermaid", { text: "---\nconfig:\n  look: handDrawn\n---\nflowchart TD\n  A --> B\n" });
  await rendered(page);
  expect((await shapes()).paths).toBeGreaterThan(0);
  await expect(status(page)).not.toContainText("warning");
});

for (const [kind, code] of [
  ["sequence", "sequenceDiagram\n  A->>B: $$x^2$$\n"],
  ["flowchart", 'flowchart TD\n  A["$$x^2$$"] --> B\n'],
] as const) {
  test(`math in a ${kind} label is typeset`, async ({ page }) => {
    await openEditor(page, "mermaid", { text: code });
    await rendered(page);
    await expect(previewSvg(page)).not.toContainText("$$");
    // The formula is drawn, not just dropped: MathJax's group holds glyph paths and keeps the TeX as its label.
    await expect(previewSvg(page).locator('g[role="math"][aria-label="x^2"] path').first()).toBeVisible();
    await expect(status(page)).not.toContainText("warning");
  });
}

test("the saved SVG carries its colors, without CSS variables", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page, "mermaid", { text: "flowchart TD\n  A:::success -->|yes| B\n" });
  await rendered(page);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  const svg = await page.evaluate(() => String(window.__diagramPadDev?.saved[0]?.data ?? ""));
  expect(svg).toMatch(/^<svg /);
  expect(svg).not.toContain("var(");
  expect(svg).not.toContain("color(from");
});

test("a render warning is counted in the status bar with its message, and underlined where it has a position", async ({ page }) => {
  await openEditor(page, "mermaid", { text: '%%{init: {"themeCSS": ".node{}"}}%%\nflowchart TD\n  A --> B\n' });
  await rendered(page);
  await expect(status(page).getByText("1 warning")).toHaveAttribute("title", /themeCSS/);
  await expect(page.locator(".error-banner")).toHaveCount(0);

  await openEditor(page, "mermaid", { text: 'pie\n  "a" : 1\n  "a" : 2\n' });
  await rendered(page);
  await expect(status(page).getByText("1 warning")).toHaveAttribute("title", /repeated/);
  await expect(page.locator(".cm-warning-token")).toHaveText('"a" : 2');
});

test("a plain block and one with a built-in class have no warning", async ({ page }) => {
  for (const code of ["flowchart TD\n  A --> B\n", "flowchart TD\n  A:::accent --> B:::muted\n"]) {
    await openEditor(page, "mermaid", { text: code });
    await rendered(page);
    await expect(status(page)).not.toContainText("warning");
  }
});

// The success tone of each scheme (the Workbench classDef preset), as the browser reports it.
const SUCCESS = {
  light: { fill: "rgb(227, 244, 232)", stroke: "rgb(21, 128, 61)" },
  dark: { fill: "rgb(15, 42, 26)", stroke: "rgb(34, 197, 94)" },
};

for (const [type, code] of [
  ["flowchart", "flowchart TD\n  A:::success --> B\n"],
  ["classDiagram", "classDiagram\n  class A:::success\n  A --> B\n"],
  ["stateDiagram", "stateDiagram-v2\n  [*] --> A\n  class A success\n"],
] as const) {
  test(`a built-in class colors its ${type} node in each scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await openEditor(page, "mermaid", { text: code });
    await rendered(page);
    const shape = previewSvg(page).locator("g.success rect").first();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(shape).toHaveCSS("fill", SUCCESS[scheme].fill);
      await expect(shape).toHaveCSS("stroke", SUCCESS[scheme].stroke);
    }
  });
}

const DARK_TEXT = "rgb(250, 250, 250)";
const LIGHT_TEXT = "rgb(9, 9, 11)";

for (const [kind, code, ink] of [
  ["C4", C4, ".c4-relation .edgeLabel text"],
  ["hand-drawn", "---\nconfig:\n  look: handDrawn\n---\nflowchart TD\n  A --> B\n", "g.node text"],
  ["math", 'flowchart TD\n  A["$$x^2$$"] --> B\n', 'g[role="math"] path'],
] as const) {
  test(`${kind} is drawn in the dark text color in a dark frame and in the light one afterwards`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openEditor(page, "mermaid", { text: code });
    await rendered(page);
    const drawn = previewSvg(page).locator(ink).first();
    await expect(drawn).toHaveCSS("fill", DARK_TEXT);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(drawn).toHaveCSS("fill", LIGHT_TEXT);
  });
}

for (const [kind, code] of [
  ["C4", C4],
  ["hand-drawn", "---\nconfig:\n  look: handDrawn\n---\nflowchart TD\n  A --> B\n"],
  ["flowchart math", 'flowchart TD\n  A["$$x^2$$"] -->|"$$y$$"| B\n'],
  ["sequence math", "sequenceDiagram\n  A->>B: $$x^2$$\n  Note over A: $$\\sqrt{2}$$\n"],
] as const) {
  test(`a ${kind} diagram exports as a self-contained SVG and as a PNG`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await openEditor(page, "mermaid", { text: code });
    await rendered(page);
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /SVG file/ }).click();
    await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
    const svg = await page.evaluate(() => String(window.__diagramPadDev?.saved[0]?.data ?? ""));
    expect(svg).toMatch(/^<svg /);
    expect(svg).not.toContain("var(");
    expect(svg).not.toContain("foreignObject");
    // Every reference stays inside the file.
    expect(svg).not.toMatch(/href="(?!#|data:)|url\((?!(?:&quot;|["'])?(?:#|data:))/);

    // The PNG is made by loading that SVG as an image, so this also proves it is well-formed and leaves the canvas clean.
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /PNG image/ }).click();
    await page.locator(".export-bar").getByRole("button", { name: "Save" }).click();
    await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.map((s) => s.mimeType))).toEqual(["image/svg+xml", "image/png"]);
  });
}

test("an image node with an outside address loads nothing, warns, and leaves no address in the saved SVG", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page, "mermaid", { text: 'flowchart TD\n  A@{ img: "https://example.com/i.png", label: "Logo" } --> B\n' });
  await rendered(page);
  await expect(status(page).getByText("1 warning")).toHaveAttribute("title", /example\.com/);
  await expect(previewSvg(page).locator("image")).toHaveCount(0);
  await expect(previewSvg(page)).toContainText("Logo");
  // The shared fixture fails the test on any request outside localhost.
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /SVG file/ }).click();
  await expect.poll(() => page.evaluate(() => window.__diagramPadDev?.saved.length)).toBe(1);
  expect(await page.evaluate(() => String(window.__diagramPadDev?.saved[0]?.data ?? ""))).not.toContain("example.com");
});
