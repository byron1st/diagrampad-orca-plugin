import type { KeyboardEvent } from "react";
import type { Layout, Pane } from "../lib/settings";
import { Icon, type IconName } from "./Icons";

const LAYOUTS: { layout: Layout; label: string; icon: IconName }[] = [
  { layout: "columns", label: "Side by side", icon: "layoutColumns" },
  { layout: "rows", label: "Stacked", icon: "layoutRows" },
  { layout: "single", label: "Single pane", icon: "layoutSingle" },
];

/** Header segmented control choosing the editor layout. */
export function LayoutSwitcher({ layout, onChange }: { layout: Layout; onChange: (layout: Layout) => void }) {
  return (
    <div role="group" aria-label="Layout" className="segmented">
      {LAYOUTS.map((item) => (
        <button
          key={item.layout}
          type="button"
          className="segmented-item segmented-icon"
          aria-label={item.label}
          title={item.label}
          aria-pressed={layout === item.layout}
          onClick={() => onChange(item.layout)}
        >
          <Icon name={item.icon} />
        </button>
      ))}
    </div>
  );
}

type PaneTabsProps = {
  pane: Pane;
  onSelect: (pane: Pane) => void;
  /** The source has a parse error; flagged on the Source tab while Preview shows. */
  sourceError: boolean;
};

/** Source / Preview tabs replacing the pane title in the single-pane layout. */
export function PaneTabs({ pane, onSelect, sourceError }: PaneTabsProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    onSelect(pane === "source" ? "preview" : "source");
  };
  const tab = (value: Pane, label: string) => (
    <button
      type="button"
      role="tab"
      className="segmented-item segmented-tab"
      aria-selected={pane === value}
      tabIndex={pane === value ? 0 : -1}
      onClick={() => onSelect(value)}
    >
      {label}
      {value === "source" && sourceError && pane === "preview" && <span role="img" aria-label="has errors" className="tab-error-dot" />}
    </button>
  );
  return (
    <div role="tablist" aria-label="Pane" className="segmented" onKeyDown={onKeyDown}>
      {tab("source", "Source")}
      {tab("preview", "Preview")}
    </div>
  );
}
