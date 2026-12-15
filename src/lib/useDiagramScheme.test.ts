import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useDiagramScheme } from "./useDiagramScheme";

afterEach(() => {
  document.documentElement.className = "";
  vi.restoreAllMocks();
});

test("is dark only with the dark class on <html>, and follows changes in place", async () => {
  document.documentElement.classList.add("light");
  const { result } = renderHook(() => useDiagramScheme());
  expect(result.current).toBe("light");
  await act(async () => {
    document.documentElement.classList.replace("light", "dark");
  });
  expect(result.current).toBe("dark");
  await act(async () => {
    document.documentElement.classList.remove("dark");
  });
  expect(result.current).toBe("light");
});

test("reads the class when it first renders, and light without either class", () => {
  expect(renderHook(() => useDiagramScheme()).result.current).toBe("light");
  document.documentElement.classList.add("dark");
  expect(renderHook(() => useDiagramScheme()).result.current).toBe("dark");
});

test("other classes on <html> do not change the scheme", async () => {
  document.documentElement.classList.add("dark");
  const { result } = renderHook(() => useDiagramScheme());
  await act(async () => {
    document.documentElement.classList.add("platform-mac");
  });
  expect(result.current).toBe("dark");
  await act(async () => {
    document.documentElement.classList.remove("dark");
  });
  expect(result.current).toBe("light");
});

test("stops observing <html> when the component unmounts", () => {
  const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
  const { unmount } = renderHook(() => useDiagramScheme());
  expect(disconnect).not.toHaveBeenCalled();
  unmount();
  expect(disconnect).toHaveBeenCalledTimes(1);
});
