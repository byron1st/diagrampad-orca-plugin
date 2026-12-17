import { svgToPng, type PreparedPng } from "./export";
import type { DiagramSyntax } from "./syntax";

export type ExportFormat = "svg" | "png";

/** What the host's save dialog takes; mirrors Orca `files.saveAs`. */
export type SaveRequest = { suggestedName: string; mimeType: string; data: string | ArrayBuffer };
/** `unavailable`: this Orca (or the browser dev host) has no save dialog. */
export type SaveResult = "saved" | "cancelled" | "unavailable";
export type SaveAs = (request: SaveRequest) => Promise<SaveResult>;

export type ExportReport = {
  success: (text: string) => void;
  error: (text: string, cause: unknown) => void;
};

export const SAVED_TEXT = "Saved";
export const UNAVAILABLE_TEXT = "Export isn't available in this version of Orca.";

function reportResult(result: Promise<SaveResult>, failure: string, report: ExportReport): Promise<SaveResult | null> {
  return result.then(
    (status) => {
      if (status === "saved") report.success(SAVED_TEXT);
      else if (status === "unavailable") report.error(UNAVAILABLE_TEXT, new Error("files.saveAs is unavailable"));
      return status;
    },
    (cause: unknown) => {
      report.error(failure, cause);
      return null;
    },
  );
}

/**
 * Saves the last valid render as SVG. It names Orca's UI font (system fonts on macOS) and embeds none. Call it synchronously from the click handler:
 * the save dialog needs the click's user activation, so nothing async runs before `saveAs`.
 */
export function saveSvg(svg: string, suggestedName: string, saveAs: SaveAs, report: ExportReport): Promise<SaveResult | null> {
  let request: SaveRequest;
  try {
    request = { suggestedName, mimeType: "image/svg+xml", data: svg };
  } catch (cause: unknown) {
    report.error("Failed to export SVG.", cause);
    return Promise.resolve(null);
  }
  return reportResult(saveAs(request), "Failed to export SVG.", report);
}

/** A light render for an export failed; the message is the engine's own (a PlantUML timeout or busy engine included). */
export class LightRenderError extends Error {}

/** Exports are always light. Draws `source` in the light scheme again when the preview shows a dark render. A one-off render: the preview's own renders must not replace it, nor it them. */
export async function renderLightSvg(syntax: Pick<DiagramSyntax, "render">, source: string): Promise<string> {
  const outcome = await syntax.render(source, "light", { oneOff: true });
  if (outcome.ok) return outcome.svg;
  throw new LightRenderError(outcome.diagnostics.find((d) => d.severity === "error")?.message ?? "The diagram could not be rendered.");
}

/**
 * Step 1 of the PNG export: converts the SVG to a 2x PNG. The <img> it draws through can use installed fonts, not the
 * page's web fonts. Async, so it cannot open the dialog itself.
 */
export function preparePng(svg: string): Promise<PreparedPng> {
  return svgToPng(svg);
}

/** Step 2 of the PNG export: call synchronously from the "Save" button's click handler. */
export function savePng(png: PreparedPng, suggestedName: string, saveAs: SaveAs, report: ExportReport): Promise<SaveResult | null> {
  return reportResult(saveAs({ suggestedName, mimeType: "image/png", data: png.bytes }), "Failed to export PNG.", report);
}
