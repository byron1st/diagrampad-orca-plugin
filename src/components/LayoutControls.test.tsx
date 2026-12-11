import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LayoutSwitcher, PaneTabs } from "./LayoutControls";

test("the layout switcher presses only the current layout, titled by its name", () => {
  const onChange = vi.fn();
  render(<LayoutSwitcher layout="rows" onChange={onChange} />);
  const group = screen.getByRole("group", { name: "Layout" });
  const buttons = Array.from(group.querySelectorAll("button"));
  expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Side by side", "Stacked", "Single pane"]);
  expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
  expect(screen.getByRole("button", { name: "Side by side" }).getAttribute("title")).toBe("Side by side");
  expect(screen.getByRole("button", { name: "Stacked" }).getAttribute("title")).toBe("Stacked");
  expect(screen.getByRole("button", { name: "Single pane" }).getAttribute("title")).toBe("Single pane");
  fireEvent.click(screen.getByRole("button", { name: "Single pane" }));
  expect(onChange).toHaveBeenCalledWith("single");
});

test("pane tabs select a pane by click or arrow key", () => {
  const onSelect = vi.fn();
  render(<PaneTabs pane="source" onSelect={onSelect} sourceError={false} />);
  expect(screen.getByRole("tablist", { name: "Pane" })).toBeTruthy();
  const source = screen.getByRole("tab", { name: "Source" });
  const preview = screen.getByRole("tab", { name: "Preview" });
  expect(source.getAttribute("aria-selected")).toBe("true");
  expect(preview.getAttribute("aria-selected")).toBe("false");
  expect(source.tabIndex).toBe(0);
  expect(preview.tabIndex).toBe(-1);
  fireEvent.click(preview);
  expect(onSelect).toHaveBeenLastCalledWith("preview");
  fireEvent.keyDown(source, { key: "ArrowRight" });
  expect(onSelect).toHaveBeenLastCalledWith("preview");
  fireEvent.keyDown(source, { key: "Enter" });
  expect(onSelect).toHaveBeenCalledTimes(2);
});

test("the Source tab shows an error dot only while Preview shows a source with errors", () => {
  const { rerender } = render(<PaneTabs pane="preview" onSelect={vi.fn()} sourceError />);
  const dot = screen.getByRole("img", { name: "has errors" });
  expect(screen.getByRole("tab", { name: /^Source/ }).contains(dot)).toBe(true);
  rerender(<PaneTabs pane="source" onSelect={vi.fn()} sourceError />);
  expect(screen.queryByRole("img", { name: "has errors" })).toBeNull();
  rerender(<PaneTabs pane="preview" onSelect={vi.fn()} sourceError={false} />);
  expect(screen.queryByRole("img", { name: "has errors" })).toBeNull();
});
