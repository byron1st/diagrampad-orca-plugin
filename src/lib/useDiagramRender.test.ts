import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderMermaid } from "./render";
import type { Diagnostic, RenderOutcome } from "./syntax";
import { mermaidSyntax } from "./mermaidSyntax";
import { RENDER_DEBOUNCE_MS, useDiagramRender } from "./useDiagramRender";

vi.mock("./render", () => ({ renderMermaid: vi.fn() }));
const renderMock = vi.mocked(renderMermaid);

beforeEach(() => {
  vi.useFakeTimers();
  renderMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const PARSE_ERROR: Diagnostic = { severity: "error", message: "Parse error", from: { line: 2, column: 4 } };
const WARNING: Diagnostic = { severity: "warning", message: "Unused", from: { line: 1 } };

test("debounces rendering by 200ms and renders only the latest code", async () => {
  expect(RENDER_DEBOUNCE_MS).toBe(200);
  renderMock.mockImplementation(async (code) => ({ ok: true, svg: `<svg>${code}</svg>`, ms: 12, diagnostics: [], scheme: "light" as const }));
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "a" } });
  expect(result.current.status).toBe("rendering");
  await advance(RENDER_DEBOUNCE_MS - 1);
  rerender({ code: "ab" });
  await advance(RENDER_DEBOUNCE_MS - 1);
  expect(renderMock).not.toHaveBeenCalled();
  await advance(1);
  expect(renderMock).toHaveBeenCalledTimes(1);
  expect(renderMock).toHaveBeenCalledWith("ab", "light");
  expect(result.current).toEqual({ svg: "<svg>ab</svg>", diagnostics: [], status: "rendered", ms: 12 });
});

test("keeps the last successful svg when a render fails", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>good</svg>", ms: 5, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "good" } });
  await advance(RENDER_DEBOUNCE_MS);
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  rerender({ code: "bad" });
  expect(result.current.status).toBe("rendering");
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>good</svg>", diagnostics: [PARSE_ERROR], status: "error", ms: 5 });
});

test("keeps the error diagnostics while the next render is pending", async () => {
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "bad" } });
  await advance(RENDER_DEBOUNCE_MS);
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>fixed</svg>", ms: 3, diagnostics: [], scheme: "light" });
  rerender({ code: "fixed" });
  expect(result.current.status).toBe("rendering");
  expect(result.current.diagnostics).toEqual([PARSE_ERROR]);
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current.diagnostics).toEqual([]);
});

test("carries the warnings of a successful render and replaces them on the next result", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>w</svg>", ms: 4, diagnostics: [WARNING], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "w" } });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>w</svg>", diagnostics: [WARNING], status: "rendered", ms: 4 });
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR, WARNING] });
  rerender({ code: "bad" });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>w</svg>", diagnostics: [PARSE_ERROR, WARNING], status: "error", ms: 4 });
});

test("shows only the error when nothing rendered yet", async () => {
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  const { result } = renderHook(() => useDiagramRender("bad", mermaidSyntax));
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});

test("clears the preview for empty code without rendering", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg/>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "x" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "  \n" });
  expect(result.current.status).toBe("idle");
  await advance(RENDER_DEBOUNCE_MS);
  expect(renderMock).toHaveBeenCalledTimes(1);
  expect(result.current).toEqual({ svg: null, diagnostics: [], status: "idle", ms: null });
});

test("ignores a stale render that resolves after the code changed", async () => {
  let resolveFirst: (v: RenderOutcome) => void = () => {};
  renderMock.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>second</svg>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax), { initialProps: { code: "first" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "second" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => resolveFirst({ ok: true, svg: "<svg>first</svg>", ms: 1, diagnostics: [], scheme: "light" }));
  expect(result.current.svg).toBe("<svg>second</svg>");
});

test("a new reset key drops the previous svg until the next render lands", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>one</svg>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code, key }) => useDiagramRender(code, mermaidSyntax, key), { initialProps: { code: "one", key: 1 } });
  await advance(RENDER_DEBOUNCE_MS);
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  rerender({ code: "two", key: 2 });
  expect(result.current).toEqual({ svg: null, diagnostics: [], status: "rendering", ms: null });
  await advance(RENDER_DEBOUNCE_MS);
  // The failed first render of the new diagram must not show the old diagram's svg.
  expect(result.current).toEqual({ svg: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});
