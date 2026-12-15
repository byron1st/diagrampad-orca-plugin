import { useEffect, useRef, useState } from "react";
import type { Diagnostic, DiagramSyntax } from "./syntax";

export const RENDER_DEBOUNCE_MS = 200;

export type RenderStatus = "idle" | "rendering" | "rendered" | "error";

export type RenderState = {
  /** Last successfully rendered SVG; kept while the current code has errors. */
  svg: string | null;
  /** Diagnostics of the last render: errors and warnings after a failure, warnings after a success. Kept while the next render is pending. */
  diagnostics: readonly Diagnostic[];
  status: RenderStatus;
  /** Duration of the last successful render. */
  ms: number | null;
};

const NONE: readonly Diagnostic[] = [];

type Stored = RenderState & { code: string; syntax: DiagramSyntax | null; resetKey: unknown };

/**
 * Debounced rendering with the given syntax adapter (the caller decides the syntax; sources are never sniffed). Results of stale renders are ignored (monotonic render id). A new
 * `resetKey` (another diagram opened) drops the previous SVG so the first render shows a placeholder.
 */
export function useDiagramRender(code: string, syntax: DiagramSyntax, resetKey?: unknown): RenderState {
  const [state, setState] = useState<Stored>({ svg: null, diagnostics: NONE, status: "idle", ms: null, code: "", syntax: null, resetKey });
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    const timer = setTimeout(() => {
      if (code.trim() === "") {
        setState({ svg: null, diagnostics: NONE, status: "idle", ms: null, code, syntax, resetKey });
        return;
      }
      // Always light until the app follows the host theme.
      void syntax.render(code, "light").then((result) => {
        if (id !== latest.current) return;
        setState((prev) => {
          const keep = prev.resetKey === resetKey ? prev : { ...prev, svg: null, ms: null };
          return result.ok
            ? { svg: result.svg, diagnostics: result.diagnostics, status: "rendered", ms: result.ms, code, syntax, resetKey }
            : { ...keep, diagnostics: result.diagnostics, status: "error", code, syntax, resetKey };
        });
      });
    }, RENDER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [code, syntax, resetKey]);

  // Until the pending render for this code lands, report "rendering" (and no stale SVG after a reset).
  const reset = state.resetKey !== resetKey;
  const pending = state.code !== code || state.syntax !== syntax;
  return {
    svg: reset ? null : state.svg,
    diagnostics: reset ? NONE : state.diagnostics,
    status: pending || reset ? (code.trim() === "" ? "idle" : "rendering") : state.status,
    ms: reset ? null : state.ms,
  };
}
