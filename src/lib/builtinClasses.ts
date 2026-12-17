import type { DiagramScheme, Tone } from "./diagramTheme";
import { PALETTES } from "./diagramTheme";

/** The five class names an author can put on a node without a classDef; the same set as the Workbench DiagramTheme classDef palette. */
export const BUILTIN_CLASSES = ["accent", "success", "warning", "danger", "muted"] as const;

// flowchart (flowchart-v2, flowchart-elk, graph), classDiagram and stateDiagram (v2 included) are the types whose classDef
// still applies when it follows the body; every other type is left as written.
const SUPPORTED_TYPE = /^(flowchart|graph|class|state)/;

/**
 * `classDef` also takes several names (`classDef a,b …`) and may sit after a `;` on the same line. `%%` comment lines
 * define nothing. The keyword is matched in any case, as the stateDiagram parser does (flowchart rejects other cases).
 */
function definedNames(code: string): Set<string> {
  const names = new Set<string>();
  const live = code.replace(/^[ \t]*%%.*$/gm, "");
  for (const [, list] of live.matchAll(/\bclassDef\s+([^\s;]+)/gi)) for (const name of list.split(",")) names.add(name);
  return names;
}

function classDef(name: (typeof BUILTIN_CLASSES)[number], tone: Tone): string {
  const muted = name === "muted" ? ",stroke-dasharray:4 3" : "";
  return `classDef ${name} fill:${tone.fill},stroke:${tone.stroke},color:${tone.ink}${muted}`;
}

/**
 * The lines to add after `code` so that its built-in classes are drawn in `scheme`'s tones: one `classDef` per built-in
 * name the source mentions and does not define itself (an author's classDef of the same name wins whole). Empty when the
 * diagram type takes none or no name is used. The file text is never changed; this is only for the render input.
 */
export function builtinClassDefs(code: string, diagramType: string, scheme: DiagramScheme): string[] {
  if (!SUPPORTED_TYPE.test(diagramType)) return [];
  const own = definedNames(code);
  return BUILTIN_CLASSES.filter((name) => !own.has(name) && new RegExp(`\\b${name}\\b`).test(code)).map((name) => classDef(name, PALETTES[scheme][name]));
}
