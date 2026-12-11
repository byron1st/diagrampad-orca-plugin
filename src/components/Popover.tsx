import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";

type Props = {
  label: string;
  onClose: () => void;
  /** Receives focus back when the popover closes with Esc. */
  triggerRef: RefObject<HTMLElement | null>;
  /**
   * The popover opens below this element, left edges aligned; fixed, so scroll boxes do not clip it.
   * Without one it opens below the element it is rendered in.
   */
  anchorRef?: RefObject<HTMLElement | null>;
  offset?: number;
  className?: string;
  children: ReactNode;
};

/** A non-modal dialog under its anchor: Esc closes and returns focus, outside clicks close. */
export default function Popover({ label, onClose, triggerRef, anchorRef, offset = 8, className, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [position, setPosition] = useState<CSSProperties>({ position: "fixed" });
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Placed before paint, so there is no flash; it stays visible so autoFocus inside works.
  useLayoutEffect(() => {
    const place = () => {
      const anchor = (anchorRef ? anchorRef.current : ref.current?.parentElement)?.getBoundingClientRect();
      if (!anchor) return;
      const width = ref.current?.offsetWidth ?? 0;
      // Keep it on screen when the anchor sits near the right edge.
      const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
      setPosition({ position: "fixed", left, top: anchor.bottom + offset });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchorRef, offset]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || triggerRef.current?.contains(target)) return;
      // A toast's Undo or Retry leaves the popover open.
      if (target instanceof Element && target.closest(".toast")) return;
      onCloseRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [triggerRef]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    // Focus first: onClose may forget the trigger.
    triggerRef.current?.focus();
    onClose();
  };

  return (
    <div ref={ref} role="dialog" aria-label={label} className={`popover${className ? ` ${className}` : ""}`} style={position} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}
