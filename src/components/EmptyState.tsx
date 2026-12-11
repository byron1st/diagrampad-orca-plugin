import type { FileKind } from "../doc/blocks";
import { SYNTAXES } from "../lib/syntax";
import { Icon } from "./Icons";

const FENCES = SYNTAXES.flatMap((syntax) => syntax.fences);

/** Shown when the file has no block to edit; blocks are added in Orca's Source view, never here. */
export default function EmptyState({ kind }: { kind: FileKind }) {
  return (
    <div className="empty-state" role="status">
      <Icon name="file" size={24} />
      {kind === "plantuml" ? (
        <p>
          This file has no <code>@startuml</code> block.
        </p>
      ) : (
        <p>
          This file has no diagram code block. Add a block fenced with{" "}
          {FENCES.map((fence, i) => (
            <span key={fence}>
              {i > 0 && (i === FENCES.length - 1 ? " or " : ", ")}
              <code>```{fence}</code>
            </span>
          ))}{" "}
          in the Source view.
        </p>
      )}
    </div>
  );
}
