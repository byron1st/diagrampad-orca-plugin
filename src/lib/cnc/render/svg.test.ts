import type { ElkExtendedEdge, ElkNode, ElkPoint } from "elkjs/lib/elk-api";
import { expect, test } from "vitest";
import { pngSize, prepareSvg } from "../../export";
import { sanitizeSvg } from "../../sanitizeSvg";
import { restoreLines } from "./connectorLines";
import { loadElk } from "./elkLoader";
import { buildElkGraph, isBindEdge } from "./graph";
import { buildSvgDocument, labelAnchor } from "./svg";
import { fonts, laidOutExample, measure, modelOf, renderOk } from "./testSupport";
import { BIND_DASH, DASHES, cncColors } from "./theme";

const COLORS = cncColors("light");

const { model, layout } = await laidOutExample();
const svg = sanitizeSvg(buildSvgDocument(model, layout, fonts, "light"));
const doc = new DOMParser().parseFromString(svg, "image/svg+xml");

const group = (id: string): Element => {
  const g = doc.querySelector(`g[data-id="${id}"]`);
  if (!g) throw new Error(`no group ${id}`);
  return g;
};
const texts = (el: ParentNode): string[] => [...el.querySelectorAll("text")].map((t) => t.textContent ?? "");
const tip = (id: string): string => group(id).querySelector(":scope > title")?.textContent ?? "";
const headers = (d: Document): Element[] => [...d.querySelectorAll("g.cnc-composite-title")];

// AC-3
test("component, composite and connector texts", () => {
  expect(texts(group("WebClient"))).toEqual(["Web Client", "«spa»"]);
  // A composite's header is in a group of its own; the box group holds no text.
  expect(texts(group("OrderSvc"))).toEqual([]);
  expect(headers(doc).map(texts)).toEqual([["Order Service«service»"]]);
  expect(texts(group("C6"))).toEqual(["C6 · Event Bus"]);
  expect(texts(group("C6.publisher"))).toEqual(["publisher ×2"]);
  expect(texts(group("OrderSvc/OrderCore.db"))).toEqual(["db"]);
  expect(group("OrderSvc").getAttribute("class")).toBe("cnc-composite");
  expect(group("C6.publisher").querySelector("circle")).not.toBeNull();
  expect(group("OrderSvc/OrderCore.db").querySelector("rect")).not.toBeNull();
  expect(group("C6.publisher").querySelector("text")?.getAttribute("font-style")).toBe("italic");
});

test("junction dots, binding lines and styles", () => {
  const edges = doc.querySelector("g.cnc-edges");
  expect(edges?.querySelectorAll("circle").length).toBeGreaterThanOrEqual(1);
  const binds = [...(edges?.querySelectorAll("path") ?? [])].filter((p) => isBindEdge({ id: p.getAttribute("data-id") ?? "" }));
  expect(binds).toHaveLength(4);
  for (const b of binds) expect([b.getAttribute("stroke"), b.getAttribute("stroke-dasharray")]).toEqual([COLORS.accent, BIND_DASH]);

  const db = group("OrderDB").querySelector("rect");
  expect([db?.getAttribute("fill"), db?.getAttribute("stroke")]).toEqual(["#E8F0FE", "#1A73E8"]);
  // C6's type says dash: dashed; its attachment lines follow, a plain connector's do not.
  const line = (id: string) => doc.querySelector(`path[data-id="${id}"]`);
  expect(line("OrderSvc.events--C6.publisher")?.getAttribute("stroke-dasharray")).toBe(DASHES.dashed);
  expect(line("WebClient.api--C1.client")?.getAttribute("stroke-dasharray")).toBeNull();
  expect(line("WebClient.api--C1.client")?.getAttribute("stroke")).toBe(COLORS.muted);
  // Port and role symbols keep the notation's colors whatever the type says.
  expect(group("OrderDB.sql").querySelector("rect")?.getAttribute("fill")).toBe(COLORS.border);
});

// The DOWN layout of the example runs binding lines through the composite's header line.
test("a composite's header is drawn after the lines, outlined in the box's color, with the box's tooltip", () => {
  const [header] = headers(doc);
  const lines = doc.querySelector("g.cnc-edges");
  expect(lines && lines.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const text = header.querySelector("text");
  expect(text?.getAttribute("stroke")).toBe(group("OrderSvc").querySelector("rect")?.getAttribute("fill"));
  expect(text?.getAttribute("paint-order")).toBe("stroke");
  expect(Number(text?.getAttribute("stroke-width"))).toBeGreaterThan(0);
  expect(header.querySelector(":scope > title")?.textContent).toBe(tip("OrderSvc"));
  expect(header.hasAttribute("data-id")).toBe(false);
  // The export path keeps the outline.
  expect(prepareSvg(svg).xml).toContain('paint-order="stroke"');
});

test("a composite type's fill colors the outline too, and nested composites each get a header", async () => {
  const source = 'component Tinted "tinted" { styles { fill: "#E8F0FE" } }\ncomponent T\nOuter : Tinted { Inner : T { Leaf : T } }';
  const { doc: out } = await renderOk(source);
  expect(headers(out).map(texts)).toEqual([["Outer«tinted»"], ["Inner«T»"]]);
  expect(headers(out).map((g) => g.querySelector("text")?.getAttribute("stroke"))).toEqual(["#E8F0FE", COLORS.composite]);
});

// A port label sits on the owner's outer side; its text reads away from the node.
test("a west-side port label ends left of its port, an east-side one starts right of it", async () => {
  const m = modelOf("connector K { role a initiator  role b responder }\ncomponent T\nA : T { port out }\nB : T { port in }\nK1 : K\nattach A.out -- K1.a\nattach B.in -- K1.b");
  const out = new DOMParser().parseFromString(sanitizeSvg(buildSvgDocument(m, restoreLines(m, await (await loadElk()).layout(buildElkGraph(m, measure)), measure, "RIGHT"), fonts, "light")), "image/svg+xml");
  const at = (id: string) => {
    const g = out.querySelector(`g[data-id="${id}"]`);
    const symbol = g?.querySelector("rect, circle");
    const text = g?.querySelector("text");
    const x = Number(symbol?.getAttribute("x") ?? Number(symbol?.getAttribute("cx")) - 4);
    return { symbolLeft: x, symbolRight: x + 8, textX: Number(text?.getAttribute("x")), anchor: text?.getAttribute("text-anchor") };
  };
  // A.out leaves east; K1.a is entered from the west; K1.b leaves east; B.in is entered from the west.
  for (const id of ["K1.a", "B.in"]) expect([at(id).anchor, at(id).textX <= at(id).symbolLeft], id).toEqual(["end", true]);
  for (const id of ["A.out", "K1.b"]) expect([at(id).anchor, at(id).textX >= at(id).symbolRight], id).toEqual(["start", true]);
});

test("labelAnchor decides by the side of the owner, with a tolerance, and centers on the north and south sides", () => {
  const owner = { x: 100, y: 100, width: 150, height: 64 };
  const port = (x: number, y: number) => ({ x, y, width: 8, height: 8 });
  expect(labelAnchor(port(92, 120), owner)).toBe("end"); // west, touching the border from outside
  expect(labelAnchor(port(250, 120), owner)).toBe("start"); // east
  expect(labelAnchor(port(95.5, 120), owner)).toBe("end"); // float noise around the west edge
  expect(labelAnchor(port(246.6, 120), owner)).toBe("start");
  expect(labelAnchor(port(150, 92), owner)).toBe("middle"); // north
  expect(labelAnchor(port(150, 164), owner)).toBe("middle"); // south
  expect(labelAnchor(port(100, 92), owner)).toBe("middle"); // north, at the owner's left end
});

test("tooltips hold name, desc, caption and the props that are set", () => {
  expect(tip("OrderSvc").split("\n")).toEqual(expect.arrayContaining(["Order Service", "주문 생성과 상태 전이를 담당한다.", 'runtime = "Go"', "replicas = 3", 'slack = "#commerce"']));
  expect(tip("C6")).toBe('C6 · Event Bus\npub/sub · Kafka\nbroker = "Kafka"\nqos = 1');
  expect(tip("C2")).toContain('service = "orders.v1"');
  expect(tip("C3")).not.toContain("service =");
  expect(tip("OrderDB.sql")).toContain("pool_size = 50");
});

test("a negative strokeWidth is drawn as 0, and a newline in a label folds into one line (the tooltip keeps it)", async () => {
  const source = `component Odd { styles { strokeWidth: -2 } }\nA : Odd "one\\ntwo" { port p }`;
  const m = modelOf(source);
  const out = new DOMParser().parseFromString(sanitizeSvg(buildSvgDocument(m, await (await loadElk()).layout(buildElkGraph(m, measure)), fonts, "light")), "image/svg+xml");
  expect(out.querySelector('g[data-id="A"] rect')?.getAttribute("stroke-width")).toBe("0");
  expect(out.querySelector('g[data-id="A"] text')?.textContent).toBe("one two");
  expect(out.querySelector('g[data-id="A"] > title')?.textContent).toBe("one\ntwo");
});

// AC-6
const edgesOf = (n: ElkNode): ElkExtendedEdge[] => [...(n.edges ?? []), ...(n.children ?? []).flatMap(edgesOf)];
const onSegment = (p: ElkPoint, a: ElkPoint, b: ElkPoint): boolean =>
  Math.abs(a.x - b.x) < 1e-6
    ? Math.abs(p.x - a.x) < 1e-6 && p.y >= Math.min(a.y, b.y) - 1e-6 && p.y <= Math.max(a.y, b.y) + 1e-6
    : Math.abs(p.y - a.y) < 1e-6 && p.x >= Math.min(a.x, b.x) - 1e-6 && p.x <= Math.max(a.x, b.x) + 1e-6;

test("every junction point lies on a segment of its own edge (ROOT coordinates)", () => {
  const withJunctions = edgesOf(layout).filter((e) => e.junctionPoints?.length);
  expect(withJunctions.length).toBeGreaterThanOrEqual(2);
  for (const edge of withJunctions) {
    const segments = (edge.sections ?? []).flatMap((s) => {
      const pts = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
      return pts.slice(1).map((p, i): [ElkPoint, ElkPoint] => [pts[i], p]);
    });
    for (const j of edge.junctionPoints ?? []) expect(segments.some(([a, b]) => onSegment(j, a, b)), `${edge.id} ${j.x},${j.y}`).toBe(true);
  }
});

test("the example's SVG is a viewBox'd document the exporters accept", () => {
  expect(pngSize(svg)).not.toBeNull();
});
