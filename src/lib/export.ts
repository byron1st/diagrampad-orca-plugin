export const PNG_SCALE = 2;

/** The PNG export size (2× the viewBox), or null when the SVG has no usable viewBox. */
export function pngSize(svg: string): { width: number; height: number } | null {
  const el = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
  const size = el && viewBoxSize(el);
  return size ? { width: Math.ceil(size.width * PNG_SCALE), height: Math.ceil(size.height * PNG_SCALE) } : null;
}

/**
 * The save dialog's suggested name: `{type}.{ext}` for a file with one block, `{type}-{n}.{ext}` with more.
 * The type is the syntax's type name made file-safe, or "diagram" when unknown (SPEC FR-5).
 */
export function exportFileName(typeName: string | null, blockNumber: number, blockCount: number, ext: "svg" | "png"): string {
  const base = (typeName ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "diagram";
  return blockCount > 1 ? `${base}-${blockNumber}.${ext}` : `${base}.${ext}`;
}

type PreparedSvg = { xml: string; width: number; height: number };

/**
 * Parses Mermaid's SVG markup and returns standalone XML with explicit pixel width/height taken
 * from the viewBox, so it renders at its natural size when loaded as an image.
 */
function viewBoxSize(el: Element): { width: number; height: number } | null {
  const viewBox = el.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || viewBox.some((n) => !Number.isFinite(n)) || viewBox[2] <= 0 || viewBox[3] <= 0) {
    return null;
  }
  return { width: viewBox[2], height: viewBox[3] };
}

export function prepareSvg(svg: string): PreparedSvg {
  const el = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
  if (!el) throw new Error("No <svg> element in the rendered output");
  const size = viewBoxSize(el);
  if (!size) throw new Error("The rendered SVG has no usable viewBox");
  const { width, height } = size;
  el.setAttribute("width", String(width));
  el.setAttribute("height", String(height));
  el.style.removeProperty("max-width");
  return { xml: new XMLSerializer().serializeToString(el), width, height };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load the SVG as an image"));
    image.src = src;
  });
}

export type PreparedPng = { bytes: ArrayBuffer; width: number; height: number };

/** Renders the SVG to a PNG at 2x with a fixed white background. The image loads from a data: URL so the canvas stays untainted. */
export async function svgToPng(svg: string): Promise<PreparedPng> {
  const { xml, width, height } = prepareSvg(svg);
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * PNG_SCALE);
  canvas.height = Math.ceil(height * PNG_SCALE);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error(`Could not create a ${canvas.width}x${canvas.height} PNG (the diagram may be too large)`));
    }, "image/png");
  });
  return { bytes: await blob.arrayBuffer(), width: canvas.width, height: canvas.height };
}
