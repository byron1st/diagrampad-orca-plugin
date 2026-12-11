import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { exportFileName, pngSize, prepareSvg, svgToPng } from "./export";

const SVG = '<svg id="m" width="100%" style="max-width: 120.5px;" viewBox="0 0 120.5 80" xmlns="http://www.w3.org/2000/svg"><text>Hi</text></svg>';

class FakeImage {
  static fail = false;
  static lastSrc = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    FakeImage.lastSrc = value;
    queueMicrotask(() => (FakeImage.fail ? this.onerror?.() : this.onload?.()));
  }
}

type FakeContext = { fillStyle: string; fillRect: ReturnType<typeof vi.fn>; drawImage: ReturnType<typeof vi.fn> };

let context: FakeContext | null;
let toBlobResult: Blob | null;
let canvas: HTMLCanvasElement | undefined;

beforeEach(() => {
  FakeImage.fail = false;
  vi.stubGlobal("Image", FakeImage);
  context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
  toBlobResult = new Blob(["png"], { type: "image/png" });
  canvas = undefined;
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
    const el = createElement(tag, options);
    if (el instanceof HTMLCanvasElement) {
      canvas = el;
      vi.spyOn(el, "getContext").mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
      vi.spyOn(el, "toBlob").mockImplementation((callback: BlobCallback, type?: string) => {
        expect(type).toBe("image/png");
        callback(toBlobResult);
      });
    }
    return el;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("exportFileName", () => {
  test("names the file after the diagram type, numbered when the file has several blocks", () => {
    expect(exportFileName("flowchart", 1, 1, "svg")).toBe("flowchart.svg");
    expect(exportFileName("sequence", 2, 5, "png")).toBe("sequence-2.png");
    expect(exportFileName(null, 1, 1, "svg")).toBe("diagram.svg");
    expect(exportFileName("Entity relationship", 3, 4, "svg")).toBe("entity-relationship-3.svg");
    expect(exportFileName("  ", 1, 1, "png")).toBe("diagram.png");
  });
});

describe("prepareSvg", () => {
  test("sets pixel size from the viewBox and drops the max-width style", () => {
    const { xml, width, height } = prepareSvg(SVG);
    expect([width, height]).toEqual([120.5, 80]);
    const el = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
    expect(el.getAttribute("width")).toBe("120.5");
    expect(el.getAttribute("height")).toBe("80");
    expect(el.getAttribute("style") ?? "").not.toContain("max-width");
    expect(el.textContent).toBe("Hi");
  });

  test.each([
    ["no svg", "<div></div>", "No <svg> element in the rendered output"],
    ["no viewBox", "<svg></svg>", "The rendered SVG has no usable viewBox"],
    ["bad viewBox", '<svg viewBox="0 0 x 1"></svg>', "The rendered SVG has no usable viewBox"],
    ["short viewBox", '<svg viewBox="0 0 10"></svg>', "The rendered SVG has no usable viewBox"],
    ["empty size", '<svg viewBox="0 0 0 10"></svg>', "The rendered SVG has no usable viewBox"],
    ["empty height", '<svg viewBox="0 0 10 0"></svg>', "The rendered SVG has no usable viewBox"],
  ])("rejects %s", (_label, svg, message) => {
    expect(() => prepareSvg(svg)).toThrow(message);
  });
});

describe("svgToPng", () => {
  test("draws the svg at 2x over a white background", async () => {
    const png = await svgToPng(SVG);
    expect(png.width).toBe(241);
    expect(png.height).toBe(160);
    expect(new TextDecoder().decode(png.bytes)).toBe("png");
    expect(canvas?.width).toBe(241);
    expect(canvas?.height).toBe(160);
    expect(context?.fillStyle).toBe("#ffffff");
    expect(context?.fillRect).toHaveBeenCalledWith(0, 0, 241, 160);
    expect(context?.drawImage).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 241, 160);
    expect(context?.fillRect.mock.invocationCallOrder[0]).toBeLessThan(context?.drawImage.mock.invocationCallOrder[0] ?? 0);
    expect(FakeImage.lastSrc.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(FakeImage.lastSrc)).toContain('height="80"');
  });

  test("rejects when the image fails to load", async () => {
    FakeImage.fail = true;
    await expect(svgToPng(SVG)).rejects.toThrow("Failed to load the SVG as an image");
  });

  test("rejects without a 2D context", async () => {
    context = null;
    await expect(svgToPng(SVG)).rejects.toThrow("Canvas 2D context is unavailable");
  });

  test("rejects when the canvas cannot produce a blob", async () => {
    toBlobResult = null;
    await expect(svgToPng(SVG)).rejects.toThrow("Could not create a 241x160 PNG (the diagram may be too large)");
  });
});

describe("pngSize", () => {
  test("reports 2x the viewBox, rounded up", () => {
    expect(pngSize(SVG)).toEqual({ width: 241, height: 160 });
    expect(pngSize("<svg></svg>")).toBeNull();
    expect(pngSize("<div></div>")).toBeNull();
  });
});
