import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from "react-zoom-pan-pinch";
import { PALETTES, type DiagramScheme } from "../lib/diagramTheme";
import { IconButton } from "./Controls";
import { Icon } from "./Icons";

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
const ZOOM_STEP = 0.1;
const ANIMATION_MS = 150;
/** Wheel zoom per deltaY pixel; one event counts at most WHEEL_DELTA_LIMIT pixels (≈ 11% per notch). */
const WHEEL_ZOOM_SPEED = 0.007;
const WHEEL_DELTA_LIMIT = 15;

export type PreviewHandle = { zoomIn: () => void; zoomOut: () => void; fit: () => void };

type Props = {
  svg: string | null;
  /** The scheme `svg` was drawn in; its paper color sits behind the diagram. */
  scheme: DiagramScheme;
  /** True while the current source fails to render (the svg is then the last valid one). */
  hasError: boolean;
  /** True until the first render of the open diagram lands. */
  loading: boolean;
  /** Changes whenever a diagram is opened or created; the next render is fitted to the view. */
  fitKey: number;
  /** Extra pane-header actions. */
  actions?: ReactNode;
  style?: CSSProperties;
  /** Rendered first inside the pane (the split handle). */
  before?: ReactNode;
  /** Changes with the editor layout; the diagram is fitted to the new size once. */
  layout?: string;
  /** Replaces the "Preview" title (the pane tabs in the single-pane layout). */
  title?: ReactNode;
  /** Hidden but kept mounted, so zoom/pan survive; fits requested meanwhile run when shown. */
  hidden?: boolean;
};

/**
 * Mermaid emits width="100%" with a max-width style; give the displayed copy its natural
 * pixel size so zoom levels are meaningful. Only the DOM node changes, never the SVG string.
 */
function showAtNaturalSize(el: SVGSVGElement): void {
  const viewBox = el.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || viewBox.some((n) => !Number.isFinite(n))) return;
  el.setAttribute("width", String(viewBox[2]));
  el.setAttribute("height", String(viewBox[3]));
  el.style.maxWidth = "none";
}

export function stepZoom(scale: number, direction: 1 | -1): number {
  const next = Math.round((scale + direction * ZOOM_STEP) * 10) / 10;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
}

/** Scale after one wheel event: proportional to deltaY, capped per event so a mouse notch stays small. */
export function wheelZoom(scale: number, deltaY: number): number {
  const delta = Math.max(-WHEEL_DELTA_LIMIT, Math.min(WHEEL_DELTA_LIMIT, deltaY));
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale * Math.exp(-delta * WHEEL_ZOOM_SPEED)));
}

const Preview = forwardRef<PreviewHandle, Props>(function Preview(
  { svg, scheme, hasError, loading, fitKey, actions, style, before, layout, title, hidden = false },
  ref,
) {
  const zoomRef = useRef<ReactZoomPanPinchRef>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pendingFit = useRef(true);
  const lastFitKey = useRef(fitKey);
  const lastType = useRef<string | null>(null);
  const lastLayout = useRef(layout);
  // A hidden pane has no size to fit to, so a fit requested while hidden waits until it shows.
  const fitWhenShown = useRef(false);
  const [scale, setScale] = useState(1);
  const [panning, setPanning] = useState(false);
  const zoomTarget = useRef<{ scale: number; at: number } | null>(null);

  // Computed from the live DOM instead of fitToView, whose cached content size lags right after
  // the SVG is replaced. Animate by default: an animationTime of 0 does not cancel an in-flight
  // zoom animation, which would then overwrite the fitted transform. False when there is nothing
  // to measure (no SVG yet, or the pane is hidden).
  const fit = (animationTime = ANIMATION_MS): boolean => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content || content.offsetWidth === 0 || content.offsetHeight === 0) return false;
    const { clientWidth: width, clientHeight: height } = viewport;
    const next = Math.max(MIN_ZOOM, Math.min(1, width / content.offsetWidth, height / content.offsetHeight));
    const x = (width - content.offsetWidth * next) / 2;
    const y = (height - content.offsetHeight * next) / 2;
    void zoomRef.current?.setTransform(x, y, next, animationTime);
    return true;
  };

  // Zooms around the viewport center in fixed ±10% steps.
  const zoomBy = (direction: 1 | -1) => {
    const api = zoomRef.current;
    const viewport = viewportRef.current;
    if (!api || !viewport) return;
    const { positionX, positionY, scale: current } = api.instance.state;
    // Rapid clicks step from the scale still being animated to, not the mid-animation one.
    const pending = zoomTarget.current;
    const base = pending && performance.now() - pending.at < ANIMATION_MS + 50 ? pending.scale : current;
    const next = stepZoom(base, direction);
    zoomTarget.current = { scale: next, at: performance.now() };
    const cx = viewport.clientWidth / 2;
    const cy = viewport.clientHeight / 2;
    const ratio = next / current;
    void api.setTransform(cx - (cx - positionX) * ratio, cy - (cy - positionY) * ratio, next, ANIMATION_MS);
  };

  // A pending fit waits for the next SVG after opening a diagram. If the code did not change, no
  // new SVG arrives, so any user zoom/pan cancels the pending fit to keep it from firing on a
  // later edit.
  const cancelPendingFit = () => {
    pendingFit.current = false;
  };

  // The library's wheel zoom adds step × |deltaY| per event, which jumps by 100%+ per mouse notch.
  // Zoom around the pointer instead; listening non-passively lets the page scroll be prevented.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const api = zoomRef.current;
      const wrapper = api?.instance.wrapperComponent;
      // A running button zoom animation would overwrite an instant wheel transform.
      if (!api || !wrapper || api.instance.isAnimating) return;
      cancelPendingFit();
      const { positionX, positionY, scale: current } = api.instance.state;
      const next = wheelZoom(current, event.deltaY);
      if (next === current) return;
      const rect = wrapper.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const ratio = next / current;
      void api.setTransform(px - (px - positionX) * ratio, py - (py - positionY) * ratio, next, 0);
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  useImperativeHandle(ref, () => ({
    zoomIn: () => {
      cancelPendingFit();
      zoomBy(1);
    },
    zoomOut: () => {
      cancelPendingFit();
      zoomBy(-1);
    },
    fit: () => {
      cancelPendingFit();
      fit();
    },
  }));

  useLayoutEffect(() => {
    if (lastFitKey.current === fitKey) return;
    lastFitKey.current = fitKey;
    pendingFit.current = true;
    fit();
  }, [fitKey]);

  useLayoutEffect(() => {
    const el = contentRef.current?.querySelector("svg");
    if (!el) return;
    showAtNaturalSize(el);
    // Mermaid names the diagram type in aria-roledescription; a different type is a new layout.
    const type = el.getAttribute("aria-roledescription");
    const typeChanged = lastType.current !== null && type !== lastType.current;
    lastType.current = type;
    // Re-renders from editing keep the current zoom/pan; a newly opened diagram or type is fitted.
    if (pendingFit.current || typeChanged) {
      pendingFit.current = false;
      // Instant: the library cancels running animations when the new SVG resizes the content.
      if (!fit(0)) fitWhenShown.current = true;
    }
  }, [svg]);

  // A layout switch fits once; afterwards the user's zoom is kept.
  useLayoutEffect(() => {
    if (lastLayout.current !== layout) {
      lastLayout.current = layout;
      fitWhenShown.current = true;
    }
    if (fitWhenShown.current && !hidden) {
      fitWhenShown.current = false;
      // Instant: the library cancels running animations when the pane resizes. Without an SVG
      // yet, the first one to arrive is fitted instead.
      if (!fit(0)) pendingFit.current = true;
    }
  }, [layout, hidden]);

  return (
    <section className="pane preview-pane" aria-label="Preview" style={style} hidden={hidden}>
      {before}
      <div className="pane-header">
        {title ?? <span className="pane-title">Preview</span>}
        <span className="grow" />
        {actions}
      </div>
      <div
        ref={viewportRef}
        className={`preview-canvas${panning ? " preview-panning" : ""}`}
        data-testid="preview-viewport"
        // Pointer capture keeps a pan tracking the pointer outside the frame; the cursor shows grab / grabbing.
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) return;
          if ((event.target as Element).closest("button")) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setPanning(true);
        }}
        onPointerUp={(event) => {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
          setPanning(false);
        }}
        onPointerCancel={() => setPanning(false)}
      >
        {hasError && (
          <div className="stale-pill" role="status">
            <Icon name="alert" size={14} />
            Showing last valid render
          </div>
        )}
        {loading && !svg && (
          <div className="skeleton" aria-hidden="true" data-testid="preview-skeleton">
            <span className="skeleton-block skeleton-top" />
            <span className="skeleton-line" />
            <span className="skeleton-row">
              <span className="skeleton-block" />
              <span className="skeleton-block" />
            </span>
          </div>
        )}
        <TransformWrapper
          ref={zoomRef}
          minScale={MIN_ZOOM}
          maxScale={MAX_ZOOM}
          limitToBounds={false}
          wheel={{ disabled: true }}
          panning={{ allowLeftClickPan: true, allowMiddleClickPan: true, velocityDisabled: true }}
          doubleClick={{ disabled: true }}
          onPanningStart={cancelPendingFit}
          onPinchStart={cancelPendingFit}
          // Re-render only when the displayed percentage changes, not on every animation frame.
          onTransform={(_ref, state) =>
            setScale((prev) => (Math.round(prev * 100) === Math.round(state.scale * 100) ? prev : state.scale))
          }
        >
          <TransformComponent wrapperClass="preview-wrapper" contentClass="preview-content">
            {/* Adapters return sanitized SVG: mermaid.render with securityLevel "strict" and no external images, PlantUML and C&C through sanitizeSvg. */}
            {svg && (
              <div
                ref={contentRef}
                className={`preview-svg${hasError ? " preview-svg-stale" : ""}`}
                data-testid="preview-svg"
                style={{ background: PALETTES[scheme].paper }}
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            )}
          </TransformComponent>
        </TransformWrapper>
        <p className="preview-hint">Scroll to zoom</p>
        <div role="toolbar" aria-label="Zoom" className="zoom-toolbar">
          <IconButton icon="minus" label="Zoom out" disabled={Math.round(scale * 100) <= MIN_ZOOM * 100} onClick={() => {
            cancelPendingFit();
            zoomBy(-1);
          }} />
          <button
            type="button"
            className="zoom-level"
            aria-label={`${Math.round(scale * 100)}%, Reset zoom to 100%`}
            onClick={() => {
              cancelPendingFit();
              void zoomRef.current?.centerView(1, ANIMATION_MS);
            }}
          >
            <span data-testid="zoom-level">{Math.round(scale * 100)}%</span>
          </button>
          <IconButton icon="zoomIn" label="Zoom in" disabled={Math.round(scale * 100) >= MAX_ZOOM * 100} onClick={() => {
            cancelPendingFit();
            zoomBy(1);
          }} />
          <span className="toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="btn btn-ghost zoom-fit"
            onClick={() => {
              cancelPendingFit();
              fit();
            }}
          >
            <Icon name="fit" />
            Fit
          </button>
        </div>
      </div>
    </section>
  );
});

export default Preview;
