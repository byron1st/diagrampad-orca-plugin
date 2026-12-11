import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import ExportMenu from "./ExportMenu";

const SVG = '<svg viewBox="0 0 520 440"></svg>';

function Harness({ svg, onSaveSvg = vi.fn(), onPreparePng = vi.fn() }: { svg: string | null; onSaveSvg?: () => void; onPreparePng?: () => void }) {
  const [open, setOpen] = useState(false);
  return <ExportMenu open={open} onOpenChange={setOpen} svg={svg} onSaveSvg={onSaveSvg} onPreparePng={onPreparePng} />;
}

test("offers only an SVG file and a PNG image, with the 2x PNG size", () => {
  render(<Harness svg={SVG} />);
  const trigger = screen.getByRole("button", { name: "Export" });
  expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
  expect(items).toEqual([expect.stringContaining("SVG file"), expect.stringContaining("1040 × 880 px")]);
  expect(items[1]).toContain("PNG image…");
});

test("runs the chosen action synchronously in the click and closes the menu", () => {
  const onSaveSvg = vi.fn();
  const onPreparePng = vi.fn();
  render(<Harness svg={SVG} onSaveSvg={onSaveSvg} onPreparePng={onPreparePng} />);
  const trigger = screen.getByRole("button", { name: "Export" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: /SVG file/ }));
  expect(onSaveSvg).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: /PNG image/ }));
  expect(onPreparePng).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("menu")).toBeNull();
});

test("disables both entries without a valid render", () => {
  render(<Harness svg={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Export" }));
  for (const item of screen.getAllByRole("menuitem")) expect((item as HTMLButtonElement).disabled).toBe(true);
});
