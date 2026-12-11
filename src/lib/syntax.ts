import type { Extension } from "@codemirror/state";
import { mermaidSyntax } from "./mermaidSyntax";
import { plantumlSyntax } from "./plantumlSyntax";

/** A render failure; line is 1-based and column 0-based when the grammar reports them. */
export type RenderError = { message: string; line?: number; column?: number };

export type RenderOutcome = { ok: true; svg: string; ms: number } | { ok: false; error: RenderError };

/** Everything the app needs from one diagram language (Mermaid, PlantUML, …). */
export type DiagramSyntax = {
  id: string;
  /** Shown in UI text, e.g. the editor's "Mermaid code" label and block picker fallback. */
  label: string;
  /** Markdown code fence info strings (lowercase) whose blocks are written in this syntax. */
  fences: readonly string[];
  /** Renders to an SVG string; error lines are already source lines. */
  render: (code: string) => Promise<RenderOutcome>;
  /** CodeMirror language and highlighting for this syntax. */
  editor: Extension;
  /** Toolbar type chip, e.g. "flowchart · TD". Shown next to `label`, so it never repeats it; null hides the chip. */
  chipText: (code: string) => string | null;
  /** Short type name for the block picker and export file names; null when unknown. */
  typeName: (code: string) => string | null;
};

/** Every syntax the plugin knows. The file kind or a fence's info string picks one; sources are never sniffed. */
export const SYNTAXES: readonly DiagramSyntax[] = [mermaidSyntax, plantumlSyntax];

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
