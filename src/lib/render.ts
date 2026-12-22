import { handDrawnLoader } from "@mermaid-js/plugin-hand-drawn/loader";
import { math } from "@mermaid-js/plugin-math";
import mermaid, { MermaidError, type InitializeConfig, type MermaidConfig, type RenderOptions, type RenderResult, type Warning } from "mermaid";
import { builtinClassDefs } from "./builtinClasses";
import { diagramFontFamily, loadDiagramFont } from "./diagramFont";
import { diagramPadConfig, withFontFamily, type DiagramScheme } from "./diagramTheme";
import { removeExternalImages, sanitizeSvg } from "./sanitizeSvg";
import type { Diagnostic, RenderOutcome, SourcePosition } from "./syntax";

/**
 * The DiagramPad theme for a scheme; cssVariables: false writes the colors into the SVG, so an exported file needs no CSS
 * variables. Sequence diagrams keep Mermaid's bottom actors (mirrorActors) so they do not look cut off.
 */
export function renderConfig(scheme: DiagramScheme): InitializeConfig {
  const config = diagramPadConfig(scheme);
  return { ...config, output: { cssVariables: false }, sequence: { ...config.sequence, mirrorActors: true } };
}

// mermaid.initialize is global, so each render (initialize for its scheme, parse, render) runs as one unit on this
// chain; two schemes never overlap.
let chain: Promise<unknown> = Promise.resolve();
// The scheme Mermaid is initialized for, or null before the first (or after a failed) initialize.
let configured: DiagramScheme | null = null;
let counter = 0;
// Set only once registration succeeded, so a failed one is that block's error and the next render tries again. Both
// plugins load their engine (roughjs, MathJax) on the first diagram that needs it.
let pluginsRegistered = false;

function initialize(scheme: DiagramScheme): void {
  if (configured === scheme) return;
  configured = null;
  // Orca's UI font, read now rather than at import: the frame's --orca-* variables are in place by the first render.
  mermaid.initialize(withFontFamily(renderConfig(scheme), diagramFontFamily()));
  configured = scheme;
}

/**
 * Turns a failure into a one-line message plus the error position. A MermaidError's `line` and `column` (1-based) point
 * into the source as written, but mean something only when it carries source diagnostics: a limit, an unknown type or an
 * internal error has none and gets no position.
 */
export function toDiagnostic(error: unknown): Diagnostic {
  if (error instanceof MermaidError) {
    const from = error.diagnostics.length > 0 ? { line: error.line, column: error.column - 1 } : undefined;
    return { severity: "error", message: error.shortMessage, ...(from && { from }) };
  }
  const raw = error instanceof Error ? error.message : String(error);
  return { severity: "error", message: raw.trim().split("\n")[0] || "Rendering failed." };
}

/** The position of a UTF-16 offset into `code`. */
function positionAt(code: string, offset: number): SourcePosition {
  const lines = code.slice(0, offset).split("\n");
  return { line: lines.length, column: lines[lines.length - 1].length };
}

/** Mermaid's warnings on a successful render, in source order (those without a range last). */
function toWarnings(code: string, warnings: readonly Warning[]): Diagnostic[] {
  const startOf = (warning: Warning): number => warning.range?.start ?? Number.MAX_SAFE_INTEGER;
  return [...warnings]
    .sort((a, b) => startOf(a) - startOf(b))
    .map(({ message, range }) => ({
      severity: "warning",
      message,
      ...(range && { from: positionAt(code, range.start), to: positionAt(code, range.end) }),
    }));
}

/** Mermaid's default `maxTextSize` (a secure key: diagramPadConfig leaves it, and a block cannot raise it). */
const MERMAID_MAX_TEXT_SIZE = 50_000;

/** The one render option set here; the whole `RenderOptions` type also allows formats render() refuses. */
type EdgeLimit = Pick<RenderOptions, "config">;

/**
 * Flowchart-family types (`graph` parses as flowchart-v2) get v12's limit of 500 edges, and so does any block drawn with
 * the swimlane layout: Mermaid 13 allows 5,000, and one `a & … --> b & …` line can then keep that layout busy for tens of
 * seconds. Passed per call, because initialize() would also cap every other type.
 */
const renderOptions = (diagramType: string, layout: string | undefined): EdgeLimit | undefined =>
  /^(flowchart|swimlane)/.test(diagramType) || layout === "swimlane" ? { config: { maxEdges: 500 } } : undefined;

/** A block that sets its own `theme` or `themeVariables` (front matter, %%{init}%%) is drawn the way its author styled it, on a light paper. */
const hasOwnTheme = (config: MermaidConfig): boolean => config.theme !== undefined || config.themeVariables !== undefined;

/**
 * Draws `code`, with the built-in class definitions after it when there are any. If that render fails (parse() and
 * prepare() already accepted the source, so the added lines are the suspect) it logs and draws the source alone.
 */
async function draw(id: string, code: string, classDefs: string[], options: EdgeLimit | undefined): Promise<RenderResult> {
  const withClasses = `${code}\n${classDefs.join("\n")}`;
  // Past Mermaid's maxTextSize render() rejects the source, so the added lines must never push a source that fits over
  // the limit.
  if (classDefs.length > 0 && withClasses.length <= MERMAID_MAX_TEXT_SIZE) {
    try {
      return await mermaid.render(id, withClasses, options);
    } catch (error: unknown) {
      console.error("Mermaid render with the built-in classes failed; drawing without them", error);
      return mermaid.render(`${id}-plain`, code, options);
    }
  }
  return mermaid.render(id, code, options);
}

async function renderUnit(code: string, scheme: DiagramScheme): Promise<RenderOutcome> {
  counter += 1;
  const started = performance.now();
  try {
    if (!pluginsRegistered) {
      await mermaid.registerPlugins([handDrawnLoader, math]);
      pluginsRegistered = true;
    }
    initialize(scheme);
    // parse() first: it rejects a bad source before anything is drawn, and gives the block's type and config.
    const { diagramType, config } = await mermaid.parse(code);
    const drawn = scheme === "dark" && hasOwnTheme(config) ? "light" : scheme;
    initialize(drawn);
    await loadDiagramFont(code);
    // Loads the engines the block needs (roughjs, MathJax): a failed load is the block's error here, not a failed
    // render that draw() would answer by dropping the built-in classes. Its config names the layout the block gets.
    const prepared = await mermaid.prepare(code);
    const options = renderOptions(diagramType, prepared.config.layout);
    // Refuses a block over the edge limit here, for the same reason.
    if (options) await mermaid.prepare(code, options);
    // The built-in classes are added only after parse() accepted the source, so error lines are the source's own.
    const { svg: drawing, warnings } = await draw(`diagrampad-${counter}`, code, builtinClassDefs(code, diagramType, drawn), options);
    const doc = new DOMParser().parseFromString(drawing, "image/svg+xml");
    const removed = removeExternalImages(doc);
    const svg = sanitizeSvg(doc, { links: true });
    const imageWarnings = removed.map((url): Diagnostic => ({ severity: "warning", message: `The image "${url}" is not shown: only inline images (data:image/…) are drawn.` }));
    return { ok: true, svg, ms: Math.round(performance.now() - started), diagnostics: [...toWarnings(code, warnings), ...imageWarnings], scheme: drawn };
  } catch (error: unknown) {
    console.error("Mermaid render failed", error);
    return { ok: false, diagnostics: [toDiagnostic(error)] };
  }
}

export function renderMermaid(code: string, scheme: DiagramScheme): Promise<RenderOutcome> {
  const run = chain.then(() => renderUnit(code, scheme));
  chain = run;
  return run;
}
