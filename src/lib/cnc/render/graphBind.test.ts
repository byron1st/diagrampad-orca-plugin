import { expect, test } from "vitest";
import { loadElk } from "./elkLoader";
import { buildElkGraph, isBindEdge } from "./graph";
import { allNodes, bindFlows as binds, measure, modelOf } from "./testSupport";

// DSL chapter 7 bind direction: the outer port's outside attachments decide (all responder: outer to inner, all
// initiator: inner to outer); none or mixed, then the inner port's attachments; still undecided, outer to inner.

const PRELUDE = `connector K { role a initiator  role b responder }\ncomponent T\n`;

/** `outside` are top-level statements around Box.p; `inside` are statements in Box's scope around Inner.q. */
function bindOf(outside: string, inside: string): string[] {
  const source = `${PRELUDE}
Box : T {
  port p
  Inner : T { port q }
  K9 : K
  K8 : K
  ${inside}
  bind p -> Inner.q
}
Src : T { port o }
K1 : K
K2 : K
${outside}`;
  return binds(buildElkGraph(modelOf(source), measure), "Box");
}

test("outer port attached only to responder roles: outer to inner", () => {
  expect(bindOf("attach Box.p -- K1.b", "")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("outer port attached only to initiator roles: inner to outer", () => {
  expect(bindOf("attach Box.p -- K1.a", "")).toEqual(["Box/Inner.q -> Box.p"]);
});

test("the outer port's attachments win over the inner port's", () => {
  // Outer says responder (in), inner says initiator (out): outer wins.
  expect(bindOf("attach Box.p -- K1.b", "attach Inner.q -- K9.a")).toEqual(["Box.p -> Box/Inner.q"]);
  expect(bindOf("attach Box.p -- K1.a", "attach Inner.q -- K9.b")).toEqual(["Box/Inner.q -> Box.p"]);
});

test("several roles of the same direction on the outer port still decide", () => {
  expect(bindOf("attach Box.p -- K1.a\nattach Box.p -- K2.a", "")).toEqual(["Box/Inner.q -> Box.p"]);
  expect(bindOf("attach Box.p -- K1.b\nattach Box.p -- K2.b", "")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("a mixed outer port is decided by the inner port", () => {
  const mixed = "attach Box.p -- K1.a\nattach Box.p -- K2.b";
  expect(bindOf(mixed, "attach Inner.q -- K9.a")).toEqual(["Box/Inner.q -> Box.p"]);
  expect(bindOf(mixed, "attach Inner.q -- K9.b")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("a mixed outer port and a mixed or unattached inner port: outer to inner", () => {
  const mixed = "attach Box.p -- K1.a\nattach Box.p -- K2.b";
  expect(bindOf(mixed, "")).toEqual(["Box.p -> Box/Inner.q"]);
  expect(bindOf(mixed, "attach Inner.q -- K9.a\nattach Inner.q -- K8.b")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("no attachments anywhere: outer to inner", () => {
  expect(bindOf("", "")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("another port's attachments on the composite do not decide this bind", () => {
  const source = `${PRELUDE}
Box : T { port p  port other  Inner : T { port q }  bind p -> Inner.q }
K1 : K
attach Box.other -- K1.a`;
  expect(binds(buildElkGraph(modelOf(source), measure), "Box")).toEqual(["Box.p -> Box/Inner.q"]);
});

test("an inline connector on the outer port decides like an attach: the arrow's left end is an initiator", () => {
  const source = `${PRELUDE}
Box : T { port p  Inner : T { port q }  bind p -> Inner.q }
Src : T { port o }
Box.p -[x]-> Src.o`;
  expect(binds(buildElkGraph(modelOf(source), measure), "Box")).toEqual(["Box/Inner.q -> Box.p"]);
});

test("one port bound to two inner ports gives two edges, each directed on its own", () => {
  const source = `${PRELUDE}
Box : T { port p  A : T { port q }  B : T { port r }  K9 : K  attach B.r -- K9.b  bind p -> A.q  bind p -> B.r }
K1 : K
attach Box.p -- K1.a`;
  // Outer is all initiator for both binds, so both run inner to outer.
  expect(binds(buildElkGraph(modelOf(source), measure), "Box")).toEqual(["Box/A.q -> Box.p", "Box/B.r -> Box.p"]);
});

test("a nested composite's bind is decided by the attachments in the scope that holds it", () => {
  const source = `${PRELUDE}
Grand : T {
  port g
  Mid : T {
    port m
    Leaf : T { port l }
    bind m -> Leaf.l
  }
  K1 : K
  attach Mid.m -- K1.a
  bind g -> Mid.m
}
K2 : K
attach Grand.g -- K2.b`;
  const graph = buildElkGraph(modelOf(source), measure);
  // Mid.m is an initiator inside Grand: inner to outer. Grand.g takes responder input at the top level: outer to inner.
  expect(binds(graph, "Grand/Mid")).toEqual(["Grand/Mid/Leaf.l -> Grand/Mid.m"]);
  expect(binds(graph, "Grand")).toEqual(["Grand.g -> Grand/Mid.m"]);
  // Bind edges stay in their composite's own list, never in an outer one.
  expect(graph.edges?.some(isBindEdge)).toBe(false);
});

test("real ELK routes every bind and attachment of a nested composite", async () => {
  const source = `${PRELUDE}
Grand : T {
  port g
  Mid : T { port m  Leaf : T { port l }  bind m -> Leaf.l }
  K1 : K
  attach Mid.m -- K1.a
  bind g -> Mid.m
}
K2 : K
attach Grand.g -- K2.b`;
  const layout = await (await loadElk()).layout(buildElkGraph(modelOf(source), measure));
  const edges = allNodes(layout).flatMap((n) => n.edges ?? []);
  expect(edges.map((e) => e.id).sort()).toEqual(["Grand.g--K2.b", "Grand/Mid.m--Grand/K1.a", "bind:Grand.g--Grand/Mid.m", "bind:Grand/Mid.m--Grand/Mid/Leaf.l"].sort());
  for (const e of edges) expect(e.sections?.length, e.id).toBeGreaterThan(0);
});
