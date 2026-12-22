import { beforeEach, expect, test, vi } from "vitest";
import { PALETTES } from "./diagramTheme";

const mermaidMock = vi.hoisted(() => ({
  initialize: vi.fn<(config: { themeVariables: { background: string } }) => void>(),
  parse: vi.fn(),
  prepare: vi.fn(),
  render: vi.fn(),
  registerPlugins: vi.fn(),
}));
vi.mock("mermaid", async (importOriginal) => ({ ...(await importOriginal<typeof import("mermaid")>()), default: mermaidMock }));

/** The per-call options render() passes for a flowchart. */
const CAPPED = { config: { maxEdges: 500 } };

type RenderModule = typeof import("./render");
let mod: RenderModule;

beforeEach(async () => {
  mermaidMock.initialize.mockReset();
  mermaidMock.parse.mockReset();
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart", config: {} });
  mermaidMock.prepare.mockReset();
  mermaidMock.prepare.mockResolvedValue({ config: {} });
  mermaidMock.render.mockReset();
  mermaidMock.registerPlugins.mockReset();
  vi.resetModules();
  mod = await import("./render");
});

// The class render.ts sees: the mock keeps the real one, loaded again after each resetModules.
async function syntaxError(message: string, line: number, column: number): Promise<Error> {
  const { MermaidError } = await import("mermaid");
  const source = "x\n".repeat(line - 1) + "x".repeat(column);
  const offset = source.length - 1;
  return new MermaidError("SYNTAX", message, { source, offset, diagnostics: [{ severity: "error", code: "UNEXPECTED", message, range: { start: offset, end: offset + 1 } }] });
}

test("initializes mermaid once per scheme with the DiagramPad theme, colors written into the SVG and strict security", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid("graph TD; A-->B", "light");
  await mod.renderMermaid("graph TD; B-->C", "light");
  expect(mermaidMock.initialize).toHaveBeenCalledTimes(1);
  expect(mermaidMock.initialize).toHaveBeenCalledWith(mod.renderConfig("light"));
  expect(mod.renderConfig("light")).toMatchObject({
    startOnLoad: false,
    theme: "base",
    output: { cssVariables: false },
    securityLevel: "strict",
    suppressErrorRendering: true,
  });
  expect(mod.renderConfig("light")).not.toHaveProperty("themeCSS");
  expect(mod.renderConfig("light")).not.toHaveProperty("layout");
  expect(mod.renderConfig("light")).not.toHaveProperty("look");
  expect(mod.renderConfig("light")).not.toHaveProperty("htmlLabels");
  expect(mod.renderConfig("light").sequence).toMatchObject({ mirrorActors: true });
  expect(mod.renderConfig("dark").themeVariables).toMatchObject({ darkMode: true, background: "#18181B" });
});

test("returns the svg and render time on success with unique render ids", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg>ok</svg>", warnings: [] });
  expect(await mod.renderMermaid("a", "light")).toEqual({ ok: true, svg: "<svg>ok</svg>", ms: expect.any(Number), diagnostics: [], scheme: "light" });
  await mod.renderMermaid("b", "light");
  expect(mermaidMock.render.mock.calls.map((c: unknown[]) => c[0])).toEqual(["diagrampad-1", "diagrampad-2"]);
  expect(mermaidMock.render).toHaveBeenCalledWith("diagrampad-1", "a", CAPPED);
  expect(mermaidMock.parse).toHaveBeenCalledWith("a");
});

// jsdom has no FontFaceSet: give the real document a `fonts.load` for one test.
function stubFonts(load: (font: string, text: string) => Promise<unknown>): void {
  Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
}
function restoreFonts(): void {
  Reflect.deleteProperty(document, "fonts");
}

test("loads the diagram font for the source's characters before rendering", async () => {
  const order: string[] = [];
  const load = vi.fn((font: string, text: string) => {
    order.push(`load ${font} ${text}`);
    return Promise.resolve([]);
  });
  stubFonts(load);
  mermaidMock.render.mockImplementation(() => {
    order.push("render");
    return Promise.resolve({ svg: "<svg/>", warnings: [] });
  });
  try {
    expect(await mod.renderMermaid("graph TD; A[로그인]", "light")).toMatchObject({ ok: true });
  } finally {
    restoreFonts();
  }
  expect(order).toEqual(['load 14px ui-sans-serif, system-ui, sans-serif graph TD; A[로그인]', "render"]);
});

test("still renders when the diagram font fails to load", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi.fn(() => Promise.reject(new Error("offline")));
  stubFonts(load);
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  try {
    expect(await mod.renderMermaid("graph TD; A", "light")).toEqual({ ok: true, svg: "<svg/>", ms: expect.any(Number), diagnostics: [], scheme: "light" });
    expect(error).toHaveBeenCalledWith("Failed to load the diagram font", expect.any(Error));
  } finally {
    restoreFonts();
    error.mockRestore();
  }
});

test("returns the error message and logs on failure", async () => {
  const error = new Error("Parse error on line 1");
  mermaidMock.render.mockRejectedValue(error);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("bad", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Parse error on line 1" }] });
  expect(log).toHaveBeenCalledWith("Mermaid render failed", error);
});

test("reports the parse error's one-line message at its source position and does not render", async () => {
  mermaidMock.parse.mockRejectedValue(await syntaxError("Expected `]`, got `[`.", 4, 17));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("bad", "light")).toEqual({
    ok: false,
    diagnostics: [{ severity: "error", message: "Expected `]`, got `[`.", from: { line: 4, column: 16 } }],
  });
  expect(mermaidMock.render).not.toHaveBeenCalled();
});

test("stringifies non-Error failures", async () => {
  mermaidMock.render.mockRejectedValue("boom");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("bad", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "boom" }] });
});

test("returns an error instead of rejecting when initialization fails, and retries it", async () => {
  const error = new Error("init failed");
  mermaidMock.initialize.mockImplementationOnce(() => {
    throw error;
  });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("a", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "init failed" }] });
  expect(log).toHaveBeenCalledWith("Mermaid render failed", error);
  expect(mermaidMock.render).not.toHaveBeenCalled();
  expect(await mod.renderMermaid("a", "light")).toEqual({ ok: true, svg: "<svg/>", ms: expect.any(Number), diagnostics: [], scheme: "light" });
  expect(mermaidMock.initialize).toHaveBeenCalledTimes(2);
});

test.each([
  ["a multi-line message", new Error("Something broke\n  at line 2"), "Something broke"],
  ["an empty message", new Error(""), "Rendering failed."],
  ["a thrown string", "boom\nstack", "boom"],
  ["a thrown blank string", "  \n ", "Rendering failed."],
])("toDiagnostic handles %s", (_label, error, message) => {
  expect(mod.toDiagnostic(error)).toEqual({ severity: "error", message });
});

test.each(["LIMIT", "INTERNAL", "UNSUPPORTED_DIAGRAM"] as const)("a %s failure without source diagnostics has no position", async (code) => {
  const { MermaidError } = await import("mermaid");
  expect(mod.toDiagnostic(new MermaidError(code, "No good\nhint"))).toEqual({ severity: "error", message: "No good" });
});

test("registers the hand-drawn and math plugins once, before the first parse", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid("a", "light");
  await mod.renderMermaid("b", "dark");
  expect(mermaidMock.registerPlugins).toHaveBeenCalledTimes(1);
  expect(mermaidMock.registerPlugins.mock.calls[0]?.[0]).toMatchObject([{ id: "hand-drawn" }, { id: "math" }]);
  expect(mermaidMock.registerPlugins.mock.invocationCallOrder[0]).toBeLessThan(mermaidMock.parse.mock.invocationCallOrder[0] ?? 0);
});

test("a failed plugin registration is that render's error, and the next render tries again", async () => {
  mermaidMock.registerPlugins.mockRejectedValueOnce(new Error("plugin failed"));
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("a", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "plugin failed" }] });
  expect(await mod.renderMermaid("a", "light")).toMatchObject({ ok: true });
  expect(mermaidMock.registerPlugins).toHaveBeenCalledTimes(2);
});

test("render warnings become warning diagnostics in source order, the unpositioned one last", async () => {
  mermaidMock.render.mockResolvedValue({
    svg: "<svg/>",
    warnings: [
      { code: "C", message: "no range" },
      { code: "B", message: "second", range: { start: 10, end: 13 } },
      { code: "A", message: "first", range: { start: 0, end: 3 } },
    ],
  });
  expect(await mod.renderMermaid("abcde\nfgh\nijk", "light")).toMatchObject({
    ok: true,
    diagnostics: [
      { severity: "warning", message: "first", from: { line: 1, column: 0 }, to: { line: 1, column: 3 } },
      { severity: "warning", message: "second", from: { line: 3, column: 0 }, to: { line: 3, column: 3 } },
      { severity: "warning", message: "no range" },
    ],
  });
});

test("a render retried without the built-in classes reports the warnings of the retry", async () => {
  mermaidMock.render.mockRejectedValueOnce(new Error("first")).mockResolvedValue({ svg: "<svg/>", warnings: [{ code: "W", message: "kept" }] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("flowchart TD\n  A:::success --> B", "light")).toMatchObject({ ok: true, diagnostics: [{ severity: "warning", message: "kept" }] });
});

test("initializes mermaid with Orca's UI font when the frame sets one", async () => {
  vi.resetModules();
  mermaidMock.initialize.mockReset();
  document.documentElement.style.setProperty("--orca-font-sans", '-apple-system, "Segoe UI", sans-serif');
  try {
    const fresh = await import("./render");
    await fresh.renderMermaid("graph TD; A", "light");
    expect(mermaidMock.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ fontFamily: '-apple-system, "Segoe UI", sans-serif', themeVariables: expect.objectContaining({ fontFamily: '-apple-system, "Segoe UI", sans-serif' }) }),
    );
  } finally {
    document.documentElement.style.removeProperty("--orca-font-sans");
  }
});

const initializedAs = (): unknown[] => mermaidMock.initialize.mock.calls.map(([config]) => config.themeVariables.background);

test("a dark request initializes for dark, and a light one afterwards initializes for light again", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  expect(await mod.renderMermaid("graph TD; A", "dark")).toMatchObject({ ok: true, scheme: "dark" });
  await mod.renderMermaid("graph TD; B", "dark");
  expect(await mod.renderMermaid("graph TD; C", "light")).toMatchObject({ ok: true, scheme: "light" });
  expect(initializedAs()).toEqual(["#18181B", "#FFFFFF"]);
});

// SPEC-5 / AC-5
test.each([
  ["front matter theme", { theme: "forest" }],
  ["init directive theme", { theme: "dark" }],
  ["themeVariables only", { themeVariables: { primaryColor: "#ff0000" } }],
])("a block with its own %s is drawn light when dark is requested", async (_label, config) => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart", config });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  expect(await mod.renderMermaid("flowchart TD\n A-->B", "dark")).toMatchObject({ ok: true, scheme: "light" });
  // Rendered while Mermaid was configured light, which is the last initialize before the render.
  expect(initializedAs().at(-1)).toBe("#FFFFFF");
  const lastInitialize = mermaidMock.initialize.mock.invocationCallOrder.at(-1) ?? 0;
  expect(lastInitialize).toBeLessThan(mermaidMock.render.mock.invocationCallOrder[0]);
});

test("other configuration in a block (not a theme) keeps the dark scheme", async () => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart", config: { flowchart: { curve: "basis" } } });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  expect(await mod.renderMermaid("flowchart TD\n A-->B", "dark")).toMatchObject({ ok: true, scheme: "dark" });
});

// SPEC-6 / AC-6
test("a light render requested while a dark one runs is drawn after it, with the light settings", async () => {
  const seen: string[] = [];
  let finishDark: (() => void) | undefined;
  mermaidMock.render.mockImplementation(async (id: string) => {
    // What Mermaid would draw with: the scheme it is initialized for right now.
    const background = mermaidMock.initialize.mock.calls.at(-1)?.[0].themeVariables.background;
    seen.push(`${id} start ${background}`);
    if (seen.length === 1) await new Promise<void>((resolve) => (finishDark = resolve));
    seen.push(`${id} end ${mermaidMock.initialize.mock.calls.at(-1)?.[0].themeVariables.background}`);
    return { svg: `<svg>${id}</svg>`, warnings: [] };
  });
  const dark = mod.renderMermaid("graph TD; D", "dark");
  await vi.waitFor(() => expect(seen).toHaveLength(1));
  const light = mod.renderMermaid("graph TD; L", "light");
  // The light render does not start (does not even initialize) until the dark one is done.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(initializedAs()).toEqual(["#18181B"]);
  finishDark?.();
  expect(await dark).toMatchObject({ ok: true, scheme: "dark", svg: "<svg>diagrampad-1</svg>" });
  expect(await light).toMatchObject({ ok: true, scheme: "light", svg: "<svg>diagrampad-2</svg>" });
  expect(seen).toEqual(["diagrampad-1 start #18181B", "diagrampad-1 end #18181B", "diagrampad-2 start #FFFFFF", "diagrampad-2 end #FFFFFF"]);
});

test("a failed render does not stop the ones queued behind it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mermaidMock.render.mockRejectedValueOnce(new Error("boom")).mockResolvedValue({ svg: "<svg/>", warnings: [] });
  const failed = mod.renderMermaid("a", "dark");
  const next = mod.renderMermaid("b", "light");
  expect((await failed).ok).toBe(false);
  expect(await next).toMatchObject({ ok: true, scheme: "light" });
});

// SPEC-1..5 / AC-1..5: the built-in classes are added to the render input only
const FLOW_WITH_CLASSES = "flowchart TD\n  A:::success --> B:::muted";
const injectedLines = (scheme: "light" | "dark"): string[] => [
  `classDef success fill:${PALETTES[scheme].success.fill},stroke:${PALETTES[scheme].success.stroke},color:${PALETTES[scheme].success.ink}`,
  `classDef muted fill:${PALETTES[scheme].muted.fill},stroke:${PALETTES[scheme].muted.stroke},color:${PALETTES[scheme].muted.ink},stroke-dasharray:4 3`,
];

test.each(["light", "dark"] as const)("renders a used built-in class with the %s tones after the source, parsing the source alone", async (scheme) => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, scheme)).toMatchObject({ ok: true, scheme });
  expect(mermaidMock.parse).toHaveBeenCalledWith(FLOW_WITH_CLASSES);
  expect(mermaidMock.render).toHaveBeenCalledTimes(1);
  expect(mermaidMock.render).toHaveBeenCalledWith("diagrampad-1", [FLOW_WITH_CLASSES, ...injectedLines(scheme)].join("\n"), CAPPED);
});

test("a block drawn light because of its own theme gets the light tones", async () => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart-v2", config: { theme: "forest" } });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid(FLOW_WITH_CLASSES, "dark");
  expect(mermaidMock.render).toHaveBeenCalledWith("diagrampad-1", [FLOW_WITH_CLASSES, ...injectedLines("light")].join("\n"), CAPPED);
});

test("leaves the render input alone when no built-in class is used, or the type does not take them", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid("flowchart TD\n  A --> B", "dark");
  mermaidMock.parse.mockResolvedValue({ diagramType: "sequence", config: {} });
  await mod.renderMermaid("sequenceDiagram\n  A->>B: success", "dark");
  expect(mermaidMock.render.mock.calls).toEqual([
    ["diagrampad-1", "flowchart TD\n  A --> B", CAPPED],
    ["diagrampad-2", "sequenceDiagram\n  A->>B: success", undefined],
  ]);
});

test("the built-in classes are left out when they would push the source past Mermaid's maxTextSize", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  const code = `flowchart TD\n  A:::success --> B\n  %% ${"x".repeat(50_000 - 40)}`;
  expect(code.length).toBeLessThanOrEqual(50_000);
  await mod.renderMermaid(code, "dark");
  expect(mermaidMock.render.mock.calls).toEqual([["diagrampad-1", code, CAPPED]]);
});

test("an author's classDef of the same name keeps its built-in definition out", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  const code = "flowchart TD\n  A:::success --> B:::muted\n  classDef success fill:#f00";
  await mod.renderMermaid(code, "light");
  expect(mermaidMock.render).toHaveBeenCalledWith("diagrampad-1", `${code}\n${injectedLines("light")[1]}`, CAPPED);
});

test("a render that fails with the built-in classes is logged and drawn again without them", async () => {
  const failure = new Error("classDef failed");
  mermaidMock.render.mockRejectedValueOnce(failure).mockResolvedValue({ svg: "<svg>plain</svg>", warnings: [] });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toMatchObject({ ok: true, svg: "<svg>plain</svg>", scheme: "dark" });
  expect(log).toHaveBeenCalledWith(expect.stringContaining("built-in classes"), failure);
  expect(mermaidMock.render.mock.calls.map(([, source]: unknown[]) => source)).toEqual([[FLOW_WITH_CLASSES, ...injectedLines("dark")].join("\n"), FLOW_WITH_CLASSES]);
});

test("an engine that fails to load for a block with built-in classes is that block's error, and the next render keeps them", async () => {
  // Mermaid loads the engines a block needs (roughjs, MathJax) in prepare() or else in render(): the first load fails.
  let failures = 1;
  const loadEngines = async (): Promise<void> => {
    if (failures-- > 0) throw new Error("engine failed to load");
  };
  mermaidMock.prepare.mockImplementation(async () => {
    await loadEngines();
    return { config: {} };
  });
  mermaidMock.render.mockImplementation(async () => {
    await loadEngines();
    return { svg: "<svg/>", warnings: [] };
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "engine failed to load" }] });
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toMatchObject({ ok: true });
  expect(rendered()).toEqual([[FLOW_WITH_CLASSES, ...injectedLines("dark")].join("\n")]);
});

test("when the source alone fails too, that failure is the result", async () => {
  mermaidMock.render.mockRejectedValue(new Error("boom"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "boom" }] });
  expect(mermaidMock.render).toHaveBeenCalledTimes(2);
});

test("a source error is reported at its own line, with no render attempted", async () => {
  mermaidMock.parse.mockRejectedValue(await syntaxError("bad", 2, 4));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("flowchart TD\n  A:::success -->", "dark")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "bad", from: { line: 2, column: 3 } }] });
  expect(mermaidMock.render).not.toHaveBeenCalled();
});

// ---- built-in classes: edge cases around the render input and the retry ----

const rendered = (): unknown[] => mermaidMock.render.mock.calls.map(([, source]: unknown[]) => source);

test("a block whose own themeVariables set the look is drawn light with the light tones, and reports light", async () => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart-v2", config: { themeVariables: { primaryColor: "#fff" } } });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toMatchObject({ ok: true, scheme: "light" });
  expect(rendered()).toEqual([[FLOW_WITH_CLASSES, ...injectedLines("light")].join("\n")]);
});

test("front matter and %%{init}%% stay where they are, the added lines follow the whole source, and the source is parsed as written", async () => {
  const code = "---\ntitle: t\n---\n%%{init: {'flowchart': {'curve': 'basis'}}}%%\nflowchart TD\n  A:::success --> B";
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid(code, "dark");
  expect(mermaidMock.parse).toHaveBeenCalledWith(code);
  expect(rendered()).toEqual([`${code}\n${injectedLines("dark")[0]}`]);
});

test("a source that ends in a %% comment gets the added lines on their own line, so the comment cannot swallow them", async () => {
  const code = "flowchart TD\n  A:::success --> B\n  %% the end";
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid(code, "light");
  const input = String(rendered()[0]);
  expect(input.startsWith(`${code}\n`)).toBe(true);
  expect(input.split("\n").at(-1)).toBe(injectedLines("light")[0]);
});

test.each(["classDiagram", "classDiagram-v2", "stateDiagram", "flowchart-elk", "graph"])("a %s block gets the built-in classes", async (diagramType) => {
  mermaidMock.parse.mockResolvedValue({ diagramType, config: {} });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid("x success", "dark");
  expect(rendered()).toEqual([`x success\n${injectedLines("dark")[0]}`]);
});

test.each(["sequence", "gantt", "pie", "er", "mindmap", "kanban"])("a %s block that mentions a built-in name is rendered as written", async (diagramType) => {
  mermaidMock.parse.mockResolvedValue({ diagramType, config: {} });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>", warnings: [] });
  await mod.renderMermaid("x success danger", "dark");
  expect(rendered()).toEqual(["x success danger"]);
});

test("the retry draws the source alone under a fresh id, and its svg is what the caller gets", async () => {
  mermaidMock.render.mockRejectedValueOnce(new Error("first")).mockResolvedValueOnce({ svg: "<svg>retry</svg>", warnings: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await mod.renderMermaid(FLOW_WITH_CLASSES, "light");
  expect(result).toEqual({ ok: true, svg: "<svg>retry</svg>", ms: expect.any(Number), diagnostics: [], scheme: "light" });
  const ids = mermaidMock.render.mock.calls.map(([id]: unknown[]) => id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
});

test("a retried render reports no diagnostics and logs once, with the first failure as the cause", async () => {
  const first = new Error("first");
  mermaidMock.render.mockRejectedValueOnce(first).mockResolvedValue({ svg: "<svg/>", warnings: [] });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await mod.renderMermaid(FLOW_WITH_CLASSES, "dark");
  expect(result).toMatchObject({ ok: true, diagnostics: [] });
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(expect.any(String), first);
});

test("when both renders fail, the failure the caller sees is the plain render's, and both are logged", async () => {
  const withClasses = new Error("with classes");
  const plain = new Error("plain");
  mermaidMock.render.mockRejectedValueOnce(withClasses).mockRejectedValueOnce(plain);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "plain" }] });
  expect(log).toHaveBeenCalledWith(expect.any(String), withClasses);
  expect(log).toHaveBeenCalledWith(expect.any(String), plain);
});

test("a failing render with no built-in class in use is not retried", async () => {
  mermaidMock.render.mockRejectedValue(new Error("boom"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await mod.renderMermaid("flowchart TD\n  A --> B", "dark")).ok).toBe(false);
  expect(mermaidMock.render).toHaveBeenCalledTimes(1);
});

test("a retry does not disturb the next render: ids keep counting and the next block gets its own classes", async () => {
  mermaidMock.render.mockRejectedValueOnce(new Error("first")).mockResolvedValue({ svg: "<svg/>", warnings: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await mod.renderMermaid(FLOW_WITH_CLASSES, "dark");
  await mod.renderMermaid(FLOW_WITH_CLASSES, "dark");
  const calls = mermaidMock.render.mock.calls as [string, string][];
  expect(calls).toHaveLength(3);
  expect(calls[2]?.[0]).toBe("diagrampad-2");
  expect(calls[2]?.[1]).toBe([FLOW_WITH_CLASSES, ...injectedLines("dark")].join("\n"));
});

test("the retry and the first attempt are drawn under the same scheme", async () => {
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart-v2", config: { theme: "forest" } });
  mermaidMock.render.mockRejectedValueOnce(new Error("first")).mockResolvedValue({ svg: "<svg/>", warnings: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid(FLOW_WITH_CLASSES, "dark")).toMatchObject({ ok: true, scheme: "light" });
  expect(mermaidMock.initialize.mock.calls.at(-1)?.[0]).toEqual(mod.renderConfig("light"));
});

test("whatever Mermaid returns is sanitized before it is shown", async () => {
  mermaidMock.render.mockResolvedValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>x()</script><foreignObject><b>x</b></foreignObject><a href="javascript:x()"><text>ok</text></a></svg>',
    warnings: [],
  });
  expect(await mod.renderMermaid("flowchart TD", "light")).toMatchObject({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg"><a><text>ok</text></a></svg>' });
});
