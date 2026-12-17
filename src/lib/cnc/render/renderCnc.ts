import type { DiagramScheme } from "../../diagramTheme";
import { sanitizeSvg } from "../../sanitizeSvg";
import type { Diagnostic, RenderOutcome } from "../../syntax";
import { parseCnc } from "../parse";
import { loadElk, type ElkLoader } from "./elkLoader";
import { buildElkGraph } from "./graph";
import { canvasMeasure, type Measure } from "./measure";
import { buildSvgDocument } from "./svg";
import { cncFonts, loadCncFonts, type Fonts } from "./theme";

/** What the render needs from its environment; tests inject a fixed-width measurer (jsdom has no canvas 2D). */
export type CncRenderDeps = {
  measure: Measure;
  fonts: Fonts;
  loadElk: ElkLoader;
  /** Waits for the fonts the text is measured in; absent in tests, where the measurer is fixed. */
  loadFonts?: (code: string) => Promise<void>;
};

/** Every failure after a successful parse starts its message with this, so a caller can tell it from a source error. */
export const FAILURE_PREFIX = "Layout failed: ";

/**
 * Parse, load fonts, measure, lay out with ELK, draw in `scheme`'s colors (the layout does not depend on it), sanitize. A source with errors returns the parser's diagnostics as
 * they are, without waiting for fonts; any other failure returns its warnings plus one error without a position (and logs
 * its cause). Never rejects.
 */
export async function renderCncWith(code: string, scheme: DiagramScheme, deps: CncRenderDeps): Promise<RenderOutcome> {
  const started = performance.now();
  let warnings: readonly Diagnostic[] = [];
  try {
    const { model, diagnostics } = parseCnc(code);
    if (!model) return { ok: false, diagnostics };
    warnings = diagnostics;
    await deps.loadFonts?.(code);
    const graph = buildElkGraph(model, deps.measure);
    const elk = await deps.loadElk();
    const layout = await elk.layout(graph);
    const svg = sanitizeSvg(buildSvgDocument(model, layout, deps.fonts, scheme));
    return { ok: true, svg, ms: Math.round(performance.now() - started), diagnostics, scheme };
  } catch (error: unknown) {
    console.error("C&C layout or rendering failed", error);
    const message = FAILURE_PREFIX + (error instanceof Error ? error.message : String(error));
    return { ok: false, diagnostics: [...warnings, { severity: "error", message }] };
  }
}

/** Renders C&C source to an SVG string in the browser: canvas text measurement, elkjs loaded on first use. */
export function renderCnc(code: string, scheme: DiagramScheme): Promise<RenderOutcome> {
  const fonts = cncFonts();
  return renderCncWith(code, scheme, { measure: canvasMeasure(fonts), fonts, loadElk, loadFonts: (text) => loadCncFonts(fonts, text) });
}
