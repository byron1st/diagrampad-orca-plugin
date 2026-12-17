import type { ReactNode } from "react";
import { Chip } from "./Controls";

type Props = {
  picker: ReactNode;
  /** Syntax label, e.g. "Mermaid". */
  syntaxLabel: string | null;
  /** Diagram type chip, e.g. "flowchart · TD". */
  chip: string | null;
  readOnly: boolean;
  exportBar: ReactNode;
  layout: ReactNode;
  exportMenu: ReactNode;
};

/** Block picker | syntax and type chips | export progress | layout controls | Export menu. */
export default function Toolbar({ picker, syntaxLabel, chip, readOnly, exportBar, layout, exportMenu }: Props) {
  return (
    <header className="toolbar" role="toolbar" aria-label="Diagram">
      {picker}
      {syntaxLabel && <Chip className="chip-pill">{syntaxLabel}</Chip>}
      {chip && <Chip className="chip-pill">{chip}</Chip>}
      {readOnly && <Chip className="chip-pill chip-readonly">Read-only</Chip>}
      <span className="grow" />
      {exportBar}
      {layout}
      {exportMenu}
    </header>
  );
}
