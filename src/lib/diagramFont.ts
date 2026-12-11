/** Used when the frame has no Orca UI font (tests, or an Orca that does not set `--orca-font-sans`). */
export const FALLBACK_DIAGRAM_FONT = "ui-sans-serif, system-ui, sans-serif";

/**
 * The diagram font: Orca's UI font (`--orca-font-sans`) as the frame sees it now. Read when a renderer starts, not at
 * import, because Orca's variables may not be in place yet then. Characters that could end a CSS or PlantUML
 * declaration are dropped: the value goes into Mermaid's SVG <style> and PlantUML skinparam lines.
 */
export function diagramFontFamily(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--orca-font-sans");
  const clean = value.replace(/[;{}<>\r\n]/g, "").trim();
  return clean || FALLBACK_DIAGRAM_FONT;
}

/**
 * Loads the diagram font before rendering so the renderer measures labels in the font it paints them with. System
 * fonts resolve at once; a web font in Orca's list loads here. A failed load only costs exact sizing.
 */
export async function loadDiagramFont(code: string): Promise<void> {
  if (!("fonts" in document)) return;
  try {
    await document.fonts.load(`14px ${diagramFontFamily()}`, code);
  } catch (error: unknown) {
    console.error("Failed to load the diagram font", error);
  }
}
