import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import Preview, { MAX_ZOOM, MIN_ZOOM, stepZoom, wheelZoom } from "./Preview";

function setup(overrides: Partial<Parameters<typeof Preview>[0]> = {}) {
  const props = { svg: null, scheme: "light" as const, hasError: false, loading: false, fitKey: 0, ...overrides };
  return { props, ...render(<Preview {...props} />) };
}

test("renders the svg without an error", () => {
  setup({ svg: '<svg id="d"></svg>' });
  expect(screen.getByTestId("preview-svg").querySelector("svg#d")).not.toBeNull();
  expect(screen.queryByText("Showing last valid render")).toBeNull();
  expect(screen.getByTestId("preview-svg").className).toBe("preview-svg");
});

test("sits the svg on the paper of the scheme it was drawn in", () => {
  const { props, rerender } = setup({ svg: '<svg id="d"></svg>', scheme: "dark" });
  expect(screen.getByTestId("preview-svg").style.background).toBe("rgb(24, 24, 27)");
  rerender(<Preview {...props} scheme="light" />);
  expect(screen.getByTestId("preview-svg").style.background).toBe("rgb(255, 255, 255)");
});

test("shows the last svg greyed out with a pill while the code has an error", () => {
  setup({ svg: '<svg id="d"></svg>', hasError: true });
  expect(screen.getByRole("status").textContent).toBe("Showing last valid render");
  expect(screen.getByTestId("preview-svg").querySelector("svg#d")).not.toBeNull();
  expect(screen.getByTestId("preview-svg").className).toContain("preview-svg-stale");
});

test("shows only the pill when there was never a valid render", () => {
  setup({ hasError: true });
  expect(screen.getByText("Showing last valid render")).toBeTruthy();
  expect(screen.queryByTestId("preview-svg")).toBeNull();
});

test("renders nothing for an empty preview", () => {
  setup();
  expect(screen.queryByTestId("preview-svg")).toBeNull();
  expect(screen.queryByTestId("preview-skeleton")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

test("shows a skeleton until the first render lands", () => {
  const { rerender, props } = setup({ loading: true });
  expect(screen.getByTestId("preview-skeleton")).toBeTruthy();
  rerender(<Preview {...props} loading svg="<svg></svg>" />);
  expect(screen.queryByTestId("preview-skeleton")).toBeNull();
});

test("displays the svg at its natural size without changing the source string", () => {
  const svg = '<svg width="100%" style="max-width: 120px;" viewBox="0 0 120 80"></svg>';
  setup({ svg });
  const el = screen.getByTestId("preview-svg").querySelector("svg");
  expect(el?.getAttribute("width")).toBe("120");
  expect(el?.getAttribute("height")).toBe("80");
  expect(el?.style.maxWidth).toBe("none");
  expect(svg).toContain('width="100%"');
});

test("leaves an svg without a usable viewBox untouched", () => {
  setup({ svg: '<svg width="100%" viewBox="0 0 abc 10"></svg>' });
  expect(screen.getByTestId("preview-svg").querySelector("svg")?.getAttribute("width")).toBe("100%");
});

test("shows a zoom toolbar with the current zoom level and a hint", () => {
  setup();
  const toolbar = within(screen.getByRole("toolbar", { name: "Zoom" }));
  for (const name of ["Zoom in", "Zoom out", "Fit", "100%, Reset zoom to 100%"]) {
    expect(toolbar.getByRole("button", { name })).toBeTruthy();
  }
  expect(screen.getByTestId("zoom-level").textContent).toBe("100%");
  expect(screen.getByText("Scroll to zoom")).toBeTruthy();
  expect(screen.queryByText(/Space/)).toBeNull();
});

test("zoom steps by 10% and clamps to 25–400%", () => {
  expect(stepZoom(1, 1)).toBe(1.1);
  expect(stepZoom(1, -1)).toBe(0.9);
  expect(stepZoom(1.25, 1)).toBe(1.4);
  expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
  expect(stepZoom(0.3, -1)).toBe(MIN_ZOOM);
});

test("a wheel event zooms in small steps proportional to deltaY and capped per event", () => {
  // One mouse notch (deltaY 100) used to jump by over 100%; now it stays near 10%.
  expect(wheelZoom(1, -100)).toBeCloseTo(Math.exp(0.105));
  expect(wheelZoom(1, -100)).toBeLessThan(1.15);
  expect(wheelZoom(1, 100)).toBeCloseTo(Math.exp(-0.105));
  expect(wheelZoom(1, -100)).toBe(wheelZoom(1, -15));
  expect(wheelZoom(1, -4)).toBeCloseTo(Math.exp(0.028));
  expect(wheelZoom(1, 0)).toBe(1);
  expect(wheelZoom(MAX_ZOOM, -100)).toBe(MAX_ZOOM);
  expect(wheelZoom(MIN_ZOOM, 100)).toBe(MIN_ZOOM);
});
