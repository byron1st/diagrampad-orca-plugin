import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Icon, type IconName } from "./Icons";

export type MenuEntry =
  | {
      kind: "item";
      label: string;
      onSelect: () => void;
      icon?: IconName;
      /** Leading badge text such as "SVG" (download rows). */
      badge?: string;
      sub?: string;
      hint?: ReactNode;
      danger?: boolean;
      disabled?: boolean;
      /** Makes the item a menuitemradio: true shows the check. */
      checked?: boolean;
    }
  | { kind: "heading"; label: string }
  | { kind: "divider" };

type Props = {
  label: string;
  entries: MenuEntry[];
  onClose: () => void;
  /** Receives focus back when the menu closes with Esc or a selection. */
  triggerRef: RefObject<HTMLElement | null>;
  className?: string;
};

/** role="menu" with roving focus: arrows/Home/End move, Esc/Tab close, outside clicks close. */
export default function Menu({ label, entries, onClose, triggerRef, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const items = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)') ?? [])];

  useEffect(() => {
    const list = items();
    (list.find((item) => item.getAttribute("aria-checked") === "true") ?? list[0])?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [triggerRef]);

  const close = () => {
    onClose();
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(list.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") onClose();
  };

  return (
    <div ref={ref} role="menu" aria-label={label} className={`menu${className ? ` ${className}` : ""}`} onKeyDown={onKeyDown}>
      {entries.map((entry, i) => {
        if (entry.kind === "divider") return <div key={i} role="separator" className="menu-divider" />;
        if (entry.kind === "heading")
          return (
            <div key={i} className="menu-heading" aria-hidden="true">
              {entry.label}
            </div>
          );
        return (
          <button
            key={i}
            type="button"
            role={entry.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={entry.checked}
            tabIndex={-1}
            disabled={entry.disabled}
            className={`menu-item${entry.sub ? " menu-item-tall" : ""}${entry.danger ? " menu-item-danger" : ""}`}
            onClick={() => {
              close();
              entry.onSelect();
            }}
          >
            {entry.checked !== undefined && <span className="menu-check">{entry.checked && <Icon name="check" />}</span>}
            {entry.badge && <span className="menu-badge">{entry.badge}</span>}
            {entry.icon && <Icon name={entry.icon} />}
            <span className="menu-text">
              <span className="menu-label">{entry.label}</span>
              {entry.sub && <span className="menu-sub">{entry.sub}</span>}
            </span>
            {entry.hint && <span className="menu-hint">{entry.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
