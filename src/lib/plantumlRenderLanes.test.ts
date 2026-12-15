import { beforeEach, expect, test, vi } from "vitest";
import { FALLBACK_DIAGRAM_FONT } from "./diagramFont";
import { PALETTES } from "./diagramTheme";
import { BUSY_MESSAGE, parseErrorSvg, RENDER_TIMEOUT_MS, SLOW_MESSAGE, themeStyle, withThemeStyle } from "./plantumlRender";

// jsdom sets no --orca-font-sans, so the style uses the fallback font.
const LIGHT_STYLE = themeStyle(FALLBACK_DIAGRAM_FONT, PALETTES.light);
const DARK_STYLE = themeStyle(FALLBACK_DIAGRAM_FONT, PALETTES.dark);
const DARK_PAPER = `skinparam backgroundColor ${PALETTES.dark.paper}`;

const render = vi.fn<(lines: string[]) => Promise<string>>();
vi.mock("./plantumlEngine", () => ({ plantumlEngine: () => Promise.resolve(render) }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render.mockReset();
});

const OK = (label: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>${label}</text></svg>`;

/** The shape of PlantUML's syntax error SVG: the line it was given, then the message in red. */
function errorSvg(line: number, message: string): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 413 133" width="413" height="133"><g>',
    '<text fill="#33FF02">PlantUML version $version$</text>',
    `<text fill="#000000">[From textarea (line ${line}) ]</text>`,
    `<text fill="#FF0000"> ${message}</text>`,
    "</g></svg>",
  ].join("");
}

const isDark = (lines: string[]): boolean => lines.includes(DARK_PAPER);

/** A fresh module, so a timed-out call of one test cannot hold up the next. */
async function freshRenderer(): Promise<typeof import("./plantumlRender").renderPlantuml> {
  vi.resetModules();
  return (await import("./plantumlRender")).renderPlantuml;
}

test("the light and dark styles are not the same length, so the injected count matters", () => {
  expect(DARK_STYLE.length).toBeGreaterThan(LIGHT_STYLE.length);
});

test.each(["uml", "mindmap", "wbs", "gantt", "json", "yaml"])("@start%s gets its scheme's style after the start line and reports how many lines that was", (keyword) => {
  const body = keyword === "json" ? '{"a": 1}' : keyword === "yaml" ? "a: 1" : "A -> B";
  const source = ["' leading comment", `@start${keyword}`, body, `@end${keyword}`].join("\n");
  for (const [scheme, style] of [["light", LIGHT_STYLE], ["dark", DARK_STYLE]] as const) {
    const result = withThemeStyle(source, scheme);
    expect(result, `${keyword} ${scheme}`).toMatchObject({ start: 1, injected: style.length, keyword, scheme });
    expect(result.lines).toEqual(["' leading comment", `@start${keyword}`, ...style, body, `@end${keyword}`]);
  }
});

test("a source with CRLF line breaks is injected and counted line by line", () => {
  const result = withThemeStyle("@startuml\r\nA -> B\r\n@enduml", "dark");
  expect(result.lines).toEqual(["@startuml", ...DARK_STYLE, "A -> B", "@enduml"]);
  expect(result.injected).toBe(DARK_STYLE.length);
});

// Error line mapping, for both schemes. PlantUML counts the lines it was given, so the style shifts everything after it.
const COMMENTED = "' c\n\n@startuml\nA -> B\nfoo ((\n@enduml";

test.each([
  ["light", LIGHT_STYLE],
  ["dark", DARK_STYLE],
] as const)("a %s syntax error after a leading comment maps back to its source line", async (scheme, style) => {
  render.mockResolvedValueOnce(errorSvg(5 + style.length, "Syntax Error?"));
  expect(await (await freshRenderer())(COMMENTED, scheme)).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Syntax Error?", from: { line: 5 } }] });
});

test.each([
  ["light", LIGHT_STYLE],
  ["dark", DARK_STYLE],
] as const)("%s: an error on the start line, inside the style or on the first body line maps to the start line or the first body line", async (scheme, style) => {
  const renderPlantuml = await freshRenderer();
  // Start line (line 3); first and last line of the injected style (lines 4 and 3 + style.length); first body line (line 4 in the source).
  const cases: [number, number][] = [
    [3, 3],
    [4, 3],
    [3 + style.length, 3],
    [4 + style.length, 4],
  ];
  for (const [reported, expected] of cases) {
    render.mockResolvedValueOnce(errorSvg(reported, "Syntax Error?"));
    const result = await renderPlantuml(COMMENTED, scheme);
    expect(result.ok ? null : result.diagnostics[0].from?.line, `reported line ${reported}`).toBe(expected);
  }
});

test("parseErrorSvg maps by the number of lines it is given, not by a fixed style length", () => {
  const doc = new DOMParser().parseFromString(errorSvg(10, "Syntax Error?"), "image/svg+xml");
  expect(parseErrorSvg(doc, 0, 3)?.from?.line).toBe(7);
  expect(parseErrorSvg(doc, 0, 30)?.from?.line).toBe(1);
  expect(parseErrorSvg(doc, 0, 0)?.from?.line).toBe(10);
  // Nothing was injected: the reported line is the source line.
  expect(parseErrorSvg(doc, -1, 0)?.from?.line).toBe(10);
});

// SPEC-5 at the renderer: what reaches the engine and what the result says.
test.each([
  ["a salt body", "@startuml\nsalt\n{\n  [OK]\n}\n@enduml"],
  ["@startsalt", "@startsalt\n{\n  [OK]\n}\n@endsalt"],
  ["@startdot", "@startdot\ndigraph G { a -> b }\n@enddot"],
  ["@startditaa", "@startditaa\n+--+\n|  |\n+--+\n@endditaa"],
  ["@startmath", "@startmath\nx^2\n@endmath"],
])("a dark request for %s reaches the engine as written and is reported light", async (_label, code) => {
  render.mockResolvedValue(OK("raw"));
  const result = await (await freshRenderer())(code, "dark");
  expect(result).toMatchObject({ ok: true, scheme: "light" });
  expect(render.mock.calls[0][0]).toEqual(code.split("\n"));
});

test.each([
  ["a !theme line", "@startuml\n!theme cerulean\nA -> B\n@enduml"],
  ["a !theme line after the first body line", "@startuml\nA -> B\n!theme cerulean\nB -> C\n@enduml"],
  ["a !theme line with a trailing comment", "@startuml\n!theme cerulean ' blue\nA -> B\n@enduml"],
  ["a !theme line in a mindmap", "@startmindmap\n!theme cerulean\n* root\n@endmindmap"],
  ["a !theme line after a block comment that ended", "@startuml\n/' note '/\n!theme plain\nA -> B\n@enduml"],
])("a dark request with %s is drawn with the light style and reported light", async (_label, code) => {
  render.mockResolvedValue(OK("themed"));
  const result = await (await freshRenderer())(code, "dark");
  expect(result).toMatchObject({ ok: true, scheme: "light" });
  expect(isDark(render.mock.calls[0][0])).toBe(false);
  expect(render.mock.calls[0][0]).toContain(`skinparam ArrowColor ${PALETTES.light.edge}`);
});

test.each([
  ["a ' comment", "@startuml\n' !theme cerulean\nA -> B\n@enduml"],
  ["an indented ' comment", "@startuml\n  ' !theme cerulean\nA -> B\n@enduml"],
  ["a /' block comment", "@startuml\n/'\n!theme cerulean\n'/\nA -> B\n@enduml"],
  ["a one-line block comment", "@startuml\n/' !theme cerulean '/\nA -> B\n@enduml"],
  ["a longer directive name", "@startuml\n!themes cerulean\nA -> B\n@enduml"],
  ["a participant that is named theme", "@startuml\nparticipant theme\ntheme -> A\n@enduml"],
])("a dark request with %s is not a theme and stays dark", async (_label, code) => {
  render.mockResolvedValue(OK("dark"));
  const result = await (await freshRenderer())(code, "dark");
  expect(result).toMatchObject({ ok: true, scheme: "dark" });
  expect(isDark(render.mock.calls[0][0])).toBe(true);
});

test("a light request is light whatever the block has", async () => {
  render.mockResolvedValue(OK("light"));
  const renderPlantuml = await freshRenderer();
  for (const code of ["@startuml\n!theme cerulean\nA -> B\n@enduml", "@startdot\ndigraph G { a -> b }\n@enddot", "@startuml\nA -> B\n@enduml"]) {
    expect(await renderPlantuml(code, "light"), code).toMatchObject({ ok: true, scheme: "light" });
  }
});

// SPEC-6 / AC-6: the lanes are per scheme, the engine and the slow call are shared.
test("a request replaced in one lane answers with that lane's newest result, not the other lane's", async () => {
  const renderPlantuml = await freshRenderer();
  let finishRunning: ((svg: string) => void) | undefined;
  render.mockImplementationOnce(() => new Promise<string>((resolve) => (finishRunning = resolve)));
  render.mockImplementation(async (lines) => OK(isDark(lines) ? "dark" : "light"));
  const running = renderPlantuml("@startuml\nA -> B : running\n@enduml", "light");
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  // In line: a dark request, a light one, then a newer dark one that replaces the first.
  const replaced = renderPlantuml("@startuml\nA -> B : old dark\n@enduml", "dark");
  const light = renderPlantuml("@startuml\nA -> B : light\n@enduml", "light");
  const newest = renderPlantuml("@startuml\nA -> B : new dark\n@enduml", "dark");
  finishRunning?.(OK("light"));
  await running;
  const [replacedResult, lightResult, newestResult] = await Promise.all([replaced, light, newest]);
  expect(replacedResult).toEqual(newestResult);
  expect(newestResult).toMatchObject({ ok: true, scheme: "dark" });
  expect(lightResult).toMatchObject({ ok: true, scheme: "light" });
  // The replaced request never reached the engine; the light one and the newest dark one did, each in its own style.
  const sent = render.mock.calls.map(([lines]) => lines.find((line) => line.startsWith("A -> B")));
  expect(sent).toEqual(["A -> B : running", "A -> B : light", "A -> B : new dark"]);
  expect(isDark(render.mock.calls[1][0])).toBe(false);
  expect(isDark(render.mock.calls[2][0])).toBe(true);
});

test("a call that timed out in the dark lane holds back a light request until it finishes, then the light one renders light", async () => {
  const renderPlantuml = await freshRenderer();
  vi.useFakeTimers();
  try {
    let finishSlow: (svg: string) => void = () => {};
    render.mockImplementationOnce(() => new Promise<string>((resolve) => (finishSlow = resolve)));
    const slow = renderPlantuml("@startuml\nA -> B : slow\n@enduml", "dark");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect(await slow).toEqual({ ok: false, diagnostics: [{ severity: "error", message: SLOW_MESSAGE }] });

    render.mockImplementation(async (lines) => OK(isDark(lines) ? "dark" : "light"));
    const light = renderPlantuml("@startuml\nA -> B : light\n@enduml", "light");
    const dark = renderPlantuml("@startuml\nA -> B : dark\n@enduml", "dark");
    await vi.advanceTimersByTimeAsync(1000);
    // Both wait for the engine, which still runs the slow call.
    expect(render).toHaveBeenCalledTimes(1);
    finishSlow(OK("late"));
    expect(await light).toMatchObject({ ok: true, scheme: "light" });
    expect(await dark).toMatchObject({ ok: true, scheme: "dark" });
    expect(render).toHaveBeenCalledTimes(3);
    expect(isDark(render.mock.calls[1][0])).toBe(false);
    expect(isDark(render.mock.calls[2][0])).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("when the slow call never finishes, requests of both schemes time out on it one after the other and the engine is not called", async () => {
  const renderPlantuml = await freshRenderer();
  vi.useFakeTimers();
  try {
    render.mockImplementationOnce(() => new Promise<string>(() => {}));
    const slow = renderPlantuml("@startuml\nA -> B : slow\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect((await slow).ok).toBe(false);

    const busy = { ok: false, diagnostics: [{ severity: "error", message: BUSY_MESSAGE }] };
    const dark = renderPlantuml("@startuml\nA -> B : dark\n@enduml", "dark");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect(await dark).toEqual(busy);
    const light = renderPlantuml("@startuml\nA -> B : light\n@enduml", "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect(await light).toEqual(busy);
    expect(render).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("an engine failure in one lane is that request's error only, and a request of the other lane reaches the engine at once", async () => {
  const renderPlantuml = await freshRenderer();
  render.mockRejectedValueOnce(new Error("java.lang.IllegalStateException: boom"));
  render.mockImplementation(async (lines) => OK(isDark(lines) ? "dark" : "light"));
  const failed = await renderPlantuml("@startuml\nA -> B\n@enduml", "dark");
  expect(failed).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "boom" }] });
  expect(await renderPlantuml("@startuml\nA -> B\n@enduml", "light")).toMatchObject({ ok: true, scheme: "light" });
  expect(await renderPlantuml("@startuml\nA -> B\n@enduml", "dark")).toMatchObject({ ok: true, scheme: "dark" });
  expect(render).toHaveBeenCalledTimes(3);
});

test("an error in a dark request that was drawn light for its !theme is mapped by the light style's length", async () => {
  const source = "@startuml\n!theme cerulean\nfoo ((\n@enduml";
  expect(LIGHT_STYLE.length).not.toBe(DARK_STYLE.length);
  render.mockResolvedValueOnce(errorSvg(3 + LIGHT_STYLE.length, "Syntax Error?"));
  expect(await (await freshRenderer())(source, "dark")).toEqual({ ok: false, diagnostics: [{ severity: "error", message: "Syntax Error?", from: { line: 3 } }] });
});

// A one-off render (an export, a redraw) shares the engine queue but not the lanes: each gets its own source's result.
const labelOf = (lines: string[]): string => lines.find((line) => line.startsWith("A -> B")) ?? "";
const source = (label: string): string => `@startuml\nA -> B : ${label}\n@enduml`;
const svgOf = (outcome: { ok: boolean }): string => ("svg" in outcome ? String(outcome.svg) : "");

/** Holds the engine on a first request, so what follows waits in line. */
async function busyEngine(): Promise<{ renderPlantuml: Awaited<ReturnType<typeof freshRenderer>>; release: () => Promise<void> }> {
  const renderPlantuml = await freshRenderer();
  let finish: (svg: string) => void = () => {};
  render.mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)));
  render.mockImplementation(async (lines) => OK(labelOf(lines)));
  const running = renderPlantuml(source("running"), "light");
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  return {
    renderPlantuml,
    release: async () => {
      finish(OK("running"));
      await running;
    },
  };
}

test("a one-off request is not replaced by a later request of its lane, and each gets its own source's result", async () => {
  const { renderPlantuml, release } = await busyEngine();
  const once = renderPlantuml(source("once"), "light", { oneOff: true });
  const later = renderPlantuml(source("later"), "light");
  await release();
  expect(svgOf(await once)).toContain("A -&gt; B : once");
  expect(svgOf(await later)).toContain("A -&gt; B : later");
  expect(render.mock.calls.map(([lines]) => labelOf(lines))).toEqual(["A -> B : running", "A -> B : once", "A -> B : later"]);
});

test("a one-off request does not replace a pending request of its lane", async () => {
  const { renderPlantuml, release } = await busyEngine();
  const pending = renderPlantuml(source("pending"), "light");
  const once = renderPlantuml(source("once"), "light", { oneOff: true });
  await release();
  expect(svgOf(await pending)).toContain("A -&gt; B : pending");
  expect(svgOf(await once)).toContain("A -&gt; B : once");
  expect(render.mock.calls.map(([lines]) => labelOf(lines))).toEqual(["A -> B : running", "A -> B : pending", "A -> B : once"]);
});

test("a request replaced in a lane resolves with the lane's newest result, never a one-off's", async () => {
  const { renderPlantuml, release } = await busyEngine();
  const replaced = renderPlantuml(source("replaced"), "light");
  const once = renderPlantuml(source("once"), "light", { oneOff: true });
  const newest = renderPlantuml(source("newest"), "light");
  await release();
  expect(svgOf(await replaced)).toContain("A -&gt; B : newest");
  expect(svgOf(await newest)).toContain("A -&gt; B : newest");
  expect(svgOf(await once)).toContain("A -&gt; B : once");
  expect(render.mock.calls.map(([lines]) => labelOf(lines))).toEqual(["A -> B : running", "A -> B : once", "A -> B : newest"]);
});

test("a one-off request waits for a timed-out call like any other, and its failure is its own", async () => {
  const renderPlantuml = await freshRenderer();
  vi.useFakeTimers();
  try {
    let finishSlow: (svg: string) => void = () => {};
    render.mockImplementationOnce(() => new Promise<string>((resolve) => (finishSlow = resolve)));
    const slow = renderPlantuml(source("slow"), "light");
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS);
    expect((await slow).ok).toBe(false);
    render.mockImplementation(async (lines) => OK(labelOf(lines)));
    const once = renderPlantuml(source("once"), "light", { oneOff: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(render).toHaveBeenCalledTimes(1);
    finishSlow(OK("late"));
    expect(svgOf(await once)).toContain("A -&gt; B : once");
  } finally {
    vi.useRealTimers();
  }
});
