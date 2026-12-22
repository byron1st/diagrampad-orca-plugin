import { plantumlEngine } from "./plantumlEngine";
import { diagramFontFamily, loadDiagramFont } from "./diagramFont";
import { PALETTES, RADIUS, type DiagramPalette, type DiagramScheme } from "./diagramTheme";
import { commentTracker, sourceLines, startLine } from "./plantumlType";
import { sanitizeSvg } from "./sanitizeSvg";
import type { Diagnostic, RenderOptions, RenderOutcome } from "./syntax";

/** The diagram font as a PlantUML font name: the CSS family list without quotes, which skinparam would keep literally. */
export function plantumlFontName(): string {
  return diagramFontFamily().replace(/["']/g, "");
}

/**
 * The DiagramPad look (colors from the palette) in `fontName`, which the page can measure, so the engine sizes text in the
 * font it paints. It goes right after the @start line, so the author's skinparam, <style> and !theme come later and win.
 * The dark palette adds a background and per-diagram-type styles: skinparam alone leaves component, use case and state
 * boxes light, and a global `element` or `root { LineColor }` style would drop the class and interface icon colors and
 * draw a border around a title.
 */
export const themeStyle = (fontName: string, p: DiagramPalette): string[] => {
  const dark = p.scheme === "dark";
  const [blue] = p.series;
  return [
    `skinparam defaultFontName ${fontName}`,
    `skinparam defaultFontColor ${p.text}`,
    "skinparam shadowing false",
    `skinparam roundCorner ${RADIUS}`,
    ...(dark ? [`skinparam backgroundColor ${p.paper}`, `skinparam SequenceLifeLineBackgroundColor ${p.paper}`] : []),
    `skinparam ArrowColor ${p.edge}`,
    `skinparam BorderColor ${p.stroke}`,
    `skinparam ParticipantBackgroundColor ${p.paper}`,
    `skinparam ParticipantBorderColor ${p.stroke}`,
    `skinparam SequenceLifeLineBorderColor ${p.lifeline}`,
    `skinparam ClassBackgroundColor ${p.paper}`,
    `skinparam ActivityBackgroundColor ${p.paper}`,
    `skinparam NoteBackgroundColor ${p.noteBg}`,
    `skinparam NoteBorderColor ${p.noteLine}`,
    "<style>",
    "mindmapDiagram, wbsDiagram {",
    `  node { BackgroundColor ${p.paper}; LineColor ${p.stroke} }`,
    `  rootNode { BackgroundColor ${p.accent.fill}; LineColor ${p.accent.stroke} }`,
    "}",
    "ganttDiagram {",
    `  task { BackgroundColor ${blue.fill}; LineColor ${blue.stroke} }`,
    "}",
    "jsonDiagram, yamlDiagram {",
    `  node { FontName ${fontName}; BackgroundColor ${p.paper}; LineColor ${p.stroke} }`,
    `  highlight { BackgroundColor ${p.noteBg} }`,
    "}",
    ...(dark ? darkStyle(p) : []),
    "</style>",
  ];
};

/** The <style> blocks only the dark palette needs, each scoped to the diagram types that have the element. */
const darkStyle = (p: DiagramPalette): string[] => [
  "componentDiagram, usecaseDiagram, deploymentDiagram, stateDiagram, objectDiagram {",
  `  element { BackGroundColor ${p.paper}; LineColor ${p.stroke}; FontColor ${p.text} }`,
  "}",
  // Participants drawn as a figure instead of a box (skinparam Participant* covers only the box).
  "sequenceDiagram {",
  `  actor, boundary, control, entity, database, queue, collections { BackGroundColor ${p.paper}; LineColor ${p.stroke} }`,
  "}",
  "activityDiagram, stateDiagram {",
  `  circle { BackGroundColor ${p.text}; LineColor ${p.text} }`,
  "}",
  `group { BackGroundColor ${p.groupBg}; LineColor ${p.groupLine} }`,
  `groupHeader { BackGroundColor ${p.labelBg}; FontColor ${p.text} }`,
  // The C/I letter on a class or interface icon sits on its light spot color.
  `spot { FontColor ${p.onStrong} }`,
  `legend { BackGroundColor ${p.labelBg}; FontColor ${p.text} }`,
  "jsonDiagram, yamlDiagram {",
  `  node { FontColor ${p.text} }`,
  `  highlight { FontColor ${p.text} }`,
  "}",
];

// Blocks that take skinparam and <style>. Others (dot, ditaa, regex, ebnf, creole, math, …) read their body as raw
// content, where the style lines would break or show up in the diagram, so they keep PlantUML's own look.
const STYLED = new Set(["uml", "mindmap", "wbs", "gantt", "json", "yaml"]);

// A first @startuml body line that switches to a raw-content or special diagram: the command alone (with options for
// ditaa), or a graph/nwdiag block opener. `Graph -> Database` or `Version --> Release` are ordinary diagram lines.
const RAW_BODY =
  /^\s*(?:(?:salt|ditaa|math|latex|version|license|listfonts|listopeniconic|listsprites?|stdlib)\b(?!.*(?:-+>|<-+|:))|(?:strict\s+)?(?:di)?graph\b[^:]*\{|nwdiag\s*\{)/i;

const THEME_DIRECTIVE = /^\s*!theme\b/i;

/** The source lines with the theme style after the start line (see startLineIndex; styled blocks only), that line's 0-based
 * index (-1 when nothing was injected), how many lines were injected, and the scheme the style is for.
 * A block that picks its own `!theme` cannot take the dark style, so it is styled light even when dark was asked for. */
export function withThemeStyle(
  code: string,
  scheme: DiagramScheme,
  fontName: string = plantumlFontName(),
): { lines: string[]; start: number; injected: number; keyword: string | null; scheme: DiagramScheme } {
  const lines = sourceLines(code);
  const { index: start, keyword } = startLine(lines);
  const unstyled = { lines, start: -1, injected: 0, keyword, scheme: "light" } as const;
  if (keyword === null || !STYLED.has(keyword)) return unstyled;
  // An empty body must reach the engine as is, so it reports "Empty description" instead of drawing a blank diagram.
  // JSON and YAML bodies are data, so a line like 'name': app is not a ' comment there.
  const isComment = keyword === "json" || keyword === "yaml" ? (line: string) => line.trim() === "" : commentTracker();
  const first = lines.slice(start + 1).find((line) => !isComment(line) && !line.trim().startsWith("!"));
  if (first === undefined || /^\s*@end/i.test(first)) return unstyled;
  // Inside @startuml, these keywords on the first body line (after preprocessor lines) switch to a raw-content or
  // special diagram (like @startsalt …), which the style lines would break. Other blocks' bodies are data (a YAML
  // `version:` key is not a command).
  if (keyword === "uml" && RAW_BODY.test(first)) {
    return unstyled;
  }
  const notComment = commentTracker();
  const drawn = scheme === "dark" && lines.slice(start + 1).some((line) => !notComment(line) && THEME_DIRECTIVE.test(line)) ? "light" : scheme;
  const style = themeStyle(fontName, PALETTES[drawn]);
  return { lines: [...lines.slice(0, start + 1), ...style, ...lines.slice(start + 1)], start, injected: style.length, keyword, scheme: drawn };
}

const ERROR_MARKER = /^\[From .*\(line (\d+)\)\s*\]$/;

/**
 * PlantUML draws syntax errors as an SVG: a "PlantUML version …" banner, a "[From … (line N) ]" header (N counts the
 * lines it was given), the source, then the message in red. Returns the error and its source line, or null for a
 * normal diagram. `start` is the @start line's index when the theme style (`injected` lines) was put after it, else -1.
 */
export function parseErrorSvg(doc: Document, start: number, injected: number): Diagnostic | null {
  const texts = [...doc.querySelectorAll("text")];
  // Invalid @startjson/@startyaml data and engine crashes are drawn as ordinary SVGs with no line.
  const first = texts[0]?.textContent?.trim() ?? "";
  if (texts.length === 1 && /^Your data does not sound like \w+ data$/.test(first)) return { severity: "error", message: first };
  if (/^An error has occurred(?:!| : )/.test(first) && texts.some((text) => /^java\.|has crashed/.test(text.textContent?.trim() ?? ""))) {
    return { severity: "error", message: "PlantUML crashed while drawing this diagram." };
  }
  // The banner comes first, so a diagram label that looks like the header is not mistaken for an error.
  if (!texts[0]?.textContent?.startsWith("PlantUML version")) return null;
  const markerIndex = texts.findIndex((text) => ERROR_MARKER.test(text.textContent?.trim() ?? ""));
  if (markerIndex < 0) return null;
  const reported = Number(ERROR_MARKER.exec(texts[markerIndex].textContent?.trim() ?? "")?.[1]);
  const message =
    texts
      .slice(markerIndex + 1)
      .filter((text) => text.getAttribute("fill")?.toUpperCase() === "#FF0000")
      .map((text) => text.textContent?.trim() ?? "")
      .filter(Boolean)
      .join(" ") || "PlantUML syntax error";
  const hint = /^cannot include\b/i.test(message) ? " (the PlantUML standard library and file includes are not available)" : "";
  // Lines after the @start line were shifted by the injected style; one inside the style points at the @start line.
  const line = start < 0 || reported < start + 2 ? reported : Math.max(start + 1, reported - injected);
  return { severity: "error", message: message + hint, from: { line } };
}

/** An engine call that takes longer is reported as an error so the queue moves on. */
export const RENDER_TIMEOUT_MS = 20_000;

export const SLOW_MESSAGE =
  "PlantUML is taking too long with this diagram. Your edits are kept; edit the source to try again, or save and reload if it keeps happening.";
export const BUSY_MESSAGE =
  "PlantUML is still busy with an earlier diagram that took too long. Your edits are kept; edit the source to try again, or save and reload if it keeps happening.";
// An engine call that timed out but is still running. The engine runs calls one at a time, so a new call would only
// queue behind it; the next render waits for it here instead, so only the newest source reaches the engine.
let slowCall: Promise<unknown> | null = null;
let previousRender: Promise<unknown> = Promise.resolve();

/** One scheme's queue position: its newest request and that request's result. */
type Lane = { latestRequest: number; latestResult: Promise<RenderOutcome> };
const newLane = (): Lane => ({ latestRequest: 0, latestResult: Promise.resolve({ ok: false, diagnostics: [{ severity: "error", message: "" }] }) });
const lanes: Record<DiagramScheme, Lane> = { light: newLane(), dark: newLane() };

/**
 * Renders one at a time, so slow diagrams do not build a backlog in the engine's queue while the user types. Two kinds of
 * caller share the engine and `slowCall`:
 * - The live preview (the default). A request that a newer one of the same scheme replaced while it waited is not
 *   rendered; it resolves with that lane's newest result, which may be for another source, so the caller must drop
 *   results of stale requests (useDiagramRender does). Each scheme has its own lane, so a request for one never replaces
 *   a request for the other.
 * - A one-off render (`options.oneOff`: an export, a redraw of an earlier source). It waits in the same queue, so the
 *   engine stays serial, but it is never replaced, never replaces a lane request and does not touch its lane: it always
 *   resolves with the result for its own source.
 */
export function renderPlantuml(code: string, scheme: DiagramScheme, options?: RenderOptions): Promise<RenderOutcome> {
  if (options?.oneOff) {
    const once = previousRender.then(() => renderNow(code, scheme, () => true));
    previousRender = once.catch(() => undefined);
    // Never replaced, so renderNow always has an outcome; the fallback only satisfies the type.
    return once.then((outcome) => outcome ?? { ok: false, diagnostics: [{ severity: "error", message: "The PlantUML render was skipped." }] });
  }
  const lane = lanes[scheme];
  const request = ++lane.latestRequest;
  const isCurrent = () => request === lane.latestRequest;
  const run = previousRender.then(() => (isCurrent() ? renderNow(code, scheme, isCurrent) : null));
  // A failed render must not stop the ones queued behind it.
  previousRender = run.catch(() => undefined);
  // Read when this request settles, so a replaced one gets the newest result (which never waits for this one).
  const result = run.then((outcome) => outcome ?? lane.latestResult);
  lane.latestResult = result;
  return result;
}

/** Settles with `promise`, or rejects with `message` after RENDER_TIMEOUT_MS. */
function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), RENDER_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Calls the engine once any earlier timed-out call has finished; both waits are timed (the download is not). Returns
 * the SVG and how long the engine itself took, not counting that wait, or null when a newer request replaced this one
 * meanwhile (so only the newest source reaches the engine).
 */
async function callEngine(
  render: (lines: string[]) => Promise<string>,
  lines: string[],
  isCurrent: () => boolean,
): Promise<{ svg: string; ms: number } | null> {
  if (slowCall) await withTimeout(slowCall, BUSY_MESSAGE);
  if (!isCurrent()) return null;
  const startedAt = performance.now();
  const call = render(lines);
  try {
    const svg = await withTimeout(call, SLOW_MESSAGE);
    return { svg, ms: Math.round(performance.now() - startedAt) };
  } catch (error) {
    if (error instanceof Error && error.message === SLOW_MESSAGE) {
      // The call goes on; log how it ends, since nobody waits for its result any more.
      const pending: Promise<unknown> = call
        .then(
          () => console.error("A PlantUML render that timed out finished after all"),
          (late: unknown) => console.error("A PlantUML render that timed out failed", late),
        )
        .finally(() => {
          if (slowCall === pending) slowCall = null;
        });
      slowCall = pending;
    }
    throw error;
  }
}

/** Renders `code`, or returns null when a newer request replaced it before it reached the engine. */
async function renderNow(code: string, scheme: DiagramScheme, isCurrent: () => boolean): Promise<RenderOutcome | null> {
  // The engine measures text with the page's canvas, so the diagram font must be loaded first (as for Mermaid); it
  // loads alongside the engine.
  const fontLoad = loadDiagramFont(code);
  let render;
  try {
    render = await plantumlEngine();
  } catch (error) {
    console.error("Failed to load the PlantUML engine", error);
    return { ok: false, diagnostics: [{ severity: "error", message: "The PlantUML engine failed to load. Reload the app and try again." }] };
  }
  const { lines, start, injected, keyword, scheme: drawn } = withThemeStyle(code, scheme);
  await fontLoad;
  try {
    // Timed in callEngine, like Mermaid, so neither the engine download nor a wait for a slow call counts.
    const result = await callEngine(render, lines, isCurrent);
    if (result === null) return null;
    const { svg, ms } = result;
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const error = parseErrorSvg(doc, start, injected);
    if (error) {
      console.error("PlantUML render failed", error.message);
      return { ok: false, diagnostics: [error] };
    }
    // Like Mermaid's aria-roledescription, names the diagram type (from the @start keyword, which does not change while
    // the body is edited) so the preview refits only when the type changes.
    doc.documentElement.setAttribute("aria-roledescription", `plantuml-${keyword ?? "diagram"}`);
    return { ok: true, svg: sanitizeSvg(doc), ms, diagnostics: [], scheme: drawn };
  } catch (error) {
    // Engine failures (a crash, a diagram over the size limit, a timeout) come as an error message with no line.
    console.error("PlantUML render failed", error);
    // The engine is Java compiled to JS: drop the exception class it puts before the message.
    const message = (error instanceof Error ? error.message : String(error)).replace(/^java\.[\w.$]+:\s*/, "");
    return { ok: false, diagnostics: [{ severity: "error", message }] };
  }
}
