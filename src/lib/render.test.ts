import { beforeEach, expect, test, vi } from "vitest";

const mermaidMock = vi.hoisted(() => ({ initialize: vi.fn(), parse: vi.fn(), render: vi.fn() }));
vi.mock("mermaid", () => ({ default: mermaidMock }));

type RenderModule = typeof import("./render");
let mod: RenderModule;

beforeEach(async () => {
  mermaidMock.initialize.mockReset();
  mermaidMock.parse.mockReset();
  mermaidMock.parse.mockResolvedValue({ diagramType: "flowchart" });
  mermaidMock.render.mockReset();
  vi.resetModules();
  mod = await import("./render");
});

test("initializes mermaid once with the DiagramPad theme, htmlLabels off and strict security", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>" });
  await mod.renderMermaid("graph TD; A-->B");
  await mod.renderMermaid("graph TD; B-->C");
  expect(mermaidMock.initialize).toHaveBeenCalledTimes(1);
  expect(mermaidMock.initialize).toHaveBeenCalledWith(mod.renderConfig);
  expect(mod.renderConfig).toMatchObject({
    startOnLoad: false,
    theme: "base",
    look: "neo",
    htmlLabels: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
  });
  expect(mod.renderConfig).not.toHaveProperty("themeCSS");
  expect(mod.renderConfig).not.toHaveProperty("layout");
  expect(mod.renderConfig.sequence).toMatchObject({ mirrorActors: true });
});

test("returns the svg and render time on success with unique render ids", async () => {
  mermaidMock.render.mockResolvedValue({ svg: "<svg>ok</svg>" });
  expect(await mod.renderMermaid("a")).toEqual({ ok: true, svg: "<svg>ok</svg>", ms: expect.any(Number), diagnostics: [] });
  await mod.renderMermaid("b");
  expect(mermaidMock.render.mock.calls.map((c: unknown[]) => c[0])).toEqual(["diagrampad-1", "diagrampad-2"]);
  expect(mermaidMock.render).toHaveBeenCalledWith("diagrampad-1", "a");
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
    return Promise.resolve({ svg: "<svg/>" });
  });
  try {
    expect(await mod.renderMermaid("graph TD; A[로그인]")).toMatchObject({ ok: true });
  } finally {
    restoreFonts();
  }
  expect(order).toEqual(['load 14px ui-sans-serif, system-ui, sans-serif graph TD; A[로그인]', "render"]);
});

test("still renders when the diagram font fails to load", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi.fn(() => Promise.reject(new Error("offline")));
  stubFonts(load);
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>" });
  try {
    expect(await mod.renderMermaid("graph TD; A")).toEqual({ ok: true, svg: "<svg/>", ms: expect.any(Number), diagnostics: [] });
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
  expect(await mod.renderMermaid("bad")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Parse error on line 1" }] });
  expect(log).toHaveBeenCalledWith("Mermaid render failed", error);
});

test("reports the parse error position and does not render", async () => {
  const error = Object.assign(new Error("Parse error on line 5:\n...Show login  D --> E\n-----^\nExpecting 'SQE', got 'SQS'"), {
    hash: { line: 4, loc: { first_line: 4, last_line: 5, first_column: 16, last_column: 9 } },
  });
  mermaidMock.parse.mockRejectedValue(error);
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("bad")).toEqual({
    ok: false,
    diagnostics: [{ severity: "error", message: "Expecting 'SQE', got 'SQS'", from: { line: 4, column: 16 } }],
  });
  expect(mermaidMock.render).not.toHaveBeenCalled();
});

test("stringifies non-Error failures", async () => {
  mermaidMock.render.mockRejectedValue("boom");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("bad")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "boom" }] });
});

test("returns an error instead of rejecting when initialization fails, and retries it", async () => {
  const error = new Error("init failed");
  mermaidMock.initialize.mockImplementationOnce(() => {
    throw error;
  });
  mermaidMock.render.mockResolvedValue({ svg: "<svg/>" });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("a")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "init failed" }] });
  expect(log).toHaveBeenCalledWith("Mermaid render failed", error);
  expect(mermaidMock.render).not.toHaveBeenCalled();
  expect(await mod.renderMermaid("a")).toEqual({ ok: true, svg: "<svg/>", ms: expect.any(Number), diagnostics: [] });
  expect(mermaidMock.initialize).toHaveBeenCalledTimes(2);
});

test.each([
  ["Langium error without position", new Error("Parsing failed:  Parse error on line 2, column 7: Expecting ':'"), { severity: "error", message: "Parsing failed:  Parse error on line 2, column 7: Expecting ':'" }],
  ["hash.line only", Object.assign(new Error("Parse error on line 3:\nx\nExpecting 'A'"), { hash: { line: 2 } }), { severity: "error", message: "Expecting 'A'", from: { line: 3 } }],
  ["empty message", new Error(""), { severity: "error", message: "Rendering failed." }],
  ["non-object hash", Object.assign(new Error("bad"), { hash: "x" }), { severity: "error", message: "bad" }],
])("toDiagnostic handles %s", (_label, error, expected) => {
  expect(mod.toDiagnostic(error)).toEqual(expected);
});

test.each([
  ["flowchart TD\n  A-->B", 0],
  ["\n\nflowchart TD", 2],
  ["%% hi\nflowchart TD", 1],
  ["---\ntitle: X\n---\n%%{init: {}}%%\nflowchart TD", 4],
  ["%%{init: {\n 'theme': 'base'\n}}%%\nflowchart TD", 3],
  ["flowchart TD\n%%{init: {}}%%\n  A-->B", 0],
  ["---\nunterminated", 0],
])("sourceLineOffset(%j) is %i", (code, offset) => {
  expect(mod.sourceLineOffset(code)).toBe(offset);
});

test.each([
  ["no comments", "flowchart TD\n  A --> B[oops", 2, 2],
  ["mid-body comment", "flowchart TD\n  A --> B\n  %% note\n  B --> C[oops\n  C --> D", 3, 4],
  ["two comments", "flowchart TD\n  %% one\n  A --> B\n  %% two\n  B --> C[oops", 3, 5],
  ["comment after the error line", "flowchart TD\n  A --> B[oops\n  %% note\n  B --> C", 2, 2],
  ["mid-body directive", "flowchart TD\n  A --> B\n  %%{init: {}}%%\n  B --> C[oops", 4, 4],
  ["blank line before a comment", "flowchart TD\n  A --> B\n\n  %% note\n  B --> C[oops", 3, 5],
  ["directive line right before a comment", "flowchart TD\n  A --> B\n  %%{init: {}}%%\n  %% note\n  B --> C[oops", 3, 5],
  ["blank line not before a comment", "flowchart TD\n  A --> B\n\n  B --> C[oops", 4, 4],
  ["bare %% is kept", "flowchart TD\n  %%\n  A --> B[oops", 3, 3],
  ["leading comment and mid-body comment", "%% top\nflowchart TD\n  %% note\n  A --> B[oops", 2, 4],
  ["line past the end", "flowchart TD", 3, 3],
])("toSourceLine maps %s", (_label, code, line, expected) => {
  expect(mod.toSourceLine(code, line)).toBe(expected);
});

test("maps the reported error line back to the source when front matter precedes the diagram", async () => {
  mermaidMock.parse.mockRejectedValue(Object.assign(new Error("bad"), { hash: { loc: { first_line: 2, first_column: 10 } } }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await mod.renderMermaid("---\ntitle: X\n---\nflowchart TD\n  A --> B[oops")).toEqual({
    ok: false,
    diagnostics: [{ severity: "error", message: "bad", from: { line: 5, column: 10 } }],
  });
});

test("a line-only parse error maps to the source line and makes up no column", async () => {
  mermaidMock.parse.mockRejectedValue(Object.assign(new Error("Parse error on line 3:\nx\nExpecting 'A'"), { hash: { line: 2 } }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await mod.renderMermaid("flowchart TD\n  %% note\n  A --> B\n  B --> C[oops");
  expect(result).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Expecting 'A'", from: { line: 4 } }] });
  expect(result.diagnostics[0].from).not.toHaveProperty("column");
});

test("initializes mermaid with Orca's UI font when the frame sets one", async () => {
  vi.resetModules();
  mermaidMock.initialize.mockReset();
  document.documentElement.style.setProperty("--orca-font-sans", '-apple-system, "Segoe UI", sans-serif');
  try {
    const fresh = await import("./render");
    await fresh.renderMermaid("graph TD; A");
    expect(mermaidMock.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ fontFamily: '-apple-system, "Segoe UI", sans-serif', themeVariables: expect.objectContaining({ fontFamily: '-apple-system, "Segoe UI", sans-serif' }) }),
    );
  } finally {
    document.documentElement.style.removeProperty("--orca-font-sans");
  }
});
