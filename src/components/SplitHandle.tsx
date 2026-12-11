import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/** Minimum pane width side by side. */
export const MIN_PANE_PX = 320;
/** Minimum pane height when stacked. */
export const MIN_STACKED_PANE_PX = 160;
const KEY_STEP_PX = 16;

type Props = {
  /** Editor share of the container size, 0..1. */
  ratio: number;
  onChange: (ratio: number) => void;
  /** Called once when a drag or a key step ends, with the final ratio (to persist it). */
  onCommit?: (ratio: number) => void;
  /** The element holding both panes; its width (vertical) or height (horizontal) is the total. */
  containerRef: RefObject<HTMLElement | null>;
  /** "vertical" divides side-by-side panes, "horizontal" divides stacked panes. */
  orientation?: "vertical" | "horizontal";
};

/** Clamps an editor size so both panes stay at least `minPx` (width side by side, height stacked). */
export function clampRatio(editorPx: number, totalPx: number, minPx: number = MIN_PANE_PX): number {
  if (totalPx <= 2 * minPx) return 0.5;
  const px = Math.min(Math.max(editorPx, minPx), totalPx - minPx);
  return px / totalPx;
}

export default function SplitHandle({ ratio, onChange, onCommit, containerRef, orientation = "vertical" }: Props) {
  const latest = useRef(ratio);
  const dragging = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  const horizontal = orientation === "horizontal";
  const minPx = horizontal ? MIN_STACKED_PANE_PX : MIN_PANE_PX;
  const [back, forward] = horizontal ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];

  const total = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    return (horizontal ? rect?.height : rect?.width) ?? 0;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === back ? -KEY_STEP_PX : event.key === forward ? KEY_STEP_PX : 0;
    if (step === 0) return;
    event.preventDefault();
    const size = total();
    const next = clampRatio(ratio * size + step, size, minPx);
    onChange(next);
    onCommit?.(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragging.current = true;
    latest.current = ratio;
    event.currentTarget.setPointerCapture(event.pointerId);
    ref.current?.classList.add("split-handle-dragging");
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    latest.current = horizontal ? clampRatio(event.clientY - rect.top, rect.height, minPx) : clampRatio(event.clientX - rect.left, rect.width, minPx);
    onChange(latest.current);
  };

  const stop = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
    ref.current?.classList.remove("split-handle-dragging");
    onCommit?.(latest.current);
  };

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation={orientation}
      aria-label="Resize editor and preview"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      tabIndex={0}
      className={`split-handle${horizontal ? " split-handle-horizontal" : ""}`}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
    />
  );
}
