import type { PreparedPng } from "../lib/export";
import { IconButton, Spinner } from "./Controls";

export type PngExport =
  | { status: "preparing" }
  | ({ status: "ready"; name: string; svg: string } & PreparedPng);

type Props = {
  png: PngExport;
  /** True when the diagram changed after the PNG was prepared; the PNG keeps the earlier render. */
  stale: boolean;
  /** Runs inside the Save click: opens the save dialog right away. */
  onSave: () => void;
  onCancel: () => void;
};

/** Step 2 of the PNG export. The save dialog needs a click, and the PNG conversion is async, so saving is its own click. */
export default function PngSaveBar({ png, stale, onSave, onCancel }: Props) {
  if (png.status === "preparing") {
    return (
      <div className="png-bar" role="status">
        <Spinner />
        Preparing PNG…
        <IconButton icon="close" label="Cancel PNG export" onClick={onCancel} />
      </div>
    );
  }
  return (
    <div className="png-bar" role="status">
      <span>
        PNG ready · {png.width}×{png.height}
      </span>
      {stale && <span className="png-bar-stale">The diagram changed after this PNG was prepared</span>}
      <button type="button" className="btn btn-primary" onClick={onSave}>
        Save
      </button>
      <IconButton icon="close" label="Cancel PNG export" onClick={onCancel} />
    </div>
  );
}
