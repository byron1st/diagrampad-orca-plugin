import type { ElkNode } from "elkjs/lib/elk-api";
import { describe, expect, test } from "vitest";
import { restoreLines } from "./connectorLines";
import { loadElk } from "./elkLoader";
import { buildElkGraph, type Direction } from "./graph";
import { allNodes, findNode, flows, measure, modelOf } from "./testSupport";

const TYPES = "connector K { role a initiator  role b responder }\nconnector Peer { role x initiator  role y initiator }\ncomponent T\n";
const DIRECTIONS: Direction[] = ["RIGHT", "DOWN"];

async function laidOut(source: string, direction: Direction): Promise<ElkNode> {
  const model = modelOf(TYPES + source);
  return restoreLines(model, await (await loadElk()).layout(buildElkGraph(model, measure, direction)), measure, direction);
}

const nodeIds = (source: string): string[] => (buildElkGraph(modelOf(TYPES + source), measure).children ?? []).map((n) => n.id);

describe("which connectors ELK gets as a line", () => {
  const ab = "A : T { port p  port q }\nB : T { port p }\n";
  test.each<[string, string, boolean]>([
    ["an inline connector", "A.p -[k : K]-> B.p", true],
    ["the same written with attach", "k : K\nattach B.p -- k.b\nattach A.p -- k.a", true],
    ["two roles of one direction", "k : Peer\nattach A.p -- k.x\nattach B.p -- k.y", true],
    ["a role left open", "k : K\nattach A.p -- k.a", false],
    ["both ends on one component", "A.p -[k : K]-> A.q", false],
    ["two attachments on one role", "k : connector { role a initiator [*]  role b responder }\nattach A.p, A.q -- k.a\nattach B.p -- k.b", false],
    ["three roles", "k : connector { role a initiator  role b responder  role c responder }\nattach A.p -- k.a\nattach B.p -- k.b\nattach A.q -- k.c", false],
  ])("%s", (_name, links, isLine) => {
    expect(nodeIds(ab + links).includes("k")).toBe(!isLine);
  });
});

describe.each(DIRECTIONS)("restored lines, %s", (direction) => {
  const [main, length] = direction === "RIGHT" ? (["x", "width"] as const) : (["y", "height"] as const);
  const start = (n: ElkNode): number => n[main] ?? Number.NaN;
  const end = (n: ElkNode): number => start(n) + (n[length] ?? Number.NaN);

  // `back` closes a cycle, so its line runs against the flow.
  const cycle = "A : T { port out  port in }\nB : T { port in  port out }\nA.out -[go : K]-> B.in\nB.out -[back : K]-> A.in";

  test.each([
    ["at the top level", cycle, ""],
    ["inside a composite", `P : T { ${cycle} }`, "P/"],
  ])("a connector sits between its two components even when it closes a cycle, %s", async (_name, source, prefix) => {
    const layout = await laidOut(source, direction);
    for (const id of ["go", "back"]) {
      const pill = findNode(layout, prefix + id);
      expect(start(pill), id).toBeGreaterThan(end(findNode(layout, `${prefix}A`)));
      expect(end(pill), id).toBeLessThan(start(findNode(layout, `${prefix}B`)));
    }
    // Each role faces the component it is attached to.
    const role = (id: string, r: string): number => findNode(layout, prefix + id).ports?.find((p) => p.id === `${prefix}${id}.${r}`)?.[main] ?? Number.NaN;
    expect(role("go", "a")).toBeLessThan(role("go", "b"));
    expect(role("back", "a")).toBeGreaterThan(role("back", "b"));
  });

  test("each attachment line runs from its port to its role, at right angles", async () => {
    const layout = await laidOut(cycle, direction);
    const ports = new Map(allNodes(layout).flatMap((n) => n.ports ?? []).map((p) => [p.id, p]));
    const edges = layout.edges ?? [];
    expect(edges.map((e) => e.id).sort()).toEqual(["A.in--back.b", "A.out--go.a", "B.in--go.b", "B.out--back.a"]);
    for (const e of edges) {
      const [s] = e.sections ?? [];
      const points = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
      for (const [i, p] of points.slice(1).entries()) expect(Math.min(Math.abs(p.x - points[i].x), Math.abs(p.y - points[i].y)), e.id).toBeLessThan(0.01);
      // As ELK has it: the route starts at the source and ends at the target.
      for (const [id, p] of [[e.sources[0], s.startPoint], [e.targets[0], s.endPoint]] as const) {
        const port = ports.get(id);
        const x = port?.x ?? Number.NaN;
        const y = port?.y ?? Number.NaN;
        expect(p.x >= x - 0.01 && p.x <= x + 8.01 && p.y >= y - 0.01 && p.y <= y + 8.01, `${e.id} meets ${id}`).toBe(true);
      }
    }
  });

  test("each attachment line has the direction of its role: port to initiator, responder to port", async () => {
    const layout = await laidOut(cycle, direction);
    expect(flows(layout.edges).sort()).toEqual(["A.out -> go.a", "B.out -> back.a", "back.b -> A.in", "go.b -> B.in"]);
  });

  test("a line that passes the label's middle twice gets its pill on the run through the label", () => {
    const model = modelOf(`${TYPES}A : T { port p }\nB : T { port p }\nA.p -[k : K]-> B.p`);
    const at = (m: number, c: number) => (direction === "RIGHT" ? { x: m, y: c } : { x: c, y: m });
    // Out along 50, past the label's middle at 250, and back through the label, which is centered on 200.
    const points = [at(0, 50), at(500, 50), at(500, 200), at(0, 200)];
    const size = direction === "RIGHT" ? { width: 200, height: 40 } : { width: 40, height: 200 };
    const edge = { id: "line:k", sources: ["A.p"], targets: ["B.p"], labels: [{ ...at(150, 180), ...size }], sections: [{ id: "s", startPoint: points[0], bendPoints: points.slice(1, 3), endPoint: points[3] }] };
    const pill = findNode(restoreLines(model, { id: "root", children: [], edges: [edge] }, measure, direction), "k");
    const [cross, breadth] = direction === "RIGHT" ? (["y", "height"] as const) : (["x", "width"] as const);
    expect((pill[cross] ?? Number.NaN) + (pill[breadth] ?? Number.NaN) / 2).toBe(200);
    // That run goes against the flow, so the initiator is on the far side.
    const role = (id: string): number => pill.ports?.find((p) => p.id === id)?.[main] ?? Number.NaN;
    expect(role("k.a")).toBeGreaterThan(role("k.b"));
  });

  test("a junction on a shared port stays on one of the lines", async () => {
    const layout = await laidOut("A : T { port p }\nB : T { port p }\nC : T { port p }\nA.p -[k1 : K]-> B.p\nA.p -[k2 : K]-> C.p", direction);
    expect((layout.edges ?? []).flatMap((e) => e.junctionPoints ?? []).length).toBeGreaterThanOrEqual(1);
  });
});
