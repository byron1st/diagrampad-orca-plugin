import { beforeEach, expect, test, vi } from "vitest";
import { PALETTES } from "./diagramTheme";
import { FALLBACK_DIAGRAM_FONT } from "./diagramFont";
import { BUSY_MESSAGE, themeStyle, parseErrorSvg, plantumlFontName, RENDER_TIMEOUT_MS, renderPlantuml, SLOW_MESSAGE, withThemeStyle } from "./plantumlRender";

// jsdom sets no --orca-font-sans, so the style uses the fallback font.
const THEME_STYLE = themeStyle(FALLBACK_DIAGRAM_FONT, PALETTES.light);
const DARK_STYLE = themeStyle(FALLBACK_DIAGRAM_FONT, PALETTES.dark);

const render = vi.fn<(lines: string[]) => Promise<string>>();
const load = vi.fn(() => Promise.resolve(render));
vi.mock("./plantumlEngine", () => ({ plantumlEngine: () => load() }));

beforeEach(() => {
  render.mockReset();
  load.mockImplementation(() => Promise.resolve(render));
});

const parse = (svg: string): Document => new DOMParser().parseFromString(svg, "image/svg+xml");

/** The shape of PlantUML's syntax error SVG (header with the line it was given, source, message in red). */
function errorSvg(line: number, message: string): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 413 133" width="413" height="133"><g>',
    '<text fill="#33FF02">PlantUML version $version$</text>',
    `<text fill="#000000">[From textarea (line ${line}) ]</text>`,
    '<text fill="#33FF02">@startuml</text>',
    '<text fill="#33FF02" text-decoration="wavy underline">foo bar baz ((</text>',
    `<text fill="#FF0000"> ${message}</text>`,
    "</g></svg>",
  ].join("");
}

test("inserts the theme style right after the @start line and keeps everything else", () => {
  const { lines, start } = withThemeStyle("' note\n@startuml\nA -> B\n@enduml", "light");
  expect(start).toBe(1);
  expect(lines.slice(0, 2)).toEqual(["' note", "@startuml"]);
  expect(lines.slice(2, 2 + THEME_STYLE.length)).toEqual(THEME_STYLE);
  expect(lines.slice(2 + THEME_STYLE.length)).toEqual(["A -> B", "@enduml"]);
  expect(THEME_STYLE).toContain(`skinparam defaultFontName ${FALLBACK_DIAGRAM_FONT}`);
});

test("the font is Orca's UI font without quotes, and a given font name goes into every font line", () => {
  document.documentElement.style.setProperty("--orca-font-sans", '-apple-system, "Segoe UI", sans-serif');
  try {
    expect(plantumlFontName()).toBe("-apple-system, Segoe UI, sans-serif");
    expect(withThemeStyle("@startuml\nA -> B\n@enduml", "light").lines[1]).toBe("skinparam defaultFontName -apple-system, Segoe UI, sans-serif");
  } finally {
    document.documentElement.style.removeProperty("--orca-font-sans");
  }
  expect(themeStyle("X", PALETTES.light).filter((line) => line.includes("X"))).toEqual(["skinparam defaultFontName X", expect.stringContaining("FontName X;")]);
});

test("maps the reported line back to the source line", () => {
  // Source line 3 is reported after the injected lines.
  expect(parseErrorSvg(parse(errorSvg(3 + THEME_STYLE.length, "Syntax Error? (Assumed diagram type: sequence)")), 0, THEME_STYLE.length)).toEqual({
    severity: "error",
    message: "Syntax Error? (Assumed diagram type: sequence)",
    from: { line: 3 },
  });
  // Lines before the @start line are not shifted.
  expect(parseErrorSvg(parse(errorSvg(1, "Syntax Error?")), 2, THEME_STYLE.length)?.from?.line).toBe(1);
  // A line inside the injected style points at the @start line.
  expect(parseErrorSvg(parse(errorSvg(3, "Syntax Error?")), 0, THEME_STYLE.length)?.from?.line).toBe(1);
});

test("explains that includes are not available", () => {
  expect(parseErrorSvg(parse(errorSvg(2, "cannot include &lt;C4/C4_Context&gt;")), 0, THEME_STYLE.length)?.message).toBe(
    "cannot include <C4/C4_Context> (the PlantUML standard library and file includes are not available)",
  );
});

test("a normal diagram is not an error, even with a label that looks like the error header", () => {
  expect(parseErrorSvg(parse('<svg xmlns="http://www.w3.org/2000/svg"><text>Alice</text></svg>'), 0, THEME_STYLE.length)).toBeNull();
  const label = '<svg xmlns="http://www.w3.org/2000/svg"><text>Alice</text><text>[From textarea (line 2) ]</text><text fill="#FF0000">x</text></svg>';
  expect(parseErrorSvg(parse(label), 0, THEME_STYLE.length)).toBeNull();
});

test("an @start line inside a leading block comment is not the block start", () => {
  const { lines, start } = withThemeStyle("/'\n@startmindmap example\n'/\n@startuml\nA -> B\n@enduml", "light");
  expect(start).toBe(3);
  expect(lines.slice(0, 4)).toEqual(["/'", "@startmindmap example", "'/", "@startuml"]);
  expect(lines[4]).toBe(THEME_STYLE[0]);
});

test("invalid JSON or YAML data and engine crashes are errors without a line, not diagrams", () => {
  const svg = (...texts: string[]) => `<svg xmlns="http://www.w3.org/2000/svg">${texts.map((t) => `<text>${t}</text>`).join("")}</svg>`;
  expect(parseErrorSvg(parse(svg("Your data does not sound like JSON data")), 0, THEME_STYLE.length)).toEqual({ severity: "error", message: "Your data does not sound like JSON data" });
  expect(parseErrorSvg(parse(svg("Your data does not sound like YAML data")), 0, THEME_STYLE.length)).toEqual({ severity: "error", message: "Your data does not sound like YAML data" });
  expect(parseErrorSvg(parse(svg("An error has occurred!", "java.lang.NullPointerException")), 0, THEME_STYLE.length)).toEqual({ severity: "error", message: "PlantUML crashed while drawing this diagram." });
});

test("a diagram whose labels read like those messages is not an error", () => {
  const svg = (...texts: string[]) => `<svg xmlns="http://www.w3.org/2000/svg">${texts.map((t) => `<text>${t}</text>`).join("")}</svg>`;
  expect(parseErrorSvg(parse(svg("An error has occurred", "Alice", "Bob")), 0, THEME_STYLE.length)).toBeNull();
  expect(parseErrorSvg(parse(svg("Your data does not sound like JSON data!")), 0, THEME_STYLE.length)).toBeNull();
});

test("@startuml with a raw-content keyword body gets no style", () => {
  for (const code of ["@startuml\nsalt\n{\n  [OK]\n}\n@enduml", "@startuml\ndigraph G { a -> b }\n@enduml", "@startuml\nditaa\n+--+\n@enduml", "@startuml\nlistopeniconic\n@enduml", "@startuml\nversion\n@enduml", "@startuml\n!define X 1\ndigraph G { a -> b }\n@enduml", "@startuml\nnwdiag {\n  network n { a; }\n}\n@enduml"]) {
    expect(withThemeStyle(code, "light").start).toBe(-1);
  }
});

test("participants named like @startuml commands keep the style", () => {
  expect(withThemeStyle("@startuml\nGraph -> Database : query\n@enduml", "light").start).toBe(0);
  expect(withThemeStyle("@startuml\nVersion --> Release\n@enduml", "light").start).toBe(0);
});

test("a quoted YAML key is data, not a comment", () => {
  expect(withThemeStyle("@startyaml\n'name': app\n@endyaml", "light").start).toBe(0);
});

test("a YAML key named like an @startuml command keeps the style", () => {
  expect(withThemeStyle('@startyaml\nversion: "3"\nservices: {}\n@endyaml', "light").start).toBe(0);
});

test("an empty body gets no style, so the engine reports it", () => {
  for (const code of ["@startuml\n@enduml", "@startuml", "@startmindmap\n' only a comment\n\n@endmindmap"]) {
    expect(withThemeStyle(code, "light")).toMatchObject({ lines: code.split("\n"), start: -1 });
  }
});

// The light style before the palette existed (SPEC-2).
const LIGHT_STYLE_BEFORE = [
  "skinparam defaultFontName F",
  "skinparam defaultFontColor #09090B",
  "skinparam shadowing false",
  "skinparam roundCorner 6",
  "skinparam ArrowColor #6B6B74",
  "skinparam BorderColor #3F3F46",
  "skinparam ParticipantBackgroundColor #FFFFFF",
  "skinparam ParticipantBorderColor #3F3F46",
  "skinparam SequenceLifeLineBorderColor #B4BAC4",
  "skinparam ClassBackgroundColor #FFFFFF",
  "skinparam ActivityBackgroundColor #FFFFFF",
  "skinparam NoteBackgroundColor #FEF9E7",
  "skinparam NoteBorderColor #E8C869",
  "<style>",
  "mindmapDiagram, wbsDiagram {",
  "  node { BackgroundColor #FFFFFF; LineColor #3F3F46 }",
  "  rootNode { BackgroundColor #EEF2FF; LineColor #3355D8 }",
  "}",
  "ganttDiagram {",
  "  task { BackgroundColor #E8EDFF; LineColor #3355D8 }",
  "}",
  "jsonDiagram, yamlDiagram {",
  "  node { FontName F; BackgroundColor #FFFFFF; LineColor #3F3F46 }",
  "  highlight { BackgroundColor #FEF9E7 }",
  "}",
  "</style>",
];

test("the light style is exactly what it was before the palette", () => {
  expect(themeStyle("F", PALETTES.light)).toEqual(LIGHT_STYLE_BEFORE);
});

test("the dark style paints the dark palette, per diagram type, and never with a global element or root style", () => {
  expect(DARK_STYLE).toContain(`skinparam backgroundColor ${PALETTES.dark.paper}`);
  expect(DARK_STYLE).toContain(`skinparam ArrowColor ${PALETTES.dark.edge}`);
  expect(DARK_STYLE).toContain(`skinparam NoteBackgroundColor ${PALETTES.dark.noteBg}`);
  expect(DARK_STYLE).toContain(`  task { BackgroundColor ${PALETTES.dark.series[0].fill}; LineColor ${PALETTES.dark.series[0].stroke} }`);
  expect(DARK_STYLE.join("\n")).toContain("componentDiagram, usecaseDiagram, deploymentDiagram, stateDiagram, objectDiagram {");
  // Actors and the other participant figures otherwise keep PlantUML's near-black lines, which vanish on the dark paper.
  expect(DARK_STYLE).toContain(`  actor, boundary, control, entity, database, queue, collections { BackGroundColor ${PALETTES.dark.paper}; LineColor ${PALETTES.dark.stroke} }`);
  // A global (unindented, not inside a diagram type) element style erases the class and interface icon colors, and a global root LineColor draws a border around a title.
  expect(DARK_STYLE.filter((line) => /^(?:element|root)\s*\{/i.test(line))).toEqual([]);
});

test("a dark request injects the dark style and reports the scheme it drew", async () => {
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>A</text></svg>');
  const result = await renderPlantuml("@startuml\nA -> B\n@enduml", "dark");
  expect(render.mock.calls[0][0]).toEqual(["@startuml", ...DARK_STYLE, "A -> B", "@enduml"]);
  expect(result).toMatchObject({ ok: true, scheme: "dark" });
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>A</text></svg>');
  expect(await renderPlantuml("@startuml\nA -> B\n@enduml", "light")).toMatchObject({ ok: true, scheme: "light" });
});

test("a dark syntax error is reported with the light message and the original source line", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const source = "@startuml\nA -> B\nfoo ((\n@enduml";
  expect(DARK_STYLE.length).not.toBe(THEME_STYLE.length);
  render.mockResolvedValueOnce(errorSvg(3 + THEME_STYLE.length, "Syntax Error?"));
  const light = await renderPlantuml(source, "light");
  render.mockResolvedValueOnce(errorSvg(3 + DARK_STYLE.length, "Syntax Error?"));
  const dark = await renderPlantuml(source, "dark");
  expect(dark).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Syntax Error?", from: { line: 3 } }] });
  expect(dark).toEqual(light);
});

test("a block that cannot take the dark style is drawn light and says so", () => {
  const unthemed = [
    "@startuml\n!theme cerulean\nA -> B\n@enduml",
    "@startuml\nA -> B\n  !THEME plain\n@enduml",
    "@startuml\nsalt\n{\n  [OK]\n}\n@enduml",
    "@startdot\ndigraph G { a -> b }\n@enddot",
  ];
  for (const code of unthemed) expect(withThemeStyle(code, "dark").scheme, code).toBe("light");
  // The !theme blocks still get the (light) style; the raw ones get none.
  expect(withThemeStyle(unthemed[0], "dark").lines).toContain("skinparam ArrowColor #6B6B74");
  expect(withThemeStyle(unthemed[2], "dark")).toMatchObject({ start: -1, injected: 0 });
  // A commented !theme, or one inside a block comment, is not a theme.
  for (const code of ["@startuml\n' !theme cerulean\nA -> B\n@enduml", "@startuml\n/'\n!theme cerulean\n'/\nA -> B\n@enduml"]) {
    expect(withThemeStyle(code, "dark"), code).toMatchObject({ scheme: "dark", injected: DARK_STYLE.length });
  }
});

test("a !theme block renders light and reports it when dark is requested", async () => {
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>A</text></svg>');
  const result = await renderPlantuml("@startuml\n!theme cerulean\nA -> B\n@enduml", "dark");
  expect(result).toMatchObject({ ok: true, scheme: "light" });
  expect(render.mock.calls[0][0]).toContain("skinparam ArrowColor #6B6B74");
});

// SPEC-6 / AC-6
test("a light request after a dark one does not replace it, and each is drawn in its own scheme", async () => {
  let finishDark: ((svg: string) => void) | undefined;
  render.mockImplementationOnce(() => new Promise<string>((resolve) => (finishDark = resolve)));
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>light</text></svg>');
  const dark = renderPlantuml("@startuml\nA -> B : dark\n@enduml", "dark");
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  const waitingDark = renderPlantuml("@startuml\nA -> B : dark waiting\n@enduml", "dark");
  const light = renderPlantuml("@startuml\nA -> B : light\n@enduml", "light");
  finishDark?.('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>dark</text></svg>');
  expect(await dark).toMatchObject({ ok: true, scheme: "dark" });
  expect(await waitingDark).toMatchObject({ ok: true, scheme: "dark" });
  expect(await light).toMatchObject({ ok: true, scheme: "light" });
  // Both of the waiting requests reached the engine, each with its own style.
  expect(render).toHaveBeenCalledTimes(3);
  expect(render.mock.calls[1][0]).toContain(`skinparam backgroundColor ${PALETTES.dark.paper}`);
  expect(render.mock.calls[2][0]).not.toContain(`skinparam backgroundColor ${PALETTES.dark.paper}`);
});

test("a slow engine call times out; the next render waits for it instead of queueing behind it", async () => {
  // A fresh module, so the slow call stays out of the other tests.
  vi.resetModules();
  const { renderPlantuml } = await import("./plantumlRender");
  vi.useFakeTimers();
  try {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let finishSlow: (svg: string) => void = () => {};
    render.mockImplementationOnce(() => new Promise<string>((resolve) => (finishSlow = resolve)));
    const slow = renderPlantuml("@startuml\nA -> B\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect(await slow).toEqual({ ok: false, diagnostics: [{ severity: "error", message: SLOW_MESSAGE }] });

    // While the slow call still runs, the next render does not reach the engine.
    render.mockClear();
    render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>next</text></svg>');
    const next = renderPlantuml("@startuml\nA -> B : next\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(1000);
    expect(render).not.toHaveBeenCalled();
    // Once it finishes, the waiting render runs.
    finishSlow('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>late</text></svg>');
    expect((await next).ok).toBe(true);
    expect(render).toHaveBeenCalledTimes(1);

    // A call that never finishes makes the waiting render time out too, without calling the engine.
    render.mockClear();
    render.mockImplementationOnce(() => new Promise<string>(() => {}));
    const hung = renderPlantuml("@startuml\nA -> B : hung\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect((await hung).ok).toBe(false);
    const waiting = renderPlantuml("@startuml\nA -> B : waiting\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect(await waiting).toEqual({ ok: false, diagnostics: [{ severity: "error", message: BUSY_MESSAGE }] });
    expect(render).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("a failed render does not block the next one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  load.mockRejectedValueOnce(new Error("chunk failed"));
  expect((await renderPlantuml("@startuml\nA -> B\n@enduml", "light")).ok).toBe(false);
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>next</text></svg>');
  expect((await renderPlantuml("@startuml\nA -> B\n@enduml", "light")).ok).toBe(true);
});

test("a render replaced while it waits is skipped; renders run one at a time", async () => {
  let finish: ((svg: string) => void) | undefined;
  render.mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)));
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>latest</text></svg>');
  const first = renderPlantuml("@startuml\nA -> B : first\n@enduml", "light");
  // The first render is running; the next two wait behind it and the middle one is replaced before its turn.
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  const middle = renderPlantuml("@startuml\nA -> B : middle\n@enduml", "light");
  const last = renderPlantuml("@startuml\nA -> B : last\n@enduml", "light");
  finish?.('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>first</text></svg>');
  expect((await first).ok).toBe(true);
  // The replaced request is not rendered and answers with the newest result.
  expect(await middle).toEqual(await last);
  expect((await last).ok).toBe(true);
  expect(render).toHaveBeenCalledTimes(2);
  expect(render.mock.calls[1][0]).toContain("A -> B : last");
});

test("raw-content blocks (dot, ditaa, …) get no style and keep their error lines", () => {
  const dot = "@startdot\ndigraph G { a -> b }\n@enddot";
  expect(withThemeStyle(dot, "light")).toEqual({ lines: dot.split("\n"), start: -1, injected: 0, keyword: "dot", scheme: "light" });
  expect(parseErrorSvg(parse(errorSvg(2, "Syntax Error?")), -1, 0)?.from?.line).toBe(2);
});

test("renders sanitized SVG with the theme style", async () => {
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><a href="https://x.test"><text>A</text></a></svg>');
  const result = await renderPlantuml("@startuml\nA -> B\n@enduml", "light");
  expect(render.mock.calls[0][0]).toEqual(["@startuml", ...THEME_STYLE, "A -> B", "@enduml"]);
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.scheme).toBe("light");
    expect(result.svg).not.toContain("https://x.test");
    // The role follows the @start keyword, which stays the same while the body is edited.
    expect(result.svg).toMatch(/^<svg [^>]*aria-roledescription="plantuml-uml"/);
  }
});

test("returns and logs syntax errors with the source line", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  render.mockResolvedValue(errorSvg(3 + THEME_STYLE.length, "Syntax Error?"));
  expect(await renderPlantuml("@startuml\nA -> B\nfoo ((\n@enduml", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Syntax Error?", from: { line: 3 } }] });
  expect(log).toHaveBeenCalledWith("PlantUML render failed", "Syntax Error?");
});

test("reports engine failures and load failures", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  render.mockRejectedValue(new Error("Diagram too large"));
  expect(await renderPlantuml("@startuml\n@enduml", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Diagram too large" }] });
  render.mockRejectedValue(new Error("java.lang.RuntimeException: emoji.js is not available"));
  expect(await renderPlantuml("@startuml\n@enduml", "light")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "emoji.js is not available" }] });
  load.mockRejectedValue(new Error("chunk failed"));
  const result = await renderPlantuml("@startuml\n@enduml", "light");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.diagnostics[0].message).toMatch(/failed to load/);
  expect(log).toHaveBeenCalledTimes(3);
});

test("a successful render carries no diagnostics and a failed one carries exactly one error without a column", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render.mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>A</text></svg>');
  const ok = await renderPlantuml("@startuml\nA -> B\n@enduml", "light");
  expect(ok.diagnostics).toEqual([]);
  render.mockResolvedValue(errorSvg(2 + THEME_STYLE.length, "Syntax Error?"));
  const failed = await renderPlantuml("@startuml\nfoo ((\n@enduml", "light");
  expect(failed.ok).toBe(false);
  expect(failed.diagnostics).toHaveLength(1);
  expect(failed.diagnostics[0].severity).toBe("error");
  // PlantUML reports lines only: no column (or range end) is made up.
  expect(failed.diagnostics[0].from).toEqual({ line: 2 });
  expect(failed.diagnostics[0].to).toBeUndefined();
});
