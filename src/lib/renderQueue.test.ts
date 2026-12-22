import { beforeEach, expect, test, vi } from "vitest";

// How the Mermaid renders of different schemes share the one global configuration. Mermaid is mocked: what a render
// "draws with" is the background of the last initialize, which is what Mermaid's own queue would read.
type Config = { themeVariables: { background: string } };
const mermaidMock = vi.hoisted(() => ({ initialize: vi.fn<(config: Config) => void>(), parse: vi.fn(), prepare: vi.fn(() => Promise.resolve({ config: {} })), render: vi.fn(), registerPlugins: vi.fn() }));
vi.mock("mermaid", async (importOriginal) => ({ ...(await importOriginal<typeof import("mermaid")>()), default: mermaidMock }));

const DARK = "#18181B";
const LIGHT = "#FFFFFF";

type RenderModule = typeof import("./render");
let mod: RenderModule;
/** The background each render was drawn with, by source. */
let drawnWith: Map<string, string | undefined>;

const background = (): string | undefined => mermaidMock.initialize.mock.calls.at(-1)?.[0].themeVariables.background;
const initializedAs = (): (string | undefined)[] => mermaidMock.initialize.mock.calls.map(([config]) => config.themeVariables.background);

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  drawnWith = new Map();
  mermaidMock.initialize.mockReset();
  mermaidMock.parse.mockReset();
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart", config: {} });
  mermaidMock.render.mockReset();
  mermaidMock.render.mockImplementation(async (_id: string, code: string) => {
    drawnWith.set(code, background());
    return { svg: `<svg>${code}</svg>`, warnings: [] };
  });
  vi.resetModules();
  mod = await import("./render");
});

test("requests queued together as dark, light, dark each draw with their own settings, in order", async () => {
  const results = await Promise.all([mod.renderMermaid("d1", "dark"), mod.renderMermaid("l1", "light"), mod.renderMermaid("d2", "dark")]);
  expect(results.map((r) => (r.ok ? r.scheme : "failed"))).toEqual(["dark", "light", "dark"]);
  expect(results.map((r) => (r.ok ? r.svg : ""))).toEqual(["<svg>d1</svg>", "<svg>l1</svg>", "<svg>d2</svg>"]);
  expect([drawnWith.get("d1"), drawnWith.get("l1"), drawnWith.get("d2")]).toEqual([DARK, LIGHT, DARK]);
  expect(initializedAs()).toEqual([DARK, LIGHT, DARK]);
});

test("a render does not start its parse before the render in front of it has finished", async () => {
  const events: string[] = [];
  let release: (() => void) | undefined;
  mermaidMock.parse.mockImplementation(async (code: string) => {
    events.push(`parse ${code}`);
    return { diagramType: "flowchart", config: {} };
  });
  mermaidMock.render.mockImplementation(async (_id: string, code: string) => {
    events.push(`render ${code}`);
    if (code === "first") await new Promise<void>((resolve) => (release = resolve));
    events.push(`done ${code}`);
    return { svg: "<svg/>", warnings: [] };
  });
  const first = mod.renderMermaid("first", "dark");
  const second = mod.renderMermaid("second", "light");
  await vi.waitFor(() => expect(events).toContain("render first"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(events).toEqual(["parse first", "render first"]);
  release?.();
  await Promise.all([first, second]);
  expect(events).toEqual(["parse first", "render first", "done first", "parse second", "render second", "done second"]);
});

test("a parse error in a dark render does not leave dark settings for the light render after it", async () => {
  mermaidMock.parse.mockRejectedValueOnce(new Error("Parse error")).mockResolvedValue({ diagramType: "flowchart", config: {} });
  const [bad, next] = await Promise.all([mod.renderMermaid("bad", "dark"), mod.renderMermaid("l1", "light")]);
  expect(bad.ok).toBe(false);
  expect(next).toMatchObject({ ok: true, scheme: "light" });
  expect(drawnWith.get("l1")).toBe(LIGHT);
});

test("a render that throws in the middle of the queue lets the later ones of both schemes through", async () => {
  mermaidMock.render.mockImplementation(async (_id: string, code: string) => {
    drawnWith.set(code, background());
    if (code === "boom") throw new Error("boom");
    return { svg: `<svg>${code}</svg>`, warnings: [] };
  });
  const results = await Promise.all([mod.renderMermaid("d1", "dark"), mod.renderMermaid("boom", "dark"), mod.renderMermaid("l1", "light"), mod.renderMermaid("d2", "dark")]);
  expect(results.map((r) => r.ok)).toEqual([true, false, true, true]);
  expect([drawnWith.get("l1"), drawnWith.get("d2")]).toEqual([LIGHT, DARK]);
});

test("a failed initialize for a new scheme is an error for that render only, and the scheme is initialized again for the next one", async () => {
  // The second initialize call is the switch to light.
  mermaidMock.initialize.mockImplementationOnce(() => undefined).mockImplementationOnce(() => {
    throw new Error("init failed");
  });
  const results = await Promise.all([mod.renderMermaid("d1", "dark"), mod.renderMermaid("l1", "light"), mod.renderMermaid("l2", "light"), mod.renderMermaid("d2", "dark")]);
  expect(results[0]).toMatchObject({ ok: true, scheme: "dark" });
  expect(results[1]).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "init failed" }] });
  expect(results[2]).toMatchObject({ ok: true, scheme: "light" });
  expect(results[3]).toMatchObject({ ok: true, scheme: "dark" });
  // The failed render never reached Mermaid's render; the rest drew with their own settings.
  expect(drawnWith.has("l1")).toBe(false);
  expect([drawnWith.get("d1"), drawnWith.get("l2"), drawnWith.get("d2")]).toEqual([DARK, LIGHT, DARK]);
});

test("a block that falls back to light leaves Mermaid ready to draw the next dark block dark", async () => {
  mermaidMock.parse.mockImplementation(async (code: string) => ({ diagramType: "flowchart", config: code === "themed" ? { theme: "forest" } : {} }));
  const results = await Promise.all([mod.renderMermaid("themed", "dark"), mod.renderMermaid("plain", "dark"), mod.renderMermaid("themed", "dark")]);
  expect(results.map((r) => (r.ok ? r.scheme : "failed"))).toEqual(["light", "dark", "light"]);
  // Every render was drawn with the settings of the scheme it reports.
  expect(drawnWith.get("plain")).toBe(DARK);
  // The themed block was drawn light both times (its entry is overwritten by the second render).
  expect(drawnWith.get("themed")).toBe(LIGHT);
  // dark (for the parse), light (fallback), dark again for the plain block, then dark -> light for the last one.
  expect(initializedAs()).toEqual([DARK, LIGHT, DARK, LIGHT]);
});

test("a block that falls back to light draws light even when its render follows a failed dark one", async () => {
  mermaidMock.parse
    .mockRejectedValueOnce(new Error("Parse error"))
    .mockResolvedValueOnce({ diagramType: "flowchart", config: { themeVariables: { primaryColor: "#f00" } } });
  const [bad, themed] = await Promise.all([mod.renderMermaid("bad", "dark"), mod.renderMermaid("themed", "dark")]);
  expect(bad.ok).toBe(false);
  expect(themed).toMatchObject({ ok: true, scheme: "light" });
  expect(drawnWith.get("themed")).toBe(LIGHT);
});

test("a light request with a theme of its own initializes once and reports light", async () => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart", config: { theme: "forest" } });
  expect(await mod.renderMermaid("themed", "light")).toMatchObject({ ok: true, scheme: "light" });
  expect(initializedAs()).toEqual([LIGHT]);
});

test("a failure to initialize the light fallback is reported, and the next dark render initializes dark again", async () => {
  mermaidMock.parse.mockImplementation(async (code: string) => ({ diagramType: "flowchart", config: code === "themed" ? { theme: "forest" } : {} }));
  // Calls: 1 dark (for the parse), 2 the light fallback, which fails.
  mermaidMock.initialize.mockImplementationOnce(() => undefined).mockImplementationOnce(() => {
    throw new Error("init failed");
  });
  const [themed, plain] = await Promise.all([mod.renderMermaid("themed", "dark"), mod.renderMermaid("plain", "dark")]);
  expect(themed).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "init failed" }] });
  expect(plain).toMatchObject({ ok: true, scheme: "dark" });
  expect(drawnWith.get("plain")).toBe(DARK);
});

test("a dark parse error is reported at the same source line as a light one", async () => {
  const code = "---\ntitle: X\n---\nflowchart TD\n  %% note\n  A --> B[oops";
  const { MermaidError } = await import("mermaid");
  const offset = code.indexOf("[");
  const diagnostics = [{ severity: "error" as const, code: "UNCLOSED", message: "bad", range: { start: offset, end: offset + 1 } }];
  mermaidMock.parse.mockRejectedValue(new MermaidError("SYNTAX", "bad", { source: code, offset, diagnostics }));
  const dark = await mod.renderMermaid(code, "dark");
  const light = await mod.renderMermaid(code, "light");
  expect(dark).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "bad", from: { line: 6, column: 9 } }] });
  expect(dark).toEqual(light);
});
