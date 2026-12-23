import type { ElkEdgeSection, ElkExtendedEdge, ElkNode, ElkPoint, ElkPort } from "elkjs/lib/elk-api";
import type { CncAttachment, CncComponent, CncConnector, CncModel, CncNode, CncRole } from "../model";
import type { Direction } from "./graph";
import { connectorText, roleText } from "./labels";
import type { Measure } from "./measure";
import { SIZES, TEXT, labelHeight } from "./theme";

/**
 * A connector that joins exactly two ports is a line to the layout: ELK gets one edge from port to port, with a label
 * the size of the pill and its two roles in the middle, so only components (and connectors joining more) are ranked.
 * `restoreLines` then turns the finished edge back into the pill, its roles and its two attachment lines, so the
 * drawing does not know the difference.
 */

type Scope = Pick<CncComponent, "children" | "attachments">;
type End = { port: string; role: CncRole };
type Line = { connector: CncConnector; from: End; to: End };

/** Every line edge's id starts with this; the rest is the connector's path ID. */
const LINE_PREFIX = "line:";

/** Space between a role's symbol and its name, as ELK leaves between a port and its label. */
const LABEL_GAP = 1;

export const attachmentEdgeId = (a: CncAttachment): string => `${a.port}--${a.role}`;

/** The pill's width: its text and the round ends. */
export function pillWidth(c: CncConnector, measure: Measure): number {
  return Math.max(SIZES.connectorWidth, Math.ceil(measure(connectorText(c), TEXT.header)) + SIZES.connectorHeight);
}

const ownerOf = (port: string): string => port.slice(0, port.lastIndexOf("."));

/**
 * The line a connector is laid out as, or null when it stays a node: it has two roles with one attachment each, on two
 * different components. The initiator is the source; two roles of the same direction run in declaration order.
 */
function lineOf(connector: CncConnector, attachments: readonly CncAttachment[]): Line | null {
  if (connector.roles.length !== 2) return null;
  const ends: End[] = [];
  for (const role of connector.roles) {
    const own = attachments.filter((a) => a.role === role.id);
    if (own.length !== 1) return null;
    ends.push({ port: own[0].port, role });
  }
  const [a, b] = ends;
  if (ownerOf(a.port) === ownerOf(b.port)) return null;
  const backward = a.role.direction === "responder" && b.role.direction === "initiator";
  return backward ? { connector, from: b, to: a } : { connector, from: a, to: b };
}

/** Splits a scope into what ELK places as nodes and what it places as lines; `attachments` are those of the nodes. */
export function splitScope(scope: Scope): { nodes: CncNode[]; attachments: CncAttachment[]; lines: Line[] } {
  const nodes: CncNode[] = [];
  const lines: Line[] = [];
  for (const node of scope.children) {
    const line = node.kind === "connector" ? lineOf(node, scope.attachments) : null;
    if (line) lines.push(line);
    else nodes.push(node);
  }
  const drawnAsLine = new Set(lines.flatMap((l) => [l.from.role.id, l.to.role.id]));
  return { nodes, attachments: scope.attachments.filter((a) => !drawnAsLine.has(a.role)), lines };
}

const roleLabelWidth = (role: CncRole, measure: Measure): number => Math.ceil(measure(roleText(role), TEXT.role));

/** What a line needs beside the pill, along the flow, for one role: its symbol and its name. */
function roleRoom(role: CncRole, measure: Measure, direction: Direction): number {
  return SIZES.port + LABEL_GAP + (direction === "RIGHT" ? roleLabelWidth(role, measure) : labelHeight(TEXT.role));
}

/** The edge of a line. Its label is centered on the edge, so the room across the flow is the same on both sides. */
export function lineEdge({ connector, from, to }: Line, measure: Measure, direction: Direction): ElkExtendedEdge {
  const rooms = roleRoom(from.role, measure, direction) + roleRoom(to.role, measure, direction);
  const pill = pillWidth(connector, measure);
  const beside = SIZES.port / 2 + LABEL_GAP;
  const size =
    direction === "RIGHT"
      ? { width: pill + rooms, height: Math.max(SIZES.connectorHeight, 2 * (beside + labelHeight(TEXT.role))) }
      : { width: Math.max(pill, 2 * (beside + Math.max(roleLabelWidth(from.role, measure), roleLabelWidth(to.role, measure)))), height: SIZES.connectorHeight + rooms };
  return {
    id: LINE_PREFIX + connector.id,
    sources: [from.port],
    targets: [to.port],
    labels: [{ text: connectorText(connector), ...size, layoutOptions: { "elk.edgeLabels.inline": "true", "elk.edgeLabels.placement": "CENTER" } }],
  };
}

/** Along the flow (`main`) and across it (`cross`), so the geometry below is written once for both directions. */
type Axes = { main: "x" | "y"; cross: "x" | "y"; length: "width" | "height"; breadth: "width" | "height" };
const AXES: Record<Direction, Axes> = {
  RIGHT: { main: "x", cross: "y", length: "width", breadth: "height" },
  DOWN: { main: "y", cross: "x", length: "height", breadth: "width" },
};

/** Float noise ELK leaves in its coordinates. */
const EPSILON = 0.01;

function isOn(p: ElkPoint, a: ElkPoint, b: ElkPoint): boolean {
  const within = (axis: "x" | "y"): boolean => p[axis] >= Math.min(a[axis], b[axis]) - EPSILON && p[axis] <= Math.max(a[axis], b[axis]) + EPSILON;
  return within("x") && within("y");
}

/**
 * Index of the straight run that carries the label: a run along the flow past `middle`, the label's center. A line that
 * doubles back passes `middle` more than once, so the run nearest to the label's center across the flow is the one.
 */
function labelRun(path: readonly ElkPoint[], { main, cross }: Axes, middle: number, center: number): number {
  let best = -1;
  for (const [i, p] of path.slice(0, -1).entries()) {
    const next = path[i + 1];
    const passes = Math.abs(p[cross] - next[cross]) < EPSILON && Math.min(p[main], next[main]) < middle && Math.max(p[main], next[main]) > middle;
    if (passes && (best === -1 || Math.abs(p[cross] - center) < Math.abs(path[best][cross] - center))) best = i;
  }
  return best;
}

/** An attachment line along `points`, which run from `source` to `target`, with the junctions that lie on it. */
function attachmentLine(end: End, [source, target]: [string, string], points: ElkPoint[], junctions: readonly ElkPoint[]): ElkExtendedEdge {
  const id = attachmentEdgeId({ port: end.port, role: end.role.id });
  const section: ElkEdgeSection = { id: `${id}:0`, startPoint: points[0], bendPoints: points.slice(1, -1), endPoint: points[points.length - 1] };
  const junctionPoints = junctions.filter((j) => points.slice(1).some((p, i) => isOn(j, points[i], p)));
  return { id, sources: [source], targets: [target], sections: [section], junctionPoints };
}

/** The role's symbol against the pill at `at` (its corner), and its name where ELK would put it: outside, beside the line. */
function rolePort(role: CncRole, at: ElkPoint, before: boolean, measure: Measure, direction: Direction): ElkPort {
  const width = roleLabelWidth(role, measure);
  const height = labelHeight(TEXT.role);
  const past = SIZES.port + LABEL_GAP;
  const label =
    direction === "RIGHT" ? { x: before ? at.x - LABEL_GAP - width : at.x + past, y: at.y + past } : { x: at.x + past, y: before ? at.y - LABEL_GAP - height : at.y + past };
  return { id: role.id, ...at, width: SIZES.port, height: SIZES.port, labels: [{ text: roleText(role), width, height, ...label }] };
}

/** The pill with its roles, and the two attachment lines, of one laid-out line edge. */
function restoreLine({ connector, from, to }: Line, edge: ElkExtendedEdge, measure: Measure, direction: Direction): { node: ElkNode; edges: ElkExtendedEdge[] } {
  const { main, cross, length, breadth } = AXES[direction];
  const label = edge.labels?.[0];
  const start = label?.[main];
  const extent = label?.[length];
  const side = label?.[cross];
  const thickness = label?.[breadth];
  if (start === undefined || extent === undefined || side === undefined || thickness === undefined) throw new Error(`ELK returned no place for connector ${connector.id}`);
  const path = (edge.sections ?? []).flatMap((s) => [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]);
  const run = labelRun(path, AXES[direction], start + extent / 2, side + thickness / 2);
  if (run === -1) throw new Error(`ELK returned no route through connector ${connector.id}`);

  // A line against the flow (it closes a cycle) meets the pill from its far side, so its roles change places.
  const forward = path[run + 1][main] > path[run][main];
  const [first, last] = forward ? [from, to] : [to, from];
  const at = (m: number, c: number): ElkPoint => (direction === "RIGHT" ? { x: m, y: c } : { x: c, y: m });
  const axis = path[run][cross];
  const pill = { width: pillWidth(connector, measure), height: SIZES.connectorHeight };
  const near = start + roleRoom(first.role, measure, direction);
  const far = near + pill[length];
  const node: ElkNode = {
    id: connector.id,
    ...at(near, axis - pill[breadth] / 2),
    ...pill,
    ports: [
      rolePort(first.role, at(near - SIZES.port, axis - SIZES.port / 2), true, measure, direction),
      rolePort(last.role, at(far, axis - SIZES.port / 2), false, measure, direction),
    ],
  };
  const [enter, leave] = forward ? [near - SIZES.port, far + SIZES.port] : [far + SIZES.port, near - SIZES.port];
  const junctions = edge.junctionPoints ?? [];
  return {
    node,
    edges: [
      attachmentLine(from, [from.port, from.role.id], [...path.slice(0, run + 1), at(enter, axis)], junctions),
      attachmentLine(to, [to.role.id, to.port], [at(leave, axis), ...path.slice(run + 1)], junctions),
    ],
  };
}

function restoreScope(scope: Scope, laidOut: ElkNode, measure: Measure, direction: Direction): ElkNode {
  const edges = new Map((laidOut.edges ?? []).map((e) => [e.id, e]));
  const byId = new Map(scope.children.map((c) => [c.id, c]));
  const children = (laidOut.children ?? []).map((node) => {
    const child = byId.get(node.id);
    return child?.kind === "component" && child.children.length > 0 ? restoreScope(child, node, measure, direction) : node;
  });
  for (const line of splitScope(scope).lines) {
    const id = LINE_PREFIX + line.connector.id;
    const edge = edges.get(id);
    if (!edge) throw new Error(`ELK returned no line for connector ${line.connector.id}`);
    edges.delete(id);
    const restored = restoreLine(line, edge, measure, direction);
    children.push(restored.node);
    for (const e of restored.edges) edges.set(e.id, e);
  }
  return { ...laidOut, children, edges: [...edges.values()] };
}

/** The layout with every line edge back as a connector node with roles and attachment edges (ROOT coordinates). */
export function restoreLines(model: CncModel, layout: ElkNode, measure: Measure, direction: Direction): ElkNode {
  return restoreScope(model, layout, measure, direction);
}
