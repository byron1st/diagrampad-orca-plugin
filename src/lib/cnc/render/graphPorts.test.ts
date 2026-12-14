import type { ElkNode } from "elkjs/lib/elk-api";
import { describe, expect, test } from "vitest";
import { loadElk } from "./elkLoader";
import { buildElkGraph } from "./graph";
import { allNodes, measure, modelOf } from "./testSupport";

type Rect = { x: number; y: number; width: number; height: number };
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const touch = (a: Rect, b: Rect): boolean => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

const pairs = <T>(items: readonly T[]): [T, T][] => items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));

/** `count` ports (or roles) of one node, `initiators` of them attached so their lines leave east, the rest so they come in from the west. */
function source(kind: "component" | "connector", count: number, initiators: number): string {
  const names = Array.from({ length: count }, (_, i) => `p${i}`);
  const own = kind === "component" ? `component Hub\nHub1 : Hub { ${names.map((n) => `port ${n}`).join("  ")} }` : `connector Many { ${names.map((n, i) => `role ${n} ${i < initiators ? "initiator" : "responder"}`).join("  ")} }\nMany1 : Many`;
  const far = `connector Far { role a initiator  role b responder }\ncomponent Leaf\n${names.map((n) => `Leaf${n} : Leaf { port x }`).join("\n")}`;
  const attach = names.map((n, i) => {
    // A component port attaches to the far connector's role; a connector role attaches to a leaf's port.
    if (kind === "component") return `K${n} : Far\nattach Hub1.${n} -- K${n}.${i < initiators ? "a" : "b"}`;
    return `attach Leaf${n}.x -- Many1.${n}`;
  });
  return `${far}\n${own}\n${attach.join("\n")}`;
}

describe("leaf nodes grow with their ports (ELK placed them: no label or port symbol overlaps another)", () => {
  const cases: [string, "component" | "connector", number, number][] = [
    ["8 ports, all on one side (out)", "component", 8, 8],
    ["8 ports, all on the other side (in)", "component", 8, 0],
    ["8 ports, spread over both sides", "component", 8, 4],
    ["6 roles, all on one side", "connector", 6, 6],
    ["6 roles, spread over both sides", "connector", 6, 3],
  ];
  test.each(cases)("%s", async (_name, kind, count, initiators) => {
    const model = modelOf(source(kind, count, initiators));
    const layout = await (await loadElk()).layout(buildElkGraph(model, measure));
    const owner = allNodes(layout).find((n) => n.id === (kind === "component" ? "Hub1" : "Many1")) as ElkNode;
    const ports = owner.ports ?? [];
    expect(ports).toHaveLength(count);
    for (const [a, b] of pairs(ports)) {
      expect(touch(a as Rect, b as Rect), `${a.id} touches ${b.id}`).toBe(false);
      expect(overlap(a.labels?.[0] as Rect, b.labels?.[0] as Rect), `label of ${a.id} overlaps label of ${b.id}`).toBe(false);
    }
  });
});
