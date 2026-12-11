import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { expect, test, vi } from "vitest";
import SplitHandle, { clampRatio, MIN_STACKED_PANE_PX } from "./SplitHandle";

test("clamps so both panes keep at least 320px", () => {
  expect(clampRatio(500, 1000)).toBe(0.5);
  expect(clampRatio(100, 1000)).toBe(0.32);
  expect(clampRatio(900, 1000)).toBe(0.68);
  expect(clampRatio(300, 600)).toBe(0.5);
});

test("moves by 16px with the arrow keys", () => {
  const container = document.createElement("div");
  vi.spyOn(container, "getBoundingClientRect").mockReturnValue({ width: 1000, left: 0 } as DOMRect);
  const ref = createRef<HTMLElement>();
  (ref as { current: HTMLElement }).current = container;
  const onChange = vi.fn();
  render(<SplitHandle ratio={0.5} onChange={onChange} containerRef={ref} />);
  const handle = screen.getByRole("separator", { name: "Resize editor and preview" });
  expect(handle.getAttribute("aria-orientation")).toBe("vertical");
  expect(handle.getAttribute("aria-valuenow")).toBe("50");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(onChange).toHaveBeenLastCalledWith(0.516);
  fireEvent.keyDown(handle, { key: "ArrowLeft" });
  expect(onChange).toHaveBeenLastCalledWith(0.484);
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  expect(onChange).toHaveBeenCalledTimes(2);
});

test("stacked panes keep at least 160px tall", () => {
  expect(clampRatio(50, 800, MIN_STACKED_PANE_PX)).toBe(0.2);
  expect(clampRatio(750, 800, MIN_STACKED_PANE_PX)).toBe(0.8);
  expect(clampRatio(400, 800, MIN_STACKED_PANE_PX)).toBe(0.5);
  expect(clampRatio(100, 300, MIN_STACKED_PANE_PX)).toBe(0.5);
});

test("a horizontal handle moves by 16px with the up/down keys and drags by height", () => {
  const container = document.createElement("div");
  vi.spyOn(container, "getBoundingClientRect").mockReturnValue({ width: 1000, height: 800, left: 0, top: 100 } as DOMRect);
  const ref = createRef<HTMLElement>();
  (ref as { current: HTMLElement }).current = container;
  const onChange = vi.fn();
  render(<SplitHandle ratio={0.5} onChange={onChange} containerRef={ref} orientation="horizontal" />);
  const handle = screen.getByRole("separator", { name: "Resize editor and preview" });
  expect(handle.getAttribute("aria-orientation")).toBe("horizontal");
  expect(handle.classList.contains("split-handle-horizontal")).toBe(true);
  fireEvent.keyDown(handle, { key: "ArrowDown" });
  expect(onChange).toHaveBeenLastCalledWith(0.52);
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  expect(onChange).toHaveBeenLastCalledWith(0.48);
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(onChange).toHaveBeenCalledTimes(2);

  handle.setPointerCapture = vi.fn();
  handle.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientX: 900, clientY: 300, pointerId: 1 });
  expect(onChange).toHaveBeenLastCalledWith(0.25);
  fireEvent.pointerMove(handle, { clientX: 900, clientY: 150, pointerId: 1 });
  expect(onChange).toHaveBeenLastCalledWith(0.2);
  fireEvent.pointerUp(handle, { pointerId: 1 });
});
