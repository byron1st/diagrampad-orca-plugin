import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useToasts } from "./useToasts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("keeps at most three toasts, newest last", () => {
  const { result } = renderHook(() => useToasts());
  act(() => {
    for (const text of ["a", "b", "c", "d"]) result.current.show({ kind: "error", text });
  });
  expect(result.current.toasts.map((t) => t.text)).toEqual(["b", "c", "d"]);
});

test("auto-dismisses success after 4s and info after 6s; errors stay", () => {
  const { result } = renderHook(() => useToasts());
  act(() => {
    result.current.show({ kind: "success", text: "ok" });
    result.current.show({ kind: "info", text: "undo" });
    result.current.show({ kind: "error", text: "bad" });
  });
  act(() => vi.advanceTimersByTime(4000));
  expect(result.current.toasts.map((t) => t.text)).toEqual(["undo", "bad"]);
  act(() => vi.advanceTimersByTime(2000));
  expect(result.current.toasts.map((t) => t.text)).toEqual(["bad"]);
  act(() => vi.advanceTimersByTime(60_000));
  expect(result.current.toasts.map((t) => t.text)).toEqual(["bad"]);
  act(() => result.current.dismiss(result.current.toasts[0].id));
  expect(result.current.toasts).toEqual([]);
});

test("sticky toasts never auto-dismiss", () => {
  const { result } = renderHook(() => useToasts());
  act(() => {
    result.current.show({ kind: "info", text: "update", sticky: true });
  });
  act(() => vi.advanceTimersByTime(60_000));
  expect(result.current.toasts.map((t) => t.text)).toEqual(["update"]);
});
