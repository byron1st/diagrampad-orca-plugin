import type { ElkNode } from "elkjs/lib/elk-api";
import type { CncModel } from "../model";
import { restoreLines } from "./connectorLines";
import type { ElkLoader } from "./elkLoader";
import { buildElkGraph } from "./graph";
import type { Measure } from "./measure";

/** The widest a left-to-right layout may be, as width per height, before the model is laid out top-down instead. */
const MAX_ASPECT = 2;

/** True when the laid-out root is wider than `MAX_ASPECT`:1 (exactly that is not). No division: an empty root is 0x0. */
export function isTooWide({ width = 0, height = 0 }: { width?: number; height?: number }): boolean {
  return width > MAX_ASPECT * height;
}

/**
 * Lays the model out `RIGHT`, and again `DOWN` when that comes out too wide; the `DOWN` result is taken whatever its
 * shape. Connectors ELK placed as lines come back as nodes, so the result has every instance. The first graph is built before ELK is loaded, so a measuring failure never loads it.
 */
export async function layoutCnc(model: CncModel, measure: Measure, loadElk: ElkLoader): Promise<ElkNode> {
  const graph = buildElkGraph(model, measure);
  const elk = await loadElk();
  const right = await elk.layout(graph);
  if (!isTooWide(right)) return restoreLines(model, right, measure, "RIGHT");
  // elkjs fills the graph it is given in place, so the second run needs a fresh one.
  return restoreLines(model, await elk.layout(buildElkGraph(model, measure, "DOWN")), measure, "DOWN");
}
