import { afterEach, expect, test, vi } from "vitest";
import { canvasMeasure } from "./measure";
import { TEXT } from "./theme";
import { fonts } from "./testSupport";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type FakeContext = { font: string; measureText: (text: string) => { width: number } };
const fakeContext = (): FakeContext => ({ font: "", measureText: (text) => ({ width: text.length * 7 }) });

test("with OffscreenCanvas: sets the CSS font shorthand, measures, and makes the canvas only once", () => {
  const context = fakeContext();
  const created = vi.fn();
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      constructor() {
        created();
      }
      getContext(): FakeContext {
        return context;
      }
    },
  );
  const measure = canvasMeasure(fonts);
  expect(created).not.toHaveBeenCalled();
  expect(measure("abcd", TEXT.title)).toBe(28);
  expect(context.font).toBe("600 13px Test Sans, sans-serif");
  expect(measure("ab", TEXT.role)).toBe(14);
  expect(context.font).toBe("italic 400 10px Test Mono, monospace");
  expect(created).toHaveBeenCalledTimes(1);
});

test("without OffscreenCanvas it falls back to a canvas element", () => {
  vi.stubGlobal("OffscreenCanvas", undefined);
  const context = fakeContext();
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
  expect(canvasMeasure(fonts)("xyz", TEXT.header)).toBe(21);
  expect(getContext).toHaveBeenCalledWith("2d");
  expect(context.font).toBe("600 11px Test Mono, monospace");
});

test("when no 2D context exists the measurer throws a clear error on first use, not on creation", () => {
  vi.stubGlobal("OffscreenCanvas", undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const measure = canvasMeasure(fonts);
  expect(() => measure("x", TEXT.title)).toThrow("Canvas 2D context is unavailable");
  // It does not cache the failure: a later call asks again.
  expect(() => measure("x", TEXT.title)).toThrow("Canvas 2D context is unavailable");
});
