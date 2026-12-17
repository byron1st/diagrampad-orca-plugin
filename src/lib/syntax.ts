import type { Extension } from "@codemirror/state";
import { cncSyntax } from "./cncSyntax";
import type { DiagramScheme } from "./diagramTheme";
import { mermaidSyntax } from "./mermaidSyntax";
import { plantumlSyntax } from "./plantumlSyntax";

/** A position in a block's source; line is 1-based, column 0-based (UTF-16). No column means the line's first non-blank character. */
export type SourcePosition = { line: number; column?: number };

/** One problem found while rendering. Without `to`, it runs from `from` to the end of that line; without `from`, its position is unknown. */
export type Diagnostic = {
  severity: "error" | "warning";
  message: string;
  code?: string;
  from?: SourcePosition;
  to?: SourcePosition;
};

/**
 * Diagnostics are in source order (unpositioned last). A failure carries at least one error; a success carries warnings only
 * and the scheme the SVG was drawn in, which is "light" for a block that cannot take the requested dark theme.
 */
export type RenderOutcome =
  | { ok: true; svg: string; ms: number; diagnostics: readonly Diagnostic[]; scheme: DiagramScheme }
  | { ok: false; diagnostics: readonly Diagnostic[] };

/** `oneOff`: the caller wants this source's own result and nothing else replaces it (an export, a redraw of an earlier source), as opposed to the live preview, where a newer request makes an older one obsolete. */
export type RenderOptions = { oneOff?: boolean };

/** Everything the app needs from one diagram language (Mermaid, PlantUML, …). */
export type DiagramSyntax = {
  id: string;
  /** Shown in UI text, e.g. the editor's "Mermaid code" label and block picker fallback. */
  label: string;
  /** Markdown code fence info strings (lowercase) whose blocks are written in this syntax. */
  fences: readonly string[];
  /** Renders to an SVG string in `scheme` (or in light when the block cannot take it); diagnostic positions are already source positions. */
  render: (code: string, scheme: DiagramScheme, options?: RenderOptions) => Promise<RenderOutcome>;
  /** CodeMirror language and highlighting for this syntax. */
  editor: Extension;
  /** Toolbar type chip, e.g. "flowchart · TD". Shown next to `label`, so it never repeats it; null hides the chip. */
  chipText: (code: string) => string | null;
  /** Short type name for the block picker and export file names; null when unknown. */
  typeName: (code: string) => string | null;
};

/** Every syntax the plugin knows. The file kind or a fence's info string picks one; sources are never sniffed. */
export const SYNTAXES: readonly DiagramSyntax[] = [mermaidSyntax, plantumlSyntax, cncSyntax];

export function syntaxById(id: string): DiagramSyntax {
  const syntax = SYNTAXES.find((s) => s.id === id);
  if (!syntax) throw new Error(`Unknown diagram syntax: ${id}`);
  return syntax;
}

/** The syntax whose fence list has this info-string word (case-insensitive), or null. */
export function syntaxForFence(word: string): DiagramSyntax | null {
  const lower = word.toLowerCase();
  return SYNTAXES.find((s) => s.fences.includes(lower)) ?? null;
}
