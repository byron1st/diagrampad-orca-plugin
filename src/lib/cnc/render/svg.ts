import type { ElkExtendedEdge, ElkNode, ElkPoint, ElkPort } from "elkjs/lib/elk-api";
import type { CncComponent, CncConnector, CncModel, CncNode, CncProp, CncStyle } from "../model";
import { attachmentStyles, isBindEdge } from "./graph";
import { componentText, connectorText } from "./labels";
import { xmlSafe } from "./text";
import { BIND_DASH, DASHES, SIZES, TEXT, TWO_LINE_BASELINES, baselineShift, cncColors, type CncColors, type Fonts, type TextStyle } from "./theme";
import type { DiagramScheme } from "../../diagramTheme";

const SVG_NS = "http://www.w3.org/2000/svg";

type Box = { x: number; y: number; width: number; height: number };
type Attrs = Record<string, string | number | undefined>;

function box(shape: { x?: number; y?: number; width?: number; height?: number }, id: string): Box {
  const { x, y, width, height } = shape;
  if (x === undefined || y === undefined || width === undefined || height === undefined) throw new Error(`ELK returned no geometry for ${id}`);
  return { x, y, width, height };
}

/** Everything ELK placed, by id, plus the edges (their coordinates are absolute: `json.edgeCoords: ROOT`). `owners` maps a port id to its node's box. */
type Geometry = { shapes: Map<string, Box>; ports: Map<string, ElkPort>; owners: Map<string, Box>; edges: ElkExtendedEdge[] };

function collect(node: ElkNode, into: Geometry): Geometry {
  // The root has no geometry, and no ports.
  const owner = node.ports?.length ? box(node, node.id) : undefined;
  for (const port of node.ports ?? []) {
    into.ports.set(port.id, port);
    if (owner) into.owners.set(port.id, owner);
  }
  for (const edge of node.edges ?? []) into.edges.push(edge);
  for (const child of node.children ?? []) {
    into.shapes.set(child.id, box(child, child.id));
    collect(child, into);
  }
  return into;
}

/** The union of everything drawn, to size the viewBox. */
class Bounds {
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  add(x: number, y: number, width = 0, height = 0): void {
    this.minX = Math.min(this.minX, x);
    this.minY = Math.min(this.minY, y);
    this.maxX = Math.max(this.maxX, x + width);
    this.maxY = Math.max(this.maxY, y + height);
  }
}

/** A prop value keeps its kind in the tooltip: `name = "text"` apart from `replicas = 3`. */
function propLine(p: CncProp): string {
  // Forbidden characters go before quoting, as in every other text, so JSON.stringify cannot turn them into visible escapes.
  return `${p.key} = ${typeof p.value === "string" ? JSON.stringify(xmlSafe(p.value)) : p.value}`;
}

/** The tooltip: display name, desc, caption, then the set props, one per line. */
function tooltip(name: string, desc: string | null, caption: string | null, props: readonly CncProp[]): string {
  const lines = [name, desc, caption, ...props.map(propLine)].filter((line): line is string => line !== null);
  return xmlSafe(lines.join("\n"));
}

const componentTip = (c: CncComponent): string => tooltip(c.title, c.desc, c.caption, c.props);

function borderOf(style: CncStyle, fallbackStroke: string): Attrs {
  return {
    stroke: style.stroke ?? fallbackStroke,
    // DSL 5.7 passes any number through, so a negative width is clamped here.
    "stroke-width": Math.max(0, style.strokeWidth ?? SIZES.stroke),
    "stroke-dasharray": DASHES[style.dash ?? "solid"],
  };
}

/** How close to the owner's edge a port's center must be to count as on that side, in px (a port sits just outside it). */
const SIDE_TOLERANCE = 1;

/**
 * Which way a port's label reads. A port left of its owner (west side) has its label to its left, so the text ends at
 * the label's right edge; one on the east side has it start at the label's left edge. A port on the north or south
 * side has its label above or below it, centered. The text grows away from the node if the font runs wider than measured.
 */
export function labelAnchor(port: Box, owner: Box): "start" | "middle" | "end" {
  const center = port.x + port.width / 2;
  if (center <= owner.x + SIDE_TOLERANCE) return "end";
  if (center >= owner.x + owner.width - SIDE_TOLERANCE) return "start";
  return "middle";
}

class Drawing {
  readonly doc = document.implementation.createDocument(SVG_NS, "svg", null);
  readonly bounds = new Bounds();
  constructor(
    private readonly fonts: Fonts,
    readonly geometry: Geometry,
    readonly colors: CncColors,
  ) {}

  /** A new SVG element with `text` as its text content, so nothing in a label can become markup. */
  el(parent: Element, name: string, attrs: Attrs = {}, text?: string): Element {
    const element = this.doc.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    parent.appendChild(element);
    return element;
  }

  group(parent: Element, kind: string, id: string, tip: string): Element {
    const g = this.el(parent, "g", { class: `cnc-${kind}`, "data-id": id });
    this.el(g, "title", {}, tip);
    return g;
  }

  text(parent: Element, content: string, style: TextStyle, x: number, y: number, fill: string, anchor: "start" | "middle" | "end" = "middle"): Element {
    return this.el(
      parent,
      "text",
      {
        x,
        y,
        "text-anchor": anchor,
        "font-family": this.fonts[style.font],
        "font-size": style.size,
        "font-weight": style.weight,
        "font-style": style.italic ? "italic" : undefined,
        fill,
      },
      content,
    );
  }

  rect(parent: Element, b: Box, rx: number, fill: string, style: CncStyle): void {
    this.el(parent, "rect", { x: b.x, y: b.y, width: b.width, height: b.height, rx, fill, ...borderOf(style, this.colors.border) });
    this.bounds.add(b.x, b.y, b.width, b.height);
  }

  shape(id: string): Box {
    const b = this.geometry.shapes.get(id);
    if (!b) throw new Error(`ELK returned no node ${id}`);
    return b;
  }

  private compositeFill(c: CncComponent): string {
    return c.style.fill ?? this.colors.composite;
  }

  /** Component box (title and stereotype centered) or composite (children inside; `compositeTitles` draws its header). */
  component(parent: Element, c: CncComponent): void {
    const b = this.shape(c.id);
    const g = this.group(parent, c.children.length > 0 ? "composite" : "component", c.id, componentTip(c));
    const { title, stereotype } = componentText(c);
    if (c.children.length > 0) {
      this.rect(g, b, SIZES.radius.composite, this.compositeFill(c), c.style);
      return;
    }
    this.rect(g, b, SIZES.radius.component, c.style.fill ?? this.colors.paper, c.style);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (stereotype === null) this.text(g, title, TEXT.title, cx, cy + baselineShift(TEXT.title), this.colors.ink);
    else {
      this.text(g, title, TEXT.title, cx, cy + TWO_LINE_BASELINES.title, this.colors.ink);
      this.text(g, stereotype, TEXT.stereotype, cx, cy + TWO_LINE_BASELINES.stereotype, this.colors.muted);
    }
  }

  connector(parent: Element, c: CncConnector): void {
    const b = this.shape(c.id);
    const g = this.group(parent, "connector", c.id, tooltip(c.header, c.desc, c.caption, c.props));
    this.rect(g, b, Math.min(b.height, SIZES.connectorHeight) / 2, c.style.fill ?? this.colors.connector, { ...c.style, stroke: c.style.stroke ?? this.colors.muted });
    this.text(g, connectorText(c), TEXT.header, b.x + b.width / 2, b.y + b.height / 2 + baselineShift(TEXT.header), this.colors.text);
  }

  /** The ■ of a component port or the ○ of a connector role, with its name (the text ELK measured) where ELK put the label. */
  port(parent: Element, id: string, tip: string, kind: "port" | "role"): void {
    const p = this.geometry.ports.get(id);
    const owner = this.geometry.owners.get(id);
    if (!p || !owner) throw new Error(`ELK returned no port ${id}`);
    const b = box(p, id);
    const g = this.group(parent, kind, id, tip);
    if (kind === "port") this.el(g, "rect", { x: b.x, y: b.y, width: b.width, height: b.height, fill: this.colors.border });
    else this.el(g, "circle", { cx: b.x + b.width / 2, cy: b.y + b.height / 2, r: b.width / 2 - SIZES.stroke / 2, fill: this.colors.paper, stroke: this.colors.muted, "stroke-width": SIZES.stroke });
    this.bounds.add(b.x, b.y, b.width, b.height);
    const placed = p.labels?.[0];
    if (!placed?.text) return;
    const l = box(placed, `${id} label`);
    const style = TEXT[kind];
    const anchor = labelAnchor(b, owner);
    const x = anchor === "start" ? l.x : anchor === "end" ? l.x + l.width : l.x + l.width / 2;
    this.text(g, placed.text, style, x, l.y + l.height / 2 + baselineShift(style), kind === "port" ? this.colors.text : this.colors.muted, anchor);
    this.bounds.add(l.x, l.y, l.width, l.height);
  }

  /** Pre-order walk: a composite is drawn before its children, so they sit on its background. */
  boxes(parent: Element, nodes: readonly CncNode[]): void {
    for (const n of nodes) {
      if (n.kind === "connector") this.connector(parent, n);
      else {
        this.component(parent, n);
        this.boxes(parent, n.children);
      }
    }
  }

  ports(parent: Element, nodes: readonly CncNode[]): void {
    for (const n of nodes) {
      if (n.kind === "connector") for (const r of n.roles) this.port(parent, r.id, tooltip(r.title, r.desc, null, r.props), "role");
      else {
        for (const p of n.ports) this.port(parent, p.id, tooltip(p.title, p.desc, null, p.props), "port");
        this.ports(parent, n.children);
      }
    }
  }

  /**
   * Each composite's header line, at the top left of its box. Drawn after the lines, outlined in the box's color, so a
   * line passing through it does not cover the letters. It repeats the box's tooltip, which the header would hide.
   */
  compositeTitles(parent: Element, nodes: readonly CncNode[]): void {
    for (const c of nodes) {
      if (c.kind !== "component" || c.children.length === 0) continue;
      const b = this.shape(c.id);
      const g = this.el(parent, "g", { class: "cnc-composite-title" });
      this.el(g, "title", {}, componentTip(c));
      const { title, stereotype } = componentText(c);
      const header = this.text(g, title, TEXT.title, b.x + SIZES.compositePadding.side / 2, b.y + SIZES.compositeTitleBaseline, this.colors.ink, "start");
      // `paint-order` puts the outline behind the fill; a viewer that ignores it draws the outline over the letters.
      const halo = { stroke: this.compositeFill(c), "stroke-width": SIZES.titleHalo, "stroke-linejoin": "round", "paint-order": "stroke" };
      for (const [key, value] of Object.entries(halo)) header.setAttribute(key, String(value));
      if (stereotype !== null) {
        const { font, size, weight } = TEXT.stereotype;
        this.el(header, "tspan", { dx: SIZES.headerGap, "font-family": this.fonts[font], "font-size": size, "font-weight": weight, fill: this.colors.muted }, stereotype);
      }
      this.compositeTitles(parent, c.children);
    }
  }

  /** A path through every section of the edge, and a dot at each junction point. */
  edge(parent: Element, edge: ElkExtendedEdge, border: Attrs): void {
    const sections = edge.sections ?? [];
    if (sections.length === 0) throw new Error(`ELK returned no route for edge ${edge.id}`);
    const d: string[] = [];
    for (const s of sections) {
      const points: ElkPoint[] = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
      d.push(points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" "));
      for (const p of points) this.bounds.add(p.x, p.y);
    }
    this.el(parent, "path", { "data-id": edge.id, d: d.join(" "), fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", ...border });
    for (const j of edge.junctionPoints ?? []) {
      this.el(parent, "circle", { cx: j.x, cy: j.y, r: SIZES.junction / 2, fill: border.stroke });
      this.bounds.add(j.x - SIZES.junction / 2, j.y - SIZES.junction / 2, SIZES.junction, SIZES.junction);
    }
  }
}

/**
 * Draws the laid-out model in the current notation. `layout` is the ELK result of `buildElkGraph` (either
 * direction) with ROOT coordinates. Returns an unsanitized SVG document: the caller passes it through `sanitizeSvg`.
 */
export function buildSvgDocument(model: CncModel, layout: ElkNode, fonts: Fonts, scheme: DiagramScheme): Document {
  const drawing = new Drawing(fonts, collect(layout, { shapes: new Map(), ports: new Map(), owners: new Map(), edges: [] }), cncColors(scheme));
  const { colors } = drawing;
  const root = drawing.doc.documentElement;
  const content = drawing.el(root, "g");
  const lineStyles = attachmentStyles(model);

  drawing.boxes(content, model.children);
  const lines = drawing.el(content, "g", { class: "cnc-edges" });
  for (const edge of drawing.geometry.edges) {
    const border: Attrs = isBindEdge(edge)
      ? { stroke: colors.accent, "stroke-width": SIZES.stroke, "stroke-dasharray": BIND_DASH }
      : borderOf(lineStyles.get(edge.id ?? "") ?? {}, colors.muted);
    drawing.edge(lines, edge, border);
  }
  drawing.compositeTitles(content, model.children);
  drawing.ports(content, model.children);

  // An empty model (no instances) draws nothing: keep a blank paper of margins only, with a usable viewBox.
  const b = drawing.bounds;
  const empty = b.minX > b.maxX;
  const [minX, minY, maxX, maxY] = empty ? [0, 0, 0, 0] : [b.minX, b.minY, b.maxX, b.maxY];
  const m = SIZES.margin;
  const width = Math.ceil(maxX - minX + 2 * m);
  const height = Math.ceil(maxY - minY + 2 * m);
  content.setAttribute("transform", `translate(${m - minX} ${m - minY})`);
  root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  // The paper, so an exported SVG has its own background on any page; it is drawn first.
  const paper = drawing.doc.createElementNS(SVG_NS, "rect");
  for (const [k, v] of Object.entries({ width, height, fill: colors.paper })) paper.setAttribute(k, String(v));
  root.insertBefore(paper, content);
  return drawing.doc;
}
