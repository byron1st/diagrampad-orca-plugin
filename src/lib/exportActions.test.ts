import { beforeEach, expect, test, vi } from "vitest";
import { svgToPng } from "./export";
import { preparePng, SAVED_TEXT, savePng, saveSvg, UNAVAILABLE_TEXT, type SaveAs } from "./exportActions";

vi.mock("./export", () => ({
  svgToPng: vi.fn(),
}));

const SVG = '<svg viewBox="0 0 10 10"></svg>';
const report = { success: vi.fn(), error: vi.fn() };
const png = { bytes: new ArrayBuffer(3), width: 20, height: 20 };

beforeEach(() => {
  report.success.mockReset();
  report.error.mockReset();
});

test("saves the svg as rendered (no embedded font) in the same tick as the click", async () => {
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("saved");
  const done = saveSvg(SVG, "flowchart.svg", saveAs, report);
  expect(saveAs).toHaveBeenCalledWith({ suggestedName: "flowchart.svg", mimeType: "image/svg+xml", data: SVG });
  expect(await done).toBe("saved");
  expect(report.success).toHaveBeenCalledWith(SAVED_TEXT);
});

test("a cancelled dialog reports nothing", async () => {
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("cancelled");
  expect(await savePng(png, "a.png", saveAs, report)).toBe("cancelled");
  expect(saveAs).toHaveBeenCalledWith({ suggestedName: "a.png", mimeType: "image/png", data: png.bytes });
  expect(report.success).not.toHaveBeenCalled();
  expect(report.error).not.toHaveBeenCalled();
});

test("an unavailable dialog and a rejected save are reported as errors", async () => {
  await saveSvg(SVG, "a.svg", vi.fn<SaveAs>().mockResolvedValue("unavailable"), report);
  expect(report.error).toHaveBeenCalledWith(UNAVAILABLE_TEXT, expect.any(Error));
  const cause = new Error("not_permitted");
  expect(await savePng(png, "a.png", vi.fn<SaveAs>().mockRejectedValue(cause), report)).toBeNull();
  expect(report.error).toHaveBeenCalledWith("Failed to export PNG.", cause);
});

test("prepares the PNG from the svg as rendered", async () => {
  vi.mocked(svgToPng).mockResolvedValue(png);
  expect(await preparePng(SVG)).toBe(png);
  expect(svgToPng).toHaveBeenCalledWith(SVG);
});
