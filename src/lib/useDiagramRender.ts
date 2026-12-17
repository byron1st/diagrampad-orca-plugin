import { useEffect, useRef, useState } from "react";
import type { DiagramScheme } from "./diagramTheme";
import type { Diagnostic, DiagramSyntax } from "./syntax";

export const RENDER_DEBOUNCE_MS = 200;

export type RenderStatus = "idle" | "rendering" | "rendered" | "error";

export type RenderState = {
  /** Last successfully rendered SVG; kept while the current code has errors. */
  svg: string | null;
  /** The scheme `svg` was drawn in: "light" for a block that cannot take a dark theme, even when dark was requested. Null without an svg. */
  scheme: DiagramScheme | null;
  /** The source `svg` was rendered from, which differs from the current code while the code has errors. Null without an svg. */
  source: string | null;
  /** Diagnostics of the last render: errors and warnings after a failure, warnings after a success. Kept while the next render is pending. */
  diagnostics: readonly Diagnostic[];
  status: RenderStatus;
  /** Duration of the last successful render. */
  ms: number | null;
};

const NONE: readonly Diagnostic[] = [];

/** `requested` is the scheme of the last result; `shownFor` the scheme that was requested when `svg` was drawn. */
type Stored = RenderState & { code: string; syntax: DiagramSyntax | null; resetKey: unknown; requested: DiagramScheme; shownFor: DiagramScheme | null };

/**
 * Debounced rendering with the given syntax adapter (the caller decides the syntax; sources are never sniffed). Results of stale renders are ignored (monotonic render id). A new
 * `resetKey` (another diagram opened) drops the previous SVG so the first render shows a placeholder. A new `scheme` renders the current code again; while the code has
 * errors, the last valid source is drawn again in the new scheme so the preview follows the theme and the errors stay.
 */
export function useDiagramRender(code: string, syntax: DiagramSyntax, scheme: DiagramScheme, resetKey?: unknown): RenderState {
  const [state, setState] = useState<Stored>({
    svg: null,
    scheme: null,
    source: null,
    diagnostics: NONE,
    status: "idle",
    ms: null,
    code: "",
    syntax: null,
    resetKey,
    requested: scheme,
    shownFor: null,
  });
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    const timer = setTimeout(() => {
      if (code.trim() === "") {
        setState({ svg: null, scheme: null, source: null, diagnostics: NONE, status: "idle", ms: null, code, syntax, resetKey, requested: scheme, shownFor: null });
        return;
      }
      void syntax.render(code, scheme).then((result) => {
        if (id !== latest.current) return;
        setState((prev) => {
          const keep: Stored = prev.resetKey === resetKey ? prev : { ...prev, svg: null, scheme: null, source: null, ms: null, shownFor: null };
          return result.ok
            ? { svg: result.svg, scheme: result.scheme, source: code, diagnostics: result.diagnostics, status: "rendered", ms: result.ms, code, syntax, resetKey, requested: scheme, shownFor: scheme }
            : { ...keep, diagnostics: result.diagnostics, status: "error", code, syntax, resetKey, requested: scheme };
        });
      });
    }, RENDER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [code, syntax, resetKey, scheme]);

  // The code fails and the theme changed since the shown SVG was drawn: draw that SVG's source again in the new scheme.
  // Any new state cancels this; a failed redraw keeps the old SVG (its own scheme still sets the paper) and is not retried.
  useEffect(() => {
    const { source, shownFor, syntax: shownSyntax } = state;
    if (state.status !== "error" || !source || !shownSyntax || shownFor === scheme || state.resetKey !== resetKey) return;
    let cancelled = false;
    // One-off: the main effect renders the failing code in the same scheme, and neither may take the other's result.
    void shownSyntax.render(source, scheme, { oneOff: true }).then((result) => {
      if (cancelled) return;
      if (!result.ok) console.error("[diagrampad] Failed to draw the last valid render in the new theme", result.diagnostics);
      // A main render that landed in the same tick moved the state on (the effect's cancel only runs after the next render).
      setState((prev) => {
        if (prev.source !== source || prev.status !== "error" || prev.resetKey !== resetKey) return prev;
        return { ...prev, ...(result.ok ? { svg: result.svg, scheme: result.scheme } : {}), shownFor: scheme };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [state, scheme, resetKey]);

  // Until the pending render for this code and scheme lands, report "rendering" (and no stale SVG after a reset).
  const reset = state.resetKey !== resetKey;
  const pending = state.code !== code || state.syntax !== syntax || state.requested !== scheme;
  return {
    svg: reset ? null : state.svg,
    scheme: reset ? null : state.scheme,
    source: reset ? null : state.source,
    diagnostics: reset ? NONE : state.diagnostics,
    status: pending || reset ? (code.trim() === "" ? "idle" : "rendering") : state.status,
    ms: reset ? null : state.ms,
  };
}
