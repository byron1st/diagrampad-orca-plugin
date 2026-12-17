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
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "a" } });
  expect(result.current.status).toBe("rendering");
  await advance(RENDER_DEBOUNCE_MS - 1);
  rerender({ code: "ab" });
  await advance(RENDER_DEBOUNCE_MS - 1);
  expect(renderMock).not.toHaveBeenCalled();
  await advance(1);
  expect(renderMock).toHaveBeenCalledTimes(1);
  expect(renderMock).toHaveBeenCalledWith("ab", "light");
  expect(result.current).toEqual({ svg: "<svg>ab</svg>", scheme: "light", source: "ab", diagnostics: [], status: "rendered", ms: 12 });
});

test("keeps the last successful svg when a render fails", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>good</svg>", ms: 5, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "good" } });
  await advance(RENDER_DEBOUNCE_MS);
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  rerender({ code: "bad" });
  expect(result.current.status).toBe("rendering");
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>good</svg>", scheme: "light", source: "good", diagnostics: [PARSE_ERROR], status: "error", ms: 5 });
});

test("keeps the error diagnostics while the next render is pending", async () => {
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "bad" } });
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
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "w" } });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>w</svg>", scheme: "light", source: "w", diagnostics: [WARNING], status: "rendered", ms: 4 });
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR, WARNING] });
  rerender({ code: "bad" });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>w</svg>", scheme: "light", source: "w", diagnostics: [PARSE_ERROR, WARNING], status: "error", ms: 4 });
});

test("shows only the error when nothing rendered yet", async () => {
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  const { result } = renderHook(() => useDiagramRender("bad", mermaidSyntax, "light"));
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});

test("clears the preview for empty code without rendering", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg/>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "x" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "  \n" });
  expect(result.current.status).toBe("idle");
  await advance(RENDER_DEBOUNCE_MS);
  expect(renderMock).toHaveBeenCalledTimes(1);
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [], status: "idle", ms: null });
});

test("ignores a stale render that resolves after the code changed", async () => {
  let resolveFirst: (v: RenderOutcome) => void = () => {};
  renderMock.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>second</svg>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "light"), { initialProps: { code: "first" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "second" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => resolveFirst({ ok: true, svg: "<svg>first</svg>", ms: 1, diagnostics: [], scheme: "light" }));
  expect(result.current.svg).toBe("<svg>second</svg>");
});

test("a new reset key drops the previous svg until the next render lands", async () => {
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>one</svg>", ms: 1, diagnostics: [], scheme: "light" });
  const { result, rerender } = renderHook(({ code, key }) => useDiagramRender(code, mermaidSyntax, "light", key), { initialProps: { code: "one", key: 1 } });
  await advance(RENDER_DEBOUNCE_MS);
  renderMock.mockResolvedValueOnce({ ok: false, diagnostics: [PARSE_ERROR] });
  rerender({ code: "two", key: 2 });
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [], status: "rendering", ms: null });
  await advance(RENDER_DEBOUNCE_MS);
  // The failed first render of the new diagram must not show the old diagram's svg.
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});

const echo = (scheme: "light" | "dark") => async (code: string, requested: "light" | "dark"): Promise<RenderOutcome> => ({
  ok: true,
  svg: `<svg>${code}:${requested}</svg>`,
  ms: 1,
  diagnostics: [],
  scheme: requested === "dark" ? scheme : "light",
});

test("a new scheme renders the current code again in it and reports the scheme drawn", async () => {
  renderMock.mockImplementation(echo("dark"));
  const { result, rerender } = renderHook(({ scheme }) => useDiagramRender("a", mermaidSyntax, scheme), { initialProps: { scheme: "light" as "light" | "dark" } });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toMatchObject({ svg: "<svg>a:light</svg>", scheme: "light", source: "a" });
  rerender({ scheme: "dark" });
  expect(result.current.status).toBe("rendering");
  await advance(RENDER_DEBOUNCE_MS);
  expect(renderMock).toHaveBeenLastCalledWith("a", "dark");
  expect(result.current).toMatchObject({ svg: "<svg>a:dark</svg>", scheme: "dark", source: "a", status: "rendered" });
});

test("a block that cannot take the dark scheme reports the light scheme it was drawn in", async () => {
  renderMock.mockImplementation(echo("light"));
  const { result } = renderHook(() => useDiagramRender("a", mermaidSyntax, "dark"));
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toMatchObject({ svg: "<svg>a:dark</svg>", scheme: "light" });
});

test("a theme change while the code has errors draws the last valid source in the new scheme and keeps the errors", async () => {
  renderMock.mockImplementation(async (code, requested) =>
    code === "bad" ? { ok: false, diagnostics: [PARSE_ERROR] } : { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested },
  );
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toMatchObject({ svg: "<svg>good:light</svg>", status: "error", diagnostics: [PARSE_ERROR] });
  rerender({ code: "bad", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  expect(result.current).toEqual({ svg: "<svg>good:dark</svg>", scheme: "dark", source: "good", diagnostics: [PARSE_ERROR], status: "error", ms: 1 });
  // The redraw is a one-off render, so the main render of the failing code in the same scheme cannot take its result.
  expect(renderMock).toHaveBeenCalledWith("good", "dark", { oneOff: true });
  expect(renderMock).toHaveBeenCalledWith("bad", "dark");
  // The failing code was tried once for the new scheme and the last valid source once; nothing keeps retrying.
  expect(renderMock.mock.calls.filter(([code, requested]) => code === "bad" && requested === "dark")).toHaveLength(1);
  expect(renderMock.mock.calls.filter(([code, requested]) => code === "good" && requested === "dark")).toHaveLength(1);
});

test("a failed redraw in the new scheme keeps the old svg and its scheme, and is not retried", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderMock.mockImplementation(async (code, requested) =>
    code === "bad" || requested === "dark" ? { ok: false, diagnostics: [PARSE_ERROR] } : { ok: true, svg: `<svg>${code}</svg>`, ms: 1, diagnostics: [], scheme: "light" },
  );
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS * 5);
  expect(result.current).toMatchObject({ svg: "<svg>good</svg>", scheme: "light", status: "error" });
  expect(renderMock.mock.calls.filter(([code, requested]) => code === "good" && requested === "dark")).toHaveLength(1);
  expect(console.error).toHaveBeenCalled();
});

test("an edit during the redraw wins over it", async () => {
  let finishRedraw: (outcome: RenderOutcome) => void = () => undefined;
  renderMock.mockImplementation(async (code, requested) => {
    if (code === "bad") return { ok: false, diagnostics: [PARSE_ERROR] };
    if (code === "good" && requested === "dark") return new Promise<RenderOutcome>((resolve) => (finishRedraw = resolve));
    return { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested };
  });
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "fixed", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => finishRedraw({ ok: true, svg: "<svg>late</svg>", ms: 1, diagnostics: [], scheme: "dark" }));
  expect(result.current).toMatchObject({ svg: "<svg>fixed:dark</svg>", source: "fixed", status: "rendered" });
});

test("a render for the previous scheme that lands after a scheme change is ignored", async () => {
  let finishLight: (outcome: RenderOutcome) => void = () => undefined;
  renderMock.mockImplementationOnce(() => new Promise((resolve) => (finishLight = resolve)));
  renderMock.mockResolvedValueOnce({ ok: true, svg: "<svg>a:dark</svg>", ms: 1, diagnostics: [], scheme: "dark" });
  const { result, rerender } = renderHook(({ scheme }) => useDiagramRender("a", mermaidSyntax, scheme), { initialProps: { scheme: "light" as "light" | "dark" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => finishLight({ ok: true, svg: "<svg>a:light</svg>", ms: 1, diagnostics: [], scheme: "light" }));
  expect(result.current).toMatchObject({ svg: "<svg>a:dark</svg>", scheme: "dark", status: "rendered" });
});

test("a scheme change on empty code stays idle without rendering", async () => {
  const { result, rerender } = renderHook(({ scheme }) => useDiagramRender("  ", mermaidSyntax, scheme), { initialProps: { scheme: "light" as "light" | "dark" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ scheme: "dark" });
  expect(result.current.status).toBe("idle");
  await advance(RENDER_DEBOUNCE_MS);
  expect(renderMock).not.toHaveBeenCalled();
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [], status: "idle", ms: null });
});

test("a theme change on code that never rendered has no earlier source to redraw", async () => {
  renderMock.mockResolvedValue({ ok: false, diagnostics: [PARSE_ERROR] });
  const { result, rerender } = renderHook(({ scheme }) => useDiagramRender("bad", mermaidSyntax, scheme), { initialProps: { scheme: "light" as "light" | "dark" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS * 5);
  expect(renderMock.mock.calls).toEqual([
    ["bad", "light"],
    ["bad", "dark"],
  ]);
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});

test("a block that stays light in a dark frame is not drawn again when its code then fails", async () => {
  renderMock.mockImplementation(async (code, requested) =>
    code === "bad" ? { ok: false, diagnostics: [PARSE_ERROR] } : { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: "light" },
  );
  const { result, rerender } = renderHook(({ code }) => useDiagramRender(code, mermaidSyntax, "dark"), { initialProps: { code: "good" } });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad" });
  await advance(RENDER_DEBOUNCE_MS * 5);
  expect(result.current).toMatchObject({ svg: "<svg>good:dark</svg>", scheme: "light", status: "error" });
  expect(renderMock.mock.calls).toEqual([
    ["good", "dark"],
    ["bad", "dark"],
  ]);
});

test("switching the theme back while the redraw is pending drops the redraw and keeps the first svg", async () => {
  let finishRedraw: (outcome: RenderOutcome) => void = () => undefined;
  renderMock.mockImplementation(async (code, requested) => {
    if (code === "bad") return { ok: false, diagnostics: [PARSE_ERROR] };
    if (code === "good" && requested === "dark") return new Promise<RenderOutcome>((resolve) => (finishRedraw = resolve));
    return { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested };
  });
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => finishRedraw({ ok: true, svg: "<svg>good:dark</svg>", ms: 1, diagnostics: [], scheme: "dark" }));
  expect(result.current).toMatchObject({ svg: "<svg>good:light</svg>", scheme: "light", source: "good", status: "error" });
});

test("a theme change together with a new reset key does not redraw the previous diagram's source", async () => {
  renderMock.mockImplementation(async (code, requested) =>
    code === "good" ? { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested } : { ok: false, diagnostics: [PARSE_ERROR] },
  );
  const { result, rerender } = renderHook(({ code, scheme, key }) => useDiagramRender(code, mermaidSyntax, scheme, key), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark", key: 1 },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light", key: 1 });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "other", scheme: "dark", key: 2 });
  await advance(RENDER_DEBOUNCE_MS * 5);
  expect(renderMock.mock.calls.filter(([code, requested]) => code === "good" && requested === "dark")).toHaveLength(0);
  expect(result.current).toEqual({ svg: null, scheme: null, source: null, diagnostics: [PARSE_ERROR], status: "error", ms: null });
});

test("a redraw that lands in the same tick as a main render that moved the state on is ignored", async () => {
  let finishRedraw: (outcome: RenderOutcome) => void = () => undefined;
  let finishFixed: (outcome: RenderOutcome) => void = () => undefined;
  renderMock.mockImplementation(async (code, requested) => {
    if (code === "bad") return { ok: false, diagnostics: [PARSE_ERROR] };
    if (code === "good" && requested === "dark") return new Promise<RenderOutcome>((resolve) => (finishRedraw = resolve));
    if (code === "fixed") return new Promise<RenderOutcome>((resolve) => (finishFixed = resolve));
    return { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested };
  });
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "dark" });
  rerender({ code: "fixed", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  // Both resolve before React renders again, so the redraw is not cancelled; its update meets the state the main render left.
  await act(async () => {
    finishFixed({ ok: true, svg: "<svg>fixed:dark</svg>", ms: 1, diagnostics: [], scheme: "dark" });
    finishRedraw({ ok: true, svg: "<svg>good:dark</svg>", ms: 1, diagnostics: [], scheme: "dark" });
  });
  expect(result.current).toMatchObject({ svg: "<svg>fixed:dark</svg>", source: "fixed", status: "rendered" });
});

test("a redraw that lands after a main render failed with other code still applies to the same source", async () => {
  let finishRedraw: (outcome: RenderOutcome) => void = () => undefined;
  renderMock.mockImplementation(async (code, requested) => {
    if (code.startsWith("bad")) return { ok: false, diagnostics: [PARSE_ERROR] };
    if (code === "good" && requested === "dark") return new Promise<RenderOutcome>((resolve) => (finishRedraw = resolve));
    return { ok: true, svg: `<svg>${code}:${requested}</svg>`, ms: 1, diagnostics: [], scheme: requested };
  });
  const { result, rerender } = renderHook(({ code, scheme }) => useDiagramRender(code, mermaidSyntax, scheme), {
    initialProps: { code: "good", scheme: "light" as "light" | "dark" },
  });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "light" });
  await advance(RENDER_DEBOUNCE_MS);
  rerender({ code: "bad", scheme: "dark" });
  await advance(RENDER_DEBOUNCE_MS);
  await act(async () => finishRedraw({ ok: true, svg: "<svg>good:dark</svg>", ms: 1, diagnostics: [], scheme: "dark" }));
  expect(result.current).toMatchObject({ svg: "<svg>good:dark</svg>", scheme: "dark", source: "good", status: "error" });
});
