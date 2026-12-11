import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import PngSaveBar, { type PngExport } from "./PngSaveBar";

const ready: PngExport = { status: "ready", bytes: new ArrayBuffer(1), width: 240, height: 160, name: "flowchart.png", svg: "<svg/>" };

test("shows progress while preparing, with only Cancel", () => {
  const onCancel = vi.fn();
  render(<PngSaveBar png={{ status: "preparing" }} stale={false} onSave={vi.fn()} onCancel={onCancel} />);
  expect(screen.getByRole("status").textContent).toContain("Preparing PNG…");
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel PNG export" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test("offers Save with the PNG size once ready", () => {
  const onSave = vi.fn();
  render(<PngSaveBar png={ready} stale={false} onSave={onSave} onCancel={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toContain("PNG ready · 240×160");
  expect(screen.queryByText(/changed after this PNG/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSave).toHaveBeenCalledTimes(1);
});

test("warns when the diagram changed after the PNG was prepared", () => {
  render(<PngSaveBar png={ready} stale onSave={vi.fn()} onCancel={vi.fn()} />);
  expect(screen.getByText("The diagram changed after this PNG was prepared")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
});
