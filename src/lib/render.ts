import mermaid, { type MermaidConfig } from "mermaid";
import { builtinClassDefs } from "./builtinClasses";
import { diagramFontFamily, loadDiagramFont } from "./diagramFont";
import { diagramPadConfig, withFontFamily, type DiagramScheme } from "./diagramTheme";
import type { Diagnostic, RenderOutcome } from "./syntax";

/**
 * The DiagramPad theme for a scheme; htmlLabels: false keeps labels as SVG <text> so the SVG-to-PNG canvas path keeps text.
 * Sequence diagrams keep Mermaid's bottom actors (mirrorActors) so they do not look cut off.
 */
export function renderConfig(scheme: DiagramScheme): MermaidConfig {
  const config = diagramPadConfig(scheme);
  return { ...config, htmlLabels: false, sequence: { ...config.sequence, mirrorActors: true } };
}

// mermaid.initialize is global and Mermaid reads it when its queue runs a call, so each render (initialize for its
// scheme, parse, render) runs as one unit on this chain; two schemes never overlap.
let chain: Promise<unknown> = Promise.resolve();
// The scheme Mermaid is initialized for, or null before the first (or after a failed) initialize.
let configured: DiagramScheme | null = null;
let counter = 0;

function initialize(scheme: DiagramScheme): void {
  if (configured === scheme) return;
  configured = null;
  // Orca's UI font, read now rather than at import: the frame's --orca-* variables are in place by the first render.
  mermaid.initialize(withFontFamily(renderConfig(scheme), diagramFontFamily()));
  configured = scheme;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Turns a Mermaid failure into a one-line message plus the error position. Jison-based grammars
 * (flowchart, sequence, …) expose `hash.loc`; Langium-based ones (pie, gitGraph, …) do not.
 */
export function toDiagnostic(error: unknown): Diagnostic {
  const raw = error instanceof Error ? error.message : String(error);
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  let message = lines[0] ?? "Rendering failed.";
  // Jison messages start with "Parse error on line N:" and a source excerpt; the last line says what was expected.
  if (/^Parse error on line \d+:?$/.test(message) && lines.length > 1) message = lines[lines.length - 1];

  const hash = isRecord(error) && isRecord(error.hash) ? error.hash : undefined;
  const loc = hash && isRecord(hash.loc) ? hash.loc : undefined;
  const line =
    typeof loc?.first_line === "number" ? loc.first_line : typeof hash?.line === "number" ? hash.line + 1 : undefined;
  const column = line !== undefined && typeof loc?.first_column === "number" ? loc.first_column : undefined;
  return { severity: "error", message, ...(line !== undefined && { from: { line, ...(column !== undefined && { column }) } }) };
}

/**
 * Mermaid parses the source after dropping leading front matter, blank lines and %% comments or
 * directives, so its line 1 is the first diagram line. Returns how many source lines precede it.
 */
export function sourceLineOffset(code: string): number {
  const lines = code.split("\n");
  let i = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
    if (end > 0) i = end + 1;
  }
  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith("%%{") && !line.includes("}%%")) {
      // A multi-line directive runs until its closing }%%.
      while (i < lines.length && !lines[i].includes("}%%")) i += 1;
      i += 1;
    } else if (line === "" || line.startsWith("%%")) i += 1;
    else break;
  }
  return i;
}

// Mirrors Mermaid's cleanupComments regex /^\s*%%(?!{)[^\n]+\n?/gm; directives (%%{) are kept.
const isComment = (line: string): boolean => /^\s*%%(?!\{)[^\n]/.test(line);

// Mermaid removes %%{…}%% directives before stripping comments, so a directive-only line counts as blank.
const isBlank = (line: string): boolean => line.replace(/%%\{.*?\}%%/g, "").trim() === "";

/**
 * Maps a Mermaid-reported line back to a 1-based source line. After the leading offset, Mermaid also
 * drops %% comment lines, plus the blank lines right before them (its regex's ^\s* spans newlines).
 */
export function toSourceLine(code: string, line: number): number {
  const lines = code.split("\n");
  const offset = sourceLineOffset(code);
  let remaining = line;
  for (let i = offset; i < lines.length; i += 1) {
    if (isComment(lines[i])) continue;
    if (isBlank(lines[i])) {
      const next = lines.slice(i + 1).find((rest) => !isBlank(rest));
      if (next !== undefined && isComment(next)) continue;
    }
    remaining -= 1;
    if (remaining === 0) return i + 1;
  }
  return offset + line;
}

/** Mermaid's default `maxTextSize` (a secure key: diagramPadConfig leaves it, and a block cannot raise it). */
const MERMAID_MAX_TEXT_SIZE = 50_000;

/** A block that sets its own `theme` or `themeVariables` (front matter, %%{init}%%) is drawn the way its author styled it, on a light paper. */
const hasOwnTheme = (config: MermaidConfig): boolean => config.theme !== undefined || config.themeVariables !== undefined;

/**
 * Draws `code`, with the built-in class definitions after it when there are any. If that render fails (parse() already
 * accepted the source, so the added lines are the suspect) it logs and draws the source alone.
 */
async function draw(id: string, code: string, classDefs: string[]): Promise<string> {
  const withClasses = `${code}\n${classDefs.join("\n")}`;
  // Past Mermaid's maxTextSize render() draws a "Maximum text size" placeholder instead of throwing, so the added lines
  // must never push a source that fits over the limit.
  if (classDefs.length > 0 && withClasses.length <= MERMAID_MAX_TEXT_SIZE) {
    try {
      return (await mermaid.render(id, withClasses)).svg;
    } catch (error: unknown) {
      console.error("Mermaid render with the built-in classes failed; drawing without them", error);
      return (await mermaid.render(`${id}-plain`, code)).svg;
    }
  }
  return (await mermaid.render(id, code)).svg;
}

async function renderUnit(code: string, scheme: DiagramScheme): Promise<RenderOutcome> {
  counter += 1;
  const started = performance.now();
  try {
    initialize(scheme);
    // parse() throws with position details; render() alone may hide them.
    const { diagramType, config } = await mermaid.parse(code);
    const drawn = scheme === "dark" && hasOwnTheme(config) ? "light" : scheme;
    initialize(drawn);
    await loadDiagramFont(code);
    // The built-in classes are added only after parse() accepted the source, so error lines are the source's own.
    const svg = await draw(`diagrampad-${counter}`, code, builtinClassDefs(code, diagramType, drawn));
    return { ok: true, svg, ms: Math.round(performance.now() - started), diagnostics: [], scheme: drawn };
  } catch (error: unknown) {
    console.error("Mermaid render failed", error);
    const diagnostic = toDiagnostic(error);
    if (diagnostic.from) diagnostic.from.line = toSourceLine(code, diagnostic.from.line);
    return { ok: false, diagnostics: [diagnostic] };
  }
}

export function renderMermaid(code: string, scheme: DiagramScheme): Promise<RenderOutcome> {
  const run = chain.then(() => renderUnit(code, scheme));
  chain = run;
  return run;
}
