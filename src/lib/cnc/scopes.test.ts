// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncComponent, CncConnector, CncModel, CncNode } from "./model";

const TYPES = "component T { port p  port q }\nconnector K { role a initiator [*]  role b responder [*] }\n";

function ok(source: string): CncModel {
  const result = parseCnc(source);
    const { model } = result;
    const diagnostics = placed(result);
  expect(diagnostics).toEqual([]);
  if (!model) throw new Error("expected a model");
  return model;
}
const codes = (src: string) => placed(parseCnc(src)).map((d) => d.code);
const find = (nodes: readonly CncNode[], name: string): CncNode => {
  const n = nodes.find((c) => c.name === name);
  if (!n) throw new Error(`no node ${name}`);
  return n;
};
const comp = (nodes: readonly CncNode[], name: string): CncComponent => {
  const n = find(nodes, name);
  if (n.kind !== "component") throw new Error(`${name} is not a component`);
  return n;
};
const conn = (nodes: readonly CncNode[], name: string): CncConnector => {
  const n = find(nodes, name);
  if (n.kind !== "connector") throw new Error(`${name} is not a connector`);
  return n;
};

/** Every path ID the model hands out, with the node it belongs to. */
function allIds(model: CncModel): string[] {
  const ids: string[] = [];
  const walk = (nodes: readonly CncNode[]) => {
    for (const n of nodes) {
      ids.push(n.id);
      if (n.kind === "component") {
        ids.push(...n.ports.map((p) => p.id));
        walk(n.children);
      } else ids.push(...n.roles.map((r) => r.id));
    }
  };
  walk(model.children);
  return ids;
}

describe("path IDs at depth", () => {
  const SRC = `${TYPES}
L1 : component {
  port a1
  L2 : component {
    port a2
    L3 : component {
      port a3
      L4 : T
      L5 : T
      c : K
      L4.p -[d : K]-> L5.q
      attach L4.q -- c.a
      bind a3 -> L4.p
    }
    bind a2 -> L3.a3
  }
  bind a1 -> L2.a2
}
`;

  test("instances join their ancestors' names with a slash, ports and roles add a dot and their name", () => {
    const m = ok(SRC);
    const l1 = comp(m.children, "L1");
    const l2 = comp(l1.children, "L2");
    const l3 = comp(l2.children, "L3");
    expect([l1.id, l2.id, l3.id]).toEqual(["L1", "L1/L2", "L1/L2/L3"]);
    expect([l1.ports[0].id, l2.ports[0].id, l3.ports[0].id]).toEqual(["L1.a1", "L1/L2.a2", "L1/L2/L3.a3"]);
    expect(l3.children.map((c) => c.id)).toEqual(["L1/L2/L3/L4", "L1/L2/L3/L5", "L1/L2/L3/c", "L1/L2/L3/d"]);
    expect(comp(l3.children, "L4").ports.map((p) => p.id)).toEqual(["L1/L2/L3/L4.p", "L1/L2/L3/L4.q"]);
    expect(conn(l3.children, "c").roles.map((r) => r.id)).toEqual(["L1/L2/L3/c.a", "L1/L2/L3/c.b"]);
    expect(conn(l3.children, "d").roles.map((r) => r.id)).toEqual(["L1/L2/L3/d.a", "L1/L2/L3/d.b"]);
  });

  test("ownerId is the path ID of the owner, and an ID is the owner's ID plus a dot plus the name", () => {
    const m = ok(SRC);
    const l3 = comp(comp(comp(m.children, "L1").children, "L2").children, "L3");
    for (const p of comp(l3.children, "L4").ports) {
      expect(p.ownerId).toBe("L1/L2/L3/L4");
      expect(p.id).toBe(`${p.ownerId}.${p.name}`);
    }
    for (const r of conn(l3.children, "d").roles) expect(r.ownerId).toBe("L1/L2/L3/d");
  });

  test("attachments and bindings carry full path IDs and live in the scope that holds both ends", () => {
    const m = ok(SRC);
    const l1 = comp(m.children, "L1");
    const l2 = comp(l1.children, "L2");
    const l3 = comp(l2.children, "L3");
    expect(m.attachments).toEqual([]);
    expect(l1.attachments).toEqual([]);
    expect(l2.attachments).toEqual([]);
    expect(l3.attachments).toEqual([
      { port: "L1/L2/L3/L4.p", role: "L1/L2/L3/d.a" },
      { port: "L1/L2/L3/L5.q", role: "L1/L2/L3/d.b" },
      { port: "L1/L2/L3/L4.q", role: "L1/L2/L3/c.a" },
    ]);
    expect(l3.bindings).toEqual([{ outer: "L1/L2/L3.a3", inner: "L1/L2/L3/L4.p" }]);
    expect(l2.bindings).toEqual([{ outer: "L1/L2.a2", inner: "L1/L2/L3.a3" }]);
    expect(l1.bindings).toEqual([{ outer: "L1.a1", inner: "L1/L2.a2" }]);
  });

  test("every ID in the model is unique, even when names repeat in different scopes", () => {
    const m = ok(`${TYPES}
A : component { port p  X : T  c : K  attach X.p -- c.a }
B : component { port p  X : T  c : K  attach X.p -- c.a }
X : T
c : K
`);
    const ids = allIds(m);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["X", "A/X", "B/X", "c", "A/c", "B/c", "A.p", "B.p", "A/X.p", "B/X.p", "A/c.a", "B/c.a", "c.a"]));
  });

  test("a deep chain of 64 levels gives a 64-segment path", () => {
    const names = Array.from({ length: 64 }, (_, i) => `n${i}`);
    const m = ok(`${names.map((n) => `${n} : component {`).join("\n")}\nport leaf\n${"}".repeat(64)}`);
    let node = comp(m.children, "n0");
    for (let i = 1; i < 64; i++) node = comp(node.children, `n${i}`);
    expect(node.id).toBe(names.join("/"));
    expect(node.ports[0].id).toBe(`${names.join("/")}.leaf`);
  });

  test("the instance's type does not change its ID, its name does", () => {
    const a = comp(ok("component S\ncomponent U\nO : component { X : S }").children, "O");
    const b = comp(ok("component S\ncomponent U\nO : component { X : U }").children, "O");
    expect(a.children[0].id).toBe(b.children[0].id);
    expect(comp(ok("O : component { X : component }").children, "O").children[0].id).toBe("O/X");
    expect(comp(ok("O : component { Y : component }").children, "O").children[0].id).toBe("O/Y");
  });
});

describe("references do not depend on declaration order", () => {
  test("a composite refers to its later children and its later port from earlier statements", () => {
    const m = ok(`${TYPES}O : component {
  bind later -> Y.q
  attach X.p -- c.a
  attach Y.p -- c.b
  X.q -[d : K]-> Y.q
  port later
  X : T
  Y : T
  c : K
}`);
    const o = comp(m.children, "O");
    expect(o.bindings).toEqual([{ outer: "O.later", inner: "O/Y.q" }]);
    expect(o.attachments).toHaveLength(4);
  });

  test("an inline connector may use a type that is declared after it", () => {
    const m = ok(`O : component { X.p -[c : K]-> Y.p  X : T  Y : T }\ncomponent T { port p }\nconnector K { role a initiator  role b responder }`);
    expect(comp(m.children, "O").attachments).toEqual([
      { port: "O/X.p", role: "O/c.a" },
      { port: "O/Y.p", role: "O/c.b" },
    ]);
  });

  test("a type's override target is declared after the instance and the instance is declared after its user", () => {
    const m = ok(`attach A.p -- C.a\nC : K { role a "Late" }\nA : T { port p "Late port" }\n${TYPES.replace("port q", "")}`);
    expect(comp(m.children, "A").ports[0].title).toBe("Late port");
    expect(conn(m.children, "C").roles[0].title).toBe("Late");
    expect(m.attachments).toEqual([{ port: "A.p", role: "C.a" }]);
  });

  test("an instance of a type declared at the end of the file", () => {
    const m = ok("A : T\nO : component { B : T }\ncomponent T { port p }");
    expect(comp(m.children, "A").ports.map((p) => p.id)).toEqual(["A.p"]);
    expect(comp(comp(m.children, "O").children, "B").ports.map((p) => p.id)).toEqual(["O/B.p"]);
  });

  test("order of children and attachments follows the source, whatever order they resolve in", () => {
    const m = ok(`${TYPES}attach B.p -- c.a
B : T
c : K
A : T
A.q -[d]-> B.q
attach A.p -- c.b`);
    expect(m.children.map((c) => c.name)).toEqual(["B", "c", "A", "d"]);
    expect(m.attachments.map((a) => `${a.port}-${a.role}`)).toEqual(["B.p-c.a", "A.q-d.a", "B.q-d.b", "A.p-c.b"]);
  });
});

describe("scope errors", () => {
  test.each([
    ["a name in the parent scope", `${TYPES}C : K\nO : component { X : T  attach X.p -- C.a }`, "E_SCOPE", "C"],
    ["a grandchild", `${TYPES}O : component { P : component { X : T }  c : K  attach X.p -- c.a }`, "E_SCOPE", "X"],
    ["a child of a sibling", `${TYPES}A : component { X : T }\nB : component { c : K  Y : T  attach Y.p -- c.a  attach X.p -- c.a }`, "E_SCOPE", "X"],
    ["the composite itself", `${TYPES}O : component { port p  c : K  attach O.p -- c.a }`, "E_SCOPE", "O"],
    ["a child from the top level", `${TYPES}O : component { X : T }\nc : K\nattach X.p -- c.a`, "E_SCOPE", "X"],
    ["a name that exists nowhere", `${TYPES}O : component { c : K  attach Q.p -- c.a }`, "E_UNRESOLVED_REF", "Q"],
    ["a type name", `${TYPES}c : K\nattach T.p -- c.a`, "E_UNRESOLVED_REF", "T"],
    ["a name inside a skipped instance", `${TYPES}c : K\nW : Nope { X : T }\nattach X.p -- c.a`, "E_UNRESOLVED_REF", "X"],
  ])("attach to %s", (_name, src, code, token) => {
    const diagnostics = placed(parseCnc(src));
    const hit = diagnostics.find((d) => d.code === code);
    expect(hit).toBeDefined();
    const lines = src.split("\n");
    const line = lines[hit!.from.line - 1];
    expect(line.slice(hit!.from.column, hit!.to.column)).toBe(token);
  });

  test("a name in the current scope wins over the same name elsewhere", () => {
    const m = ok(`${TYPES}X : T\nO : component { X : T  c : K  attach X.p -- c.a }`);
    expect(comp(m.children, "O").attachments).toEqual([{ port: "O/X.p", role: "O/c.a" }]);
  });

  test("an inline connector's ends must be direct children as well", () => {
    expect(codes(`${TYPES}O : component { P : component { X : T }  Y : T  Y.p -[c]-> X.q }`)).toEqual(["E_SCOPE"]);
    expect(codes(`${TYPES}Y : T\nO : component { X : T  Y.p -[c]-> X.q }`)).toEqual(["E_SCOPE"]);
  });

  test("bind reaches only direct children", () => {
    expect(codes(`${TYPES}O : component { port o  P : component { X : T }  bind o -> X.p }`)).toEqual(["E_SCOPE"]);
    expect(codes(`${TYPES}Y : T\nO : component { port o  bind o -> Y.p }`)).toEqual(["E_SCOPE"]);
  });

  test("bind's target must be a component port, its source one of the composite's own ports", () => {
    expect(codes(`${TYPES}O : component { port o  c : K  bind o -> c.a }`)).toEqual(["E_UNRESOLVED_REF"]);
    expect(codes(`${TYPES}O : component { X : T  bind nope -> X.p }`)).toEqual(["E_UNRESOLVED_REF"]);
    expect(codes(`${TYPES}O : component { port o  X : T  bind o -> X.nope }`)).toEqual(["E_UNRESOLVED_REF"]);
  });

  test("bind may use ports the composite inherits from its type, and target a nested composite's own port", () => {
    const m = ok(`component S { port out }\nO : S { X : S  bind out -> X.out }`);
    expect(comp(m.children, "O").bindings).toEqual([{ outer: "O.out", inner: "O/X.out" }]);
  });

  test("a kind mismatch in either slot is an unresolved reference at the owner", () => {
    expect(codes(`${TYPES}A : T\nB : T\nattach A.p -- B.p`)).toEqual(["E_UNRESOLVED_REF"]);
    expect(codes(`${TYPES}c : K\nd : K\nattach c.a -- d.a`)).toEqual(["E_UNRESOLVED_REF"]);
    expect(codes(`${TYPES}A : T\nc : K\nattach c.a -- A.q`)).toEqual(["E_UNRESOLVED_REF", "E_UNRESOLVED_REF"]);
  });

  test("a port name used as a role and a role name used as a port", () => {
    expect(codes(`${TYPES}A : T\nc : K\nattach A.a -- c.a`)).toEqual(["E_UNRESOLVED_REF"]);
    expect(codes(`${TYPES}A : T\nc : K\nattach A.p -- c.p`)).toEqual(["E_UNRESOLVED_REF"]);
  });

  test("a failed reference does not stop the other ports of the same statement", () => {
    const result = parseCnc(`${TYPES}A : T\nc : K\nattach A.p, A.nope, A.q -- c.a`);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNRESOLVED_REF"]);
    expect(model).toBeNull();
  });
});

describe("inline connectors in composites", () => {
  test("an untyped one, between children, lives in the composite", () => {
    const m = ok(`${TYPES}O : component { X : T  Y : T  X.p -[c "Link"]-> Y.q { caption "hi"  prop n = 1 } }`);
    const o = comp(m.children, "O");
    expect(m.children.map((c) => c.id)).toEqual(["O"]);
    expect(o.children.map((c) => c.id)).toEqual(["O/X", "O/Y", "O/c"]);
    const c = conn(o.children, "c");
    expect(c).toMatchObject({ inline: true, header: "Link", caption: "hi", props: [{ key: "n", value: 1 }], style: {} });
    expect(c.roles.map((r) => [r.id, r.direction, r.attachmentCount])).toEqual([
      ["O/c.a", "initiator", 1],
      ["O/c.b", "responder", 1],
    ]);
    expect(o.attachments).toEqual([
      { port: "O/X.p", role: "O/c.a" },
      { port: "O/Y.q", role: "O/c.b" },
    ]);
    expect(m.attachments).toEqual([]);
  });

  test("a typed one brings the type's header, caption, props, style and roles", () => {
    const m = ok(`${TYPES}connector Q "Queue" {
  caption "{kind} queue"
  styles { dash: dashed  stroke: "#123" }
  prop kind: enum("fifo", "lifo") = "fifo"
  desc "a queue"
  role put initiator
  role take responder
}
O : component { X : T  Y : T  X.p -[c : Q]-> Y.q  X.q -[d : Q "Second" (put, take)]-> Y.p { prop kind = "lifo" } }`);
    const o = comp(m.children, "O");
    expect(conn(o.children, "c")).toMatchObject({
      header: "c · Queue",
      caption: "fifo queue",
      desc: "a queue",
      style: { dash: "dashed", stroke: "#123" },
      props: [{ key: "kind", value: "fifo" }],
      typeName: "Q",
      typeLabel: "Queue",
      inline: true,
    });
    expect(conn(o.children, "d")).toMatchObject({ header: "Second · Queue", caption: "lifo queue", props: [{ key: "kind", value: "lifo" }] });
    expect(conn(o.children, "d").roles.map((r) => r.id)).toEqual(["O/d.put", "O/d.take"]);
  });

  test("an inline connector two levels down puts both attachments into the innermost composite", () => {
    const m = ok(`${TYPES}A : component { B : component { X : T  Y : T  X.p -[c]-> Y.p } }`);
    const b = comp(comp(m.children, "A").children, "B");
    expect(b.attachments).toEqual([
      { port: "A/B/X.p", role: "A/B/c.a" },
      { port: "A/B/Y.p", role: "A/B/c.b" },
    ]);
    expect(comp(m.children, "A").attachments).toEqual([]);
    expect(conn(b.children, "c").id).toBe("A/B/c");
  });

  test("the same inline name in two composites is fine, twice in one is a duplicate at the second", () => {
    ok(`${TYPES}A : component { X : T  Y : T  X.p -[c]-> Y.p }\nB : component { X : T  Y : T  X.p -[c]-> Y.p }\nc : component`);
    const src = `${TYPES}A : component {\n  X : T\n  Y : T\n  X.p -[c]-> Y.p\n  X.q -[c]-> Y.q\n}`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([["E_DUP_NAME", 7, 8]]);
  });

  test("an inline name collides with a child declared in the same composite, before or after it", () => {
    expect(codes(`${TYPES}O : component { X : T  Y : T  c : component  X.p -[c]-> Y.p }`)).toEqual(["E_DUP_NAME"]);
    expect(codes(`${TYPES}O : component { X : T  Y : T  X.p -[c]-> Y.p  c : K }`)).toEqual(["E_DUP_NAME"]);
  });

  test("a duplicate inline connector adds no attachments and no follow-up errors", () => {
    const result = parseCnc(`${TYPES}O : component { X : T  Y : T  c : component  X.p -[c]-> Y.p }`);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_DUP_NAME"]);
    expect(model).toBeNull();
  });

  test("both ends may be the same child, even the same port", () => {
    const m = ok(`${TYPES}O : component { X : T  X.p -[c]-> X.p }`);
    expect(comp(m.children, "O").attachments).toEqual([
      { port: "O/X.p", role: "O/c.a" },
      { port: "O/X.p", role: "O/c.b" },
    ]);
  });

  test("two inline connectors of one type count their roles separately", () => {
    // The roles default to [0..1]; each connector has its own two attachments, so there is no E_MULT_MAX.
    const m = ok(`component T { port p }\nconnector K { role a initiator  role b responder }\nO : component { X : T  Y : T  X.p -[c1 : K]-> Y.p  X.p -[c2 : K]-> Y.p }`);
    const o = comp(m.children, "O");
    expect(conn(o.children, "c1").roles.map((r) => r.attachmentCount)).toEqual([1, 1]);
    expect(conn(o.children, "c2").roles.map((r) => r.attachmentCount)).toEqual([1, 1]);
  });

  test("an end that does not resolve costs one error, and the other end still attaches", () => {
    const diagnostics = placed(parseCnc(`${TYPES}O : component { X : T  X.p -[c]-> Nope.q }`));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNRESOLVED_REF"]);
  });

  test("a connector instance is not a valid inline end", () => {
    expect(codes(`${TYPES}O : component { X : T  c : K  X.p -[d]-> c.a }`)).toEqual(["E_UNRESOLVED_REF"]);
  });

  test("an inline connector inside a composite's own bind chain keeps both kinds of link", () => {
    const m = ok(`${TYPES}O : component {
  port o
  X : T
  Y : T
  X.p -[c]-> Y.p
  bind o -> X.q
  bind o -> Y.q
}`);
    const o = comp(m.children, "O");
    expect(o.attachments).toHaveLength(2);
    expect(o.bindings).toEqual([
      { outer: "O.o", inner: "O/X.q" },
      { outer: "O.o", inner: "O/Y.q" },
    ]);
  });
});

describe("what a component looks like in the model", () => {
  test("title, stereotype and typeName by the type's presence and label", () => {
    const m = ok(`component Labelled "lbl"
component Plain
A : Labelled "Title A"
B : Plain
C : component
D : component { E : component }
F : Labelled { G : component }
`);
    expect(m.children.map((c) => (c.kind === "component" ? [c.name, c.title, c.typeName, c.stereotype] : null))).toEqual([
      ["A", "Title A", "Labelled", "lbl"],
      ["B", "B", "Plain", "Plain"],
      ["C", "C", null, null],
      ["D", "D", null, "composite"],
      ["F", "F", "Labelled", "lbl"],
    ]);
  });

  test("a component that holds only a connector is a composite", () => {
    expect(comp(ok("O : component { c : connector }").children, "O").stereotype).toBe("composite");
  });

  test("a leaf has no children, attachments or bindings", () => {
    const leaf = comp(ok("A : component { port p }").children, "A");
    expect(leaf).toMatchObject({ children: [], attachments: [], bindings: [] });
  });

  test("connector header combines the instance's title and the type's label or name", () => {
    const m = ok(`connector Named
connector Labelled "Lbl"
a : Named
b : Labelled
c : Named "Mine"
d : Labelled "Mine"
e : connector
f : connector "Untyped label"
`);
    expect(m.children.map((c) => (c.kind === "connector" ? [c.title, c.header, c.typeLabel] : null))).toEqual([
      ["a", "a · Named", "Named"],
      ["b", "b · Lbl", "Lbl"],
      ["Mine", "Mine · Named", "Named"],
      ["Mine", "Mine · Lbl", "Lbl"],
      ["e", "e", null],
      ["Untyped label", "Untyped label", null],
    ]);
  });

  test("an instance of a connector type is a connector, of a component type a component", () => {
    const m = ok(`${TYPES}A : T\nc : K`);
    expect(m.children.map((c) => c.kind)).toEqual(["component", "connector"]);
    expect(conn(m.children, "c").inline).toBe(false);
  });
});
