import type { ElkNode } from "elkjs/lib/elk-api";
import { describe, expect, test } from "vitest";
import { EXAMPLE } from "../testSupport";
import { loadElk } from "./elkLoader";
import { buildElkGraph, type Direction } from "./graph";
import { isTooWide, layoutCnc } from "./layout";
import { findNode, measure, modelOf, renderOk } from "./testSupport";
import { SIZES, TEXT } from "./theme";

/** A hub with one inline connector to each of `n` leaves. Left to right it is about 2.1:1 with 3 and 1.6:1 with 4. */
const hub = (n: number): string => {
  const ids = Array.from({ length: n }, (_, i) => i);
  return [
    "connector K { role a initiator  role b responder }",
    "component T",
    `Hub : T { ${ids.map((i) => `port p${i}`).join("  ")} }`,
    ...ids.map((i) => `S${i} : T { port q }\nHub.p${i} -[c${i} : K]-> S${i}.q`),
  ].join("\n");
};

/** Which way the flow from `first` to `next` went in a finished layout. */
function directionOf(layout: ElkNode, first: string, next: string): Direction {
  const [a, b] = [findNode(layout, first), findNode(layout, next)];
  if ((b.x ?? 0) >= (a.x ?? 0) + (a.width ?? 0)) return "RIGHT";
  if ((b.y ?? 0) >= (a.y ?? 0) + (a.height ?? 0)) return "DOWN";
  throw new Error(`${next} is neither right of nor below ${first}`);
}

test("only a layout wider than 2:1 is too wide", () => {
  expect(isTooWide({ width: 200, height: 100 })).toBe(false);
  expect(isTooWide({ width: 201, height: 100 })).toBe(true);
  expect(isTooWide({ width: 0, height: 0 })).toBe(false);
});

describe("the direction follows the aspect ratio of the left-to-right layout", () => {
  test.each<[string, string, string, string, Direction]>([
    ["a hub with 4 leaves", hub(4), "Hub", "S0", "RIGHT"],
    ["a hub with 3 leaves", hub(3), "Hub", "S0", "DOWN"],
    ["the DSL example", EXAMPLE, "WebClient", "C1", "DOWN"],
  ])("%s", async (_name, source, first, next, expected) => {
    const layout = await layoutCnc(modelOf(source), measure, loadElk);
    expect(directionOf(layout, first, next)).toBe(expected);
    // The size that was judged is the size that is drawn.
    const [, , width, height] = (await renderOk(source)).doc.documentElement.getAttribute("viewBox")?.split(" ").map(Number) ?? [];
    expect(Math.abs((layout.width ?? 0) - width)).toBeLessThanOrEqual(1);
    expect(Math.abs((layout.height ?? 0) - height)).toBeLessThanOrEqual(1);
  });
});

test("a model that is too wide in both directions is drawn DOWN", async () => {
  const source = `connector K { role a initiator  role b responder }\ncomponent T\nA : T "${"wide ".repeat(40)}" { port o }\nB : T { port i }\nA.o -[x : K]-> B.i`;
  const layout = await layoutCnc(modelOf(source), measure, loadElk);
  // The DOWN result is wider than 2:1 as well, and is still the one taken.
  expect(layout.width).toBeGreaterThan(2 * (layout.height ?? 0));
  expect(directionOf(layout, "A", "x")).toBe("DOWN");
});

test.each<[string, string, (composite: string) => string]>([
  ["a composite", "P", (p) => p],
  ["a nested composite", "O/P", (p) => `O : T { ${p} }`],
])("%s laid out DOWN is still wide enough for its header", async (_name, id, wrap) => {
  // Wide enough that the left-to-right layout is over 2:1 even with an outer composite around it.
  const title = "A composite title wider than anything it holds, and then some more of it";
  const source = `connector K { role a initiator  role b responder }\ncomponent T\n${wrap(`P : T "${title}" { A : T { port o }  B : T { port i }  A.o -[x : K]-> B.i }`)}`;
  expect(directionOf(await layoutCnc(modelOf(source), measure, loadElk), `${id}/A`, `${id}/B`)).toBe("DOWN");
  const { doc } = await renderOk(source);
  const box = doc.querySelector(`g[data-id="${id}"] > rect`);
  const header = [...doc.querySelectorAll("g.cnc-composite-title text")].find((t) => t.textContent?.startsWith(title));
  const headerEnd = Number(header?.getAttribute("x")) + measure(title, TEXT.title) + SIZES.headerGap + measure("«T»", TEXT.stereotype);
  expect(headerEnd).toBeLessThanOrEqual(Number(box?.getAttribute("x")) + Number(box?.getAttribute("width")));
});

describe("a cycle nothing enters starts at its first declared instance", () => {
  const types = "connector K { role a initiator  role b responder }\ncomponent T\n";
  const a = "A : T { port i  port o }";
  const b = "B : T { port i  port o }";
  const links = "A.o -[x : K]-> B.i\nB.o -[y : K]-> A.i";

  const x = async (source: string, id: string): Promise<number> => {
    const layout = await (await loadElk()).layout(buildElkGraph(modelOf(source), measure));
    return findNode(layout, id).x ?? Number.NaN;
  };

  test.each<[string, string, string, string]>([
    ["A declared first", `${types}${a}\n${b}\n${links}`, "A", "B"],
    ["B declared first", `${types}${b}\n${a}\n${links}`, "B", "A"],
    ["A declared first, inside a composite", `${types}P : T { ${a}\n${b}\n${links} }`, "P/A", "P/B"],
    ["B declared first, inside a composite", `${types}P : T { ${b}\n${a}\n${links} }`, "P/B", "P/A"],
    ["a connector declared first", `${types}k : K\n${a}\nattach A.o -- k.a\nattach A.i -- k.b`, "k", "A"],
    ["a connector declared first, inside a composite", `${types}P : T { k : K\n${a}\nattach A.o -- k.a\nattach A.i -- k.b }`, "P/k", "P/A"],
  ])("%s", async (_name, source, first, later) => {
    expect(await x(source, first)).toBeLessThan(await x(source, later));
  });

  test("the same cyclic source gives the same drawing", async () => {
    const source = `${types}P : T { ${a}\n${b}\n${links} }`;
    expect((await renderOk(source)).svg).toBe((await renderOk(source)).svg);
  });
});

test.each<[string, string, (hub: string) => string]>([
  ["at the top level", "", (h) => h],
  ["inside a composite", "P/", (h) => h.replace(/^(connector.*\ncomponent T\n)([\s\S]*)$/, "$1P : T {\n$2\n}")],
])("a hub sits over the middle of its leaves, %s", async (_name, prefix, wrap) => {
  const elk = await loadElk();
  const layout = await elk.layout(buildElkGraph(modelOf(wrap(hub(4))), measure, "DOWN"));
  const center = (id: string): number => {
    const n = findNode(layout, prefix + id);
    return (n.x ?? Number.NaN) + (n.width ?? Number.NaN) / 2;
  };
  const leaves = [0, 1, 2, 3].map((i) => center(`S${i}`));
  expect(Math.abs(center("Hub") - (Math.min(...leaves) + Math.max(...leaves)) / 2)).toBeLessThan(SIZES.componentWidth / 2);
});
