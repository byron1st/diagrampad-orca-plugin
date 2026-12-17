import { useRef } from "react";
import { pngSize } from "../lib/export";
import { Icon } from "./Icons";
import Menu from "./Menu";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The last valid render; both entries are disabled without one. */
  svg: string | null;
  /** Runs inside the menu item's click: saves right away from a light preview, otherwise prepares the SVG for the save bar. */
  onSaveSvg: () => void;
  /** Starts the PNG conversion; the save bar opens the dialog once it is ready. */
  onPreparePng: () => void;
};

export default function ExportMenu({ open, onOpenChange, svg, onSaveSvg, onPreparePng }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  // Parsing the SVG is only needed for the menu's PNG size line.
  const size = open && svg ? pngSize(svg) : null;
  const noRender = !svg;

  return (
    <div className="menu-anchor">
      <button
        ref={trigger}
        type="button"
        className="btn btn-secondary export-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <Icon name="download" />
        Export
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <Menu
          label="Export"
          className="export-menu"
          triggerRef={trigger}
          onClose={() => onOpenChange(false)}
          entries={[
            {
              kind: "item",
              badge: "SVG",
              label: "SVG file",
              sub: "Vector, sharp at any size",
              disabled: noRender,
              onSelect: onSaveSvg,
            },
            {
              kind: "item",
              badge: "PNG",
              label: "PNG image…",
              sub: size ? `2× on white · ${size.width} × ${size.height} px` : "2× on white",
              disabled: noRender,
              onSelect: onPreparePng,
            },
          ]}
        />
      )}
    </div>
  );
}
