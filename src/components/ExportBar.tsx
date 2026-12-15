import type { PreparedPng } from "../lib/export";
import type { ExportFormat } from "../lib/exportActions";
import { IconButton, Spinner } from "./Controls";

/** An export prepared for the Save click. `source` is the diagram source it was drawn from, which is what makes it stale. */
export type PreparedExport =
  | { status: "preparing"; format: ExportFormat }
  | { status: "ready"; format: "svg"; name: string; source: string; svg: string }
  | ({ status: "ready"; format: "png"; name: string; source: string } & PreparedPng);

type Props = {
  prepared: PreparedExport;
  /** True when the diagram source changed after this export was prepared; the export keeps the earlier render. */
  stale: boolean;
  /** Runs inside the Save click: opens the save dialog right away. */
  onSave: () => void;
  onCancel: () => void;
};

/**
 * Step 2 of an export that needs preparing: always for PNG, and for SVG when the preview is dark (the export is drawn
 * light again). The save dialog needs a click and preparing is async, so saving is its own click.
 */
export default function ExportBar({ prepared, stale, onSave, onCancel }: Props) {
  const label = prepared.format.toUpperCase();
  if (prepared.status === "preparing") {
    return (
      <div className="export-bar" role="status">
        <Spinner />
        Preparing {label}…
        <IconButton icon="close" label={`Cancel ${label} export`} onClick={onCancel} />
      </div>
    );
  }
  return (
    <div className="export-bar" role="status">
      <span>
        {label} ready{prepared.format === "png" && ` · ${prepared.width}×${prepared.height}`}
      </span>
      {stale && <span className="export-bar-stale">The diagram changed after this {label} was prepared</span>}
      <button type="button" className="btn btn-primary" onClick={onSave}>
        Save
      </button>
      <IconButton icon="close" label={`Cancel ${label} export`} onClick={onCancel} />
    </div>
  );
}
