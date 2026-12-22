import mermaid from "mermaid";
import { beforeEach, expect, test, vi } from "vitest";
import { renderMermaid } from "./render";

// The light fallback reads the `config` that Mermaid's own parse() returns for a block, so these run the real parser
// (only the drawing is replaced; jsdom cannot lay out SVG) and look at which settings Mermaid holds when it draws.
const DARK = "#18181B";
const LIGHT = "#FFFFFF";

const drawnWith: string[] = [];
let draw: ReturnType<typeof vi.spyOn>;

// The config restores spies before each test, so the spy is made in each one.
beforeEach(() => {
  drawnWith.length = 0;
  draw = vi.spyOn(mermaid, "render").mockImplementation(async () => {
    // A block without its own config resolves to what initialize() holds right now.
    const { config } = await mermaid.prepare(FLOWCHART);
    drawnWith.push(String(config.themeVariables?.background));
    return { svg: "<svg/>", diagramType: "flowchart-v2", width: 0, height: 0, warnings: [] };
  });
});

const FLOWCHART = "flowchart TD\n  A --> B";
const withFrontMatter = (config: string): string => `---\nconfig:\n${config}\n---\n${FLOWCHART}`;

test.each([
  ["no configuration", FLOWCHART],
  ["front matter without a config", `---\ntitle: Orders\n---\n${FLOWCHART}`],
  ["a front matter config that is not a theme", withFrontMatter("  look: classic")],
  ["an init directive that is not a theme", `%%{init: {"flowchart": {"curve": "basis"}}}%%\n${FLOWCHART}`],
  ["a comment that mentions a theme", `%% theme: forest\n${FLOWCHART}`],
])("a dark request for a block with %s is drawn dark", async (_label, code) => {
  expect(await renderMermaid(code, "dark")).toMatchObject({ ok: true, scheme: "dark" });
  expect(drawnWith).toEqual([DARK]);
});

test.each([
  ["a front matter theme", withFrontMatter("  theme: forest")],
  ["front matter themeVariables", withFrontMatter("  themeVariables:\n    primaryColor: '#ff0000'")],
  ["an init directive theme", `%%{init: {"theme": "dark"}}%%\n${FLOWCHART}`],
  ["an init directive themeVariables", `%%{init: {"themeVariables": {"primaryColor": "#ff0000"}}}%%\n${FLOWCHART}`],
  ["an initialize directive theme", `%%{initialize: {"theme": "neutral"}}%%\n${FLOWCHART}`],
])("a dark request for a block with %s is drawn light, and says so", async (_label, code) => {
  expect(await renderMermaid(code, "dark")).toMatchObject({ ok: true, scheme: "light" });
  expect(drawnWith).toEqual([LIGHT]);
});

test("the settings of a themed block do not follow it into the next dark block", async () => {
  const results = await Promise.all([
    renderMermaid(withFrontMatter("  theme: forest"), "dark"),
    renderMermaid(FLOWCHART, "dark"),
    renderMermaid(`%%{init: {"theme": "dark"}}%%\n${FLOWCHART}`, "dark"),
    renderMermaid(FLOWCHART, "light"),
    renderMermaid(FLOWCHART, "dark"),
  ]);
  expect(results.map((r) => (r.ok ? r.scheme : "failed"))).toEqual(["light", "dark", "light", "light", "dark"]);
  expect(drawnWith).toEqual([LIGHT, DARK, LIGHT, LIGHT, DARK]);
});

test("a syntax error in a dark render is an error, not a fallback, and the next render is not affected", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const failed = await renderMermaid(withFrontMatter("  theme: forest").replace("A --> B", "A --> B["), "dark");
  expect(failed.ok).toBe(false);
  expect(draw).not.toHaveBeenCalled();
  expect(await renderMermaid(FLOWCHART, "dark")).toMatchObject({ ok: true, scheme: "dark" });
  expect(drawnWith).toEqual([DARK]);
});
