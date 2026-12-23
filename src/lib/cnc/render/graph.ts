import type { ElkExtendedEdge, ElkNode, ElkPort, LayoutOptions } from "elkjs/lib/elk-api";
import type { CncAttachment, CncBinding, CncComponent, CncConnector, CncModel, CncNode, CncRole, CncStyle } from "../model";
import { attachmentEdgeId, lineEdge, pillWidth, splitScope } from "./connectorLines";
import { componentText, portText, roleText } from "./labels";
import type { Measure } from "./measure";
import { SIZES, TEXT, labelHeight } from "./theme";

/** Which way the graph flows. `layoutCnc` picks it from the result; the DSL cannot set it. */
export type Direction = "RIGHT" | "DOWN";

/**
 * A cycle nothing enters from outside starts at its first declared instance (the default `GREEDY` breaks ties at random).
 * A root option does not reach inside a composite, so each composite node carries it too.
 */
const CYCLE_BREAKING: LayoutOptions = { "elk.layered.cycleBreaking.strategy": "DEPTH_FIRST" };

/**
 * Centers a node over what it connects to; the default prefers straight lines, which pulls a parent over its first child.
 * Each composite carries it too, for its own children.
 */
const NODE_PLACEMENT: LayoutOptions = { "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED" };

/** DSL 7 "ELK input": not set by the DSL. All fixed except the direction, which is the default here. */
export const ROOT_OPTIONS: LayoutOptions = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.hierarchyHandling": "INCLUDE_CHILDREN",
  "elk.portConstraints": "FREE",
  ...CYCLE_BREAKING,
  ...NODE_PLACEMENT,
  // The paper's margin, so the root's size is the drawing's size and its aspect ratio can be judged from it.
  "elk.padding": `[top=${SIZES.margin},left=${SIZES.margin},bottom=${SIZES.margin},right=${SIZES.margin}]`,
  // Absolute coordinates for every shape and edge, so the drawing needs no parent offsets.
  "json.shapeCoords": "ROOT",
  "json.edgeCoords": "ROOT",
};

/** Every bind edge's id starts with this; an attachment edge's never does. */
export const BIND_PREFIX = "bind:";

export function isBindEdge(edge: { id?: string }): boolean {
  return edge.id?.startsWith(BIND_PREFIX) ?? false;
}

/** The role's connector style rides along, so attachment lines can follow it. */
type Role = Pick<CncRole, "id" | "direction"> & { style: CncStyle };

/** What a graph needs to know about the roles: which way an attachment flows. */
function roleIndex(nodes: readonly CncNode[], into: Map<string, Role>): Map<string, Role> {
  for (const node of nodes) {
    if (node.kind === "connector") for (const role of node.roles) into.set(role.id, { id: role.id, direction: role.direction, style: node.style });
    else roleIndex(node.children, into);
  }
  return into;
}

/** Attachment edge: an initiator role is entered from the port, a responder role leaves to the port. */
function attachmentEdge(a: CncAttachment, roles: Map<string, Role>): ElkExtendedEdge {
  const role = roles.get(a.role);
  if (!role) throw new Error(`Attachment names an unknown role ${a.role}`);
  const [source, target] = role.direction === "initiator" ? [a.port, a.role] : [a.role, a.port];
  return { id: attachmentEdgeId(a), sources: [source], targets: [target] };
}

/** "in" when every attachment on the port is a responder role, "out" when all are initiators, else null (none or mixed). */
function flowOf(portId: string, attachments: readonly CncAttachment[], roles: Map<string, Role>): "in" | "out" | null {
  const directions = new Set(attachments.filter((a) => a.port === portId).map((a) => roles.get(a.role)?.direction));
  if (directions.size !== 1) return null;
  return directions.has("responder") ? "in" : "out";
}

/**
 * Bind edge (DSL 7): from the composite's outer port to the inner port when the outer port's attachments are all
 * responder roles, the other way when all are initiators; otherwise the inner port's attachments decide, and outer to
 * inner is the default. [ASSUMED] the inner port's attachments map the same way (all responder: outer to inner).
 */
function bindingEdge(b: CncBinding, outside: readonly CncAttachment[], inside: readonly CncAttachment[], roles: Map<string, Role>): ElkExtendedEdge {
  const flow = flowOf(b.outer, outside, roles) ?? flowOf(b.inner, inside, roles) ?? "in";
  const [source, target] = flow === "out" ? [b.inner, b.outer] : [b.outer, b.inner];
  return { id: `${BIND_PREFIX}${b.outer}--${b.inner}`, sources: [source], targets: [target] };
}

type Item = { id: string; label: string; style: "port" | "role" };

/** An ELK port with its label, so ELK keeps the room the label needs outside the owner and tells us where to draw it. */
function elkPort(item: Item, measure: Measure): ElkPort {
  const text = TEXT[item.style];
  return {
    id: item.id,
    width: SIZES.port,
    height: SIZES.port,
    labels: [{ text: item.label, width: Math.ceil(measure(item.label, text)), height: labelHeight(text) }],
  };
}

function ports(owner: CncComponent | CncConnector, measure: Measure): ElkPort[] {
  const items: Item[] =
    owner.kind === "component"
      ? owner.ports.map((p) => ({ id: p.id, label: portText(p), style: "port" }))
      : owner.roles.map((r) => ({ id: r.id, label: roleText(r), style: "role" }));
  return items.map((item) => elkPort(item, measure));
}

/**
 * A leaf grows with its ports. Ports are FREE, so which side holds them is only known after layout; ELK sizes the node
 * from the ports it placed (`PORTS`, `PORT_LABELS`) and never below the minimum we measured for the text.
 */
function leafSize(width: number, height: number): LayoutOptions {
  return {
    "elk.nodeSize.constraints": "PORTS PORT_LABELS MINIMUM_SIZE",
    "elk.nodeSize.minimum": `(${width}, ${height})`,
    "elk.spacing.portPort": String(SIZES.portGap),
  };
}

function componentNode(c: CncComponent, outside: readonly CncAttachment[], roles: Map<string, Role>, measure: Measure, direction: Direction): ElkNode {
  const node: ElkNode = { id: c.id, ports: ports(c, measure), layoutOptions: { "elk.portLabels.placement": "OUTSIDE" } };
  const { title, stereotype } = componentText(c);
  if (c.children.length === 0) {
    const wide = Math.max(measure(title, TEXT.title), stereotype ? measure(stereotype, TEXT.stereotype) : 0);
    node.layoutOptions = { ...node.layoutOptions, ...leafSize(Math.max(SIZES.componentWidth, Math.ceil(wide) + 2 * SIZES.boxPadding), SIZES.componentHeight) };
    return node;
  }
  const { top, side, bottom } = SIZES.compositePadding;
  const header = measure(title, TEXT.title) + (stereotype ? SIZES.headerGap + measure(stereotype, TEXT.stereotype) : 0);
  const minWidth = Math.ceil(header) + 2 * side;
  node.layoutOptions = {
    ...node.layoutOptions,
    ...CYCLE_BREAKING,
    ...NODE_PLACEMENT,
    "elk.padding": `[top=${top},left=${side},bottom=${bottom},right=${side}]`,
    "elk.nodeSize.constraints": "MINIMUM_SIZE",
    // elkjs 0.12.2 reads a compound node's minimum as (height, width) when it runs DOWN; leaf minimums and paddings are read as written.
    "elk.nodeSize.minimum": direction === "DOWN" ? `(0, ${minWidth})` : `(${minWidth}, 0)`,
  };
  const inner = scopeGraph(c, roles, measure, direction);
  node.children = inner.children;
  node.edges = [...inner.edges, ...c.bindings.map((b) => bindingEdge(b, outside, c.attachments, roles))];
  return node;
}

function connectorNode(c: CncConnector, measure: Measure): ElkNode {
  return { id: c.id, ports: ports(c, measure), layoutOptions: { "elk.portLabels.placement": "OUTSIDE", ...leafSize(pillWidth(c, measure), SIZES.connectorHeight) } };
}

/** `scope` holds the attachments of the scope that contains this node (a composite's bind needs the outer port's attachments). */
function nodeOf(node: CncNode, scope: readonly CncAttachment[], roles: Map<string, Role>, measure: Measure, direction: Direction): ElkNode {
  return node.kind === "component" ? componentNode(node, scope, roles, measure, direction) : connectorNode(node, measure);
}

/** The nodes and edges of one scope. A connector between two ports is one edge (`connectorLines.ts`), any other is a node. */
function scopeGraph(scope: Pick<CncComponent, "children" | "attachments">, roles: Map<string, Role>, measure: Measure, direction: Direction): { children: ElkNode[]; edges: ElkExtendedEdge[] } {
  const { nodes, attachments, lines } = splitScope(scope);
  return {
    // A bind is directed by all attachments of the outer port, those on lines included.
    children: nodes.map((n) => nodeOf(n, scope.attachments, roles, measure, direction)),
    edges: [...attachments.map((a) => attachmentEdge(a, roles)), ...lines.map((l) => lineEdge(l, measure, direction))],
  };
}

/**
 * The ELK graph of the model (DSL 7): components are nodes, composites hold their children, ports and roles are ELK
 * ports of their owner, attachments and binds are edges. A connector that joins two ports is a labelled edge between
 * them, any other a node; `restoreLines` undoes that in the result. An attachment sits in the edge list of the scope that
 * declares it, a bind in its composite's own list.
 */
export function buildElkGraph(model: CncModel, measure: Measure, direction: Direction = "RIGHT"): ElkNode {
  const roles = roleIndex(model.children, new Map());
  return {
    id: "root",
    layoutOptions: { ...ROOT_OPTIONS, "elk.direction": direction },
    ...scopeGraph(model, roles, measure, direction),
  };
}

function attachmentsOf(nodes: readonly CncNode[], into: CncAttachment[]): CncAttachment[] {
  for (const node of nodes) {
    if (node.kind === "component") {
      into.push(...node.attachments);
      attachmentsOf(node.children, into);
    }
  }
  return into;
}

/** The style of the connector each attachment edge ends on, by edge id: the line follows its connector's type. */
export function attachmentStyles(model: CncModel): Map<string, CncStyle> {
  const roles = roleIndex(model.children, new Map());
  const styles = new Map<string, CncStyle>();
  for (const a of [...model.attachments, ...attachmentsOf(model.children, [])]) {
    const role = roles.get(a.role);
    if (role) styles.set(attachmentEdgeId(a), role.style);
  }
  return styles;
}
