import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import ExportBar, { type PreparedExport } from "./ExportBar";

const png: PreparedExport = { status: "ready", format: "png", bytes: new ArrayBuffer(1), width: 240, height: 160, name: "flowchart.png", source: "flowchart TD" };
const svg: PreparedExport = { status: "ready", format: "svg", name: "flowchart.svg", source: "flowchart TD", svg: "<svg/>" };

test("shows progress while preparing, with only Cancel", () => {
  const onCancel = vi.fn();
  render(<ExportBar prepared={{ status: "preparing", format: "png" }} stale={false} onSave={vi.fn()} onCancel={onCancel} />);
  expect(screen.getByRole("status").textContent).toContain("Preparing PNG…");
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel PNG export" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test("offers Save with the PNG size once ready", () => {
  const onSave = vi.fn();
  render(<ExportBar prepared={png} stale={false} onSave={onSave} onCancel={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toContain("PNG ready · 240×160");
  expect(screen.queryByText(/changed after this/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSave).toHaveBeenCalledTimes(1);
});

test("names SVG in its progress, ready line and cancel button", () => {
  const { rerender } = render(<ExportBar prepared={{ status: "preparing", format: "svg" }} stale={false} onSave={vi.fn()} onCancel={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toContain("Preparing SVG…");
  expect(screen.getByRole("button", { name: "Cancel SVG export" })).toBeTruthy();
  rerender(<ExportBar prepared={svg} stale={false} onSave={vi.fn()} onCancel={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toContain("SVG ready");
});

test("warns when the diagram changed after the export was prepared", () => {
  render(<ExportBar prepared={png} stale onSave={vi.fn()} onCancel={vi.fn()} />);
  expect(screen.getByText("The diagram changed after this PNG was prepared")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
});
