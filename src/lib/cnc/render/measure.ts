import { fontShorthand, type Fonts, type TextStyle } from "./theme";

/** Width in px of a single line of text. Injected, because jsdom has no canvas 2D. */
export type Measure = (text: string, style: TextStyle) => number;

/** The browser measurer: canvas `measureText` in the diagram fonts (call it after the fonts are loaded). The canvas is made on first use, so a failure surfaces inside the render. */
export function canvasMeasure(fonts: Fonts): Measure {
  let context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  return (text, style) => {
    if (!context) {
      // Each branch calls getContext itself: on the union of the two canvas types "2d" falls to the generic overload.
      context = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas").getContext("2d") : new OffscreenCanvas(1, 1).getContext("2d");
      if (!context) throw new Error("Canvas 2D context is unavailable, so text cannot be measured");
    }
    context.font = fontShorthand(style, fonts);
    return context.measureText(text).width;
  };
}
