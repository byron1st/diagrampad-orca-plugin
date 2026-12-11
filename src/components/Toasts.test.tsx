import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import Toasts from "./Toasts";

test("renders success/info as status and errors as alert, with actions", () => {
  const onDismiss = vi.fn();
  const onUndo = vi.fn();
  render(
    <Toasts
      onDismiss={onDismiss}
      toasts={[
        { id: 1, kind: "success", text: "SVG copied to clipboard" },
        { id: 2, kind: "info", text: "Deleted “Flow”", action: { label: "Undo", onAction: onUndo } },
        { id: 3, kind: "error", text: "Couldn’t save. Storage is full.", action: { label: "Retry", onAction: vi.fn() } },
      ]}
    />,
  );
  expect(screen.getByRole("status").textContent).toContain("SVG copied to clipboard");
  expect(screen.getByRole("status").textContent).toContain("Deleted “Flow”");
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t save. Storage is full.");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(onDismiss).toHaveBeenCalledWith(2);
  expect(onUndo).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(onDismiss).toHaveBeenCalledWith(3);
});

test("a sticky info toast gets a Dismiss button", () => {
  const onDismiss = vi.fn();
  render(<Toasts onDismiss={onDismiss} toasts={[{ id: 7, kind: "info", sticky: true, icon: "download", text: "A new version is available." }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(onDismiss).toHaveBeenCalledWith(7);
});
