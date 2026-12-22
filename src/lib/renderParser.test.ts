import { beforeEach, expect, test, vi } from "vitest";
import { renderMermaid } from "./render";

// The real Mermaid 13 parser and renderer: error positions, limits and warnings as they reach the editor.

// jsdom has no canvas; without one Mermaid measures text from its own font tables.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

test.each([
  ["no preamble", "flowchart TD\n  A --> B\n  B -->", 3],
  ["front matter, comments and a directive", '---\ntitle: X\n---\n%% note\n%%{init: {"flowchart": {"curve": "basis"}}}%%\nflowchart TD\n  A --> B\n  %% mid\n  B -->', 9],
  ["a trailing newline", "flowchart TD\nA --> B\nB -->\n", 3],
])("a syntax error after %s is at its source line and column, with a one-line message", async (_label, code, line) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await renderMermaid(code, "light");
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toHaveLength(1);
  const [diagnostic] = result.diagnostics;
  expect(diagnostic?.from).toEqual({ line, column: code.split("\n")[line - 1]?.length });
  expect(diagnostic?.message).not.toContain("\n");
});

// One case per way a position is found: grammars that had none before, YAML, a semantic error, and columns that count
// UTF-16 units (as the editor does) past CRLF line ends and surrogate pairs.
test.each([
  ["a pie value", 'pie\n  "a" : x', { line: 2, column: 8 }],
  ["a gitGraph branch that does not exist", "gitGraph\n  commit\n  checkout nope", { line: 3, column: 11 }],
  ["invalid front matter YAML", "---\ntitle: [x\n---\nflowchart TD\n  A --> B", { line: 2, column: 7 }],
  ["an unknown node shape", "flowchart TD\n  A@{ shape: nope }", { line: 2, column: 3 }],
  ["CRLF line ends", "flowchart TD\r\n  A --> B\r\n  B -->\r\n", { line: 3, column: 7 }],
  ["emoji before the error", 'flowchart TD\n  A["😀😀"] --> ]', { line: 2, column: 16 }],
])("an error for %s is positioned in the source", async (_label, code, from) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await renderMermaid(code, "light");
  expect(result).toEqual({ ok: false, diagnostics: [{ severity: "error", message: expect.stringMatching(/^[^\r\n]+$/), from }] });
});

test.each([
  ["a source past 50,000 characters", `flowchart TD\n  A --> B\n  %% ${"x".repeat(50_000)}`],
  ["an unknown diagram type", "nonsense\n  A --> B"],
])("%s is one error without a position", async (_label, code) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await renderMermaid(code, "light");
  expect(result.ok).toBe(false);
  expect(result.diagnostics).toEqual([{ severity: "error", message: expect.stringMatching(/^[^\n]+$/) }]);
});

/** `head`, then `line` 501 times: one more edge than v12 drew (Mermaid 13 alone draws 5,000). */
const over500 = (head: string, line: string): string => [head, ...Array<string>(501).fill(line)].join("\n");

// The swimlane case asks for the default layout, so that a lost limit fails this test in ms, not after seconds of swimlane layout.
test.each([
  ["a flowchart", "flowchart TD"],
  ["a graph", "graph TD"],
  ["a flowchart-elk", "flowchart-elk TD"],
  ["a swimlane", '%%{init: {"layout": "layered"}}%%\nswimlane TD'],
  ["a flowchart that asks for a higher limit", '%%{init: {"maxEdges": 9999}}%%\nflowchart TD'],
])("%s with more than 500 edges is an error", async (_label, head) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await renderMermaid(over500(head, "  A --> B"), "light");
  expect(result).toMatchObject({ ok: false, diagnostics: [{ severity: "error", message: expect.stringContaining("limit is 500") }] });
});

test.each([
  ["a classDiagram", '%%{init: {"layout": "swimlane"}}%%\nclassDiagram', "  A --> B"],
  ["a classDiagram with its own layout key", '%%{init: {"class": {"layout": "swimlane"}}}%%\nclassDiagram', "  A --> B"],
  ["a stateDiagram", '%%{init: {"layout": "swimlane"}}%%\nstateDiagram-v2', "  A --> B"],
  ["an erDiagram", '%%{init: {"layout": "swimlane"}}%%\nerDiagram', "  A ||--|| B : r"],
])("%s that asks for the swimlane layout is refused past 500 edges", async (_label, head, line) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await renderMermaid(over500(head, line), "light");
  expect(result).toMatchObject({ ok: false, diagnostics: [{ severity: "error", message: expect.stringContaining("500") }] });
});

test.each([
  ["sequenceDiagram", "  A->>B: m"],
  ["classDiagram", "  A --> B"],
  ["stateDiagram-v2", "  A --> B"],
  ["erDiagram", "  A ||--|| B : r"],
  ['C4Context\n  System(a, "A")\n  System(b, "B")', '  Rel(a, b, "r")'],
])("the 500-edge limit leaves other types alone: %j", async (head, line) => {
  expect(await renderMermaid(over500(head, line), "light")).toMatchObject({ ok: true });
});

test("a themeCSS block renders with a warning that names it", async () => {
  const result = await renderMermaid('%%{init: {"themeCSS": ".node{}"}}%%\nflowchart TD\n  A --> B', "light");
  expect(result).toMatchObject({ ok: true, diagnostics: [{ severity: "warning", message: expect.stringContaining("themeCSS") }] });
});

test("a parser warning is positioned on the source line it is about", async () => {
  const result = await renderMermaid('---\ntitle: t\n---\n%% c\npie\n  "a" : 1\n  "a" : 2', "light");
  expect(result).toMatchObject({ ok: true, diagnostics: [{ severity: "warning", from: { line: 7, column: 2 }, to: { line: 7, column: 9 } }] });
});

test.each([
  ["a pie with CRLF line ends", 'pie\r\n  "a" : 1\r\n  "a" : 2\r\n', { line: 3, column: 2 }, { line: 3, column: 9 }],
  ["a flowchart that also gets the built-in classes", "flowchart TD\n  A:::success --> B\n  click A call foo()", { line: 3, column: 2 }, { line: 3, column: 18 }],
  ["an init directive that is not JSON", '%%{init: {"theme": }}%%\nflowchart TD\n  A --> B', { line: 1, column: 19 }, { line: 1, column: 20 }],
])("the warning of %s is on the text it is about", async (_label, code, from, to) => {
  const result = await renderMermaid(code, "light");
  expect(result).toMatchObject({ ok: true, diagnostics: [{ severity: "warning", from, to }] });
});

// An exported file has no stylesheet to resolve variables against.
test.each([
  ["a plain block", "flowchart TD\n  A --> B"],
  ["a block whose init directive asks for CSS variables", '%%{init: {"output": {"cssVariables": true}}}%%\nflowchart TD\n  A --> B'],
  ["a block whose front matter asks for CSS variables", "---\nconfig:\n  output:\n    cssVariables: true\n---\nflowchart TD\n  A --> B"],
])("%s is drawn without CSS variables", async (_label, code) => {
  const result = await renderMermaid(code, "light");
  expect(result).toMatchObject({ ok: true, svg: expect.stringMatching(/^<svg /) });
  expect(result).not.toMatchObject({ svg: expect.stringContaining("var(") });
});

test.each([
  "flowchart TD\n  A --> B",
  "flowchart TD\n  A:::accent --> B:::success --> C:::warning --> D:::danger --> E:::muted",
  'classDiagram\n  class A:::success\n  class B\n  cssClass "B" accent',
  "stateDiagram-v2\n  [*] --> A\n  class A muted",
  "sequenceDiagram\n  A->>B: hi",
  "gantt\n  section S\n  a :2026-01-01, 1d",
  'pie\n  "a" : 1',
  "mindmap\n  root\n    a",
])("the plugin's own settings and classes cause no warning: %j", async (code) => {
  for (const scheme of ["light", "dark"] as const) {
    expect(await renderMermaid(code, scheme)).toMatchObject({ ok: true, diagnostics: [] });
  }
});

test.each(["https://example.com/i.png", "HTTP://example.com/i.png", "images/i.png"])("an image node's %s is left out of the SVG with a warning, and the rest is drawn", async (url) => {
  const result = await renderMermaid(`flowchart TD\n  A@{ img: "${url}", label: "Logo" } --> B[Next]`, "light");
  expect(result).toMatchObject({ ok: true, diagnostics: [{ severity: "warning", message: expect.stringContaining(url) }] });
  const svg = result.ok ? result.svg : "";
  expect(svg).not.toContain("<image");
  expect(svg).not.toContain(url);
  expect(svg).toContain("Logo");
  expect(svg).toContain("Next");
});

test("an image node with inline data keeps its image, without a warning", async () => {
  const data = "data:image/png;base64,iVBORw0KGgo=";
  const result = await renderMermaid(`flowchart TD\n  A@{ img: "${data}", label: "Logo" }`, "light");
  expect(result).toMatchObject({ ok: true, diagnostics: [], svg: expect.stringContaining(`href="${data}"`) });
});

test("a flowchart keeps its links and a moving edge", async () => {
  const result = await renderMermaid('flowchart LR\n  A e1@--> B[C:\\temp]\n  e1@{ animate: true }\n  click A href "https://example.com/a?b=1&c=2"', "light");
  const svg = result.ok ? result.svg : "";
  expect(svg).toContain('href="https://example.com/a?b=1&amp;c=2"');
  expect(svg).toContain('<animate attributeName="stroke-dashoffset"');
  expect(svg).toContain("C:\\temp");
});
