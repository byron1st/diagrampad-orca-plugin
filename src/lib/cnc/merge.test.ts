// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import type { CncComponent, CncConnector, CncModel } from "./model";

function ok(source: string): CncModel {
  const { model, diagnostics } = parseCnc(source);
  expect(diagnostics).toEqual([]);
  if (!model) throw new Error("expected a model");
  return model;
}
const comp = (m: { children: readonly { kind: string; name: string }[] }, name: string) => m.children.find((c) => c.name === name) as CncComponent;
const conn = (m: { children: readonly { kind: string; name: string }[] }, name: string) => m.children.find((c) => c.name === name) as CncConnector;

describe("merging", () => {
  test.each([
    ['A : component { desc "one" desc "two" desc """three\n  four""" }', "one\ntwo\nthree\n  four"],
    ['component T { desc "a" desc "b" }\nA : T', "a\nb"],
    ['component T { desc "type" }\nA : T { desc "own" }', "own"],
  ])("desc %#", (src, desc) => {
    expect(comp(ok(src), "A").desc).toBe(desc);
  });

  test("instance values beat type defaults; the last assignment wins", () => {
    const m = ok(`component T { caption "{k}/{n}"  prop k = "tk"  prop n: number = 1 }
A : T
B : T { caption "own {k}"  caption "last {k}"  prop k = "bk"  prop k = "bk2"  prop n = 2 }
`);
    expect(comp(m, "A")).toMatchObject({ caption: "tk/1", props: [{ key: "k", value: "tk" }, { key: "n", value: 1 }] });
    expect(comp(m, "B")).toMatchObject({ caption: "last bk2", props: [{ key: "k", value: "bk2" }, { key: "n", value: 2 }] });
  });

  test("a declared prop without a default is unset until an instance sets it; unset props are not listed", () => {
    const m = ok(`component T { prop owner: string  prop tier: enum("gold", "silver") = "gold" }
A : T
B : T { prop extra = 1  prop owner = "me" }
`);
    expect(comp(m, "A").props).toEqual([{ key: "tier", value: "gold" }]);
    expect(comp(m, "B").props).toEqual([
      { key: "owner", value: "me" },
      { key: "tier", value: "gold" },
      { key: "extra", value: 1 },
    ]);
  });

  test("string keys may be reserved words", () => {
    const m = ok('A : component { prop "caption" = "x"  prop "two words" = 2 }');
    expect(comp(m, "A").props).toEqual([
      { key: "caption", value: "x" },
      { key: "two words", value: 2 },
    ]);
  });

  test("styles: several blocks merge and the later value wins", () => {
    const m = ok(`component T {
  styles { fill: "#fff"  stroke: red }
  styles { stroke: "rgb(1, 2, 3)"  strokeWidth: 1.5  dash: dotted }
  styles { dash: "dashed" }
}
A : T
B : component
`);
    expect(comp(m, "A").style).toEqual({ fill: "#fff", stroke: "rgb(1, 2, 3)", strokeWidth: 1.5, dash: "dashed" });
    expect(comp(m, "B").style).toEqual({});
  });

  test.each(["#abc", "#abcd", "#aabbcc", "#aabbccdd", "tomato", "Transparent", "currentColor", "rgba(0,0,0,.5)", "rgb(10%, 20%, 30%)", "hsl(120, 50%, 50%)", "hsla(120deg, 50%, 50%, 0.3)"])("color %s is accepted", (color) => {
    expect(parseCnc(`component T { styles { fill: "${color}" } }`).diagnostics).toEqual([]);
  });

  test.each(["#ab", "#abcde", "red blue", "rgb(1 2 3)", "hsl(1, 2, 3)", "notacolor", ""])("color %j is rejected", (color) => {
    expect(parseCnc(`component T { styles { stroke: "${color}" } }`).diagnostics.map((d) => d.code)).toEqual(["W_INVALID_STYLE_VALUE"]);
  });

  test("an ignored style value leaves the earlier one in place", () => {
    const { model, diagnostics } = parseCnc('component T { styles { fill: "#fff"  fill: "nope"  size: 3 } }\nA : T');
    expect(diagnostics.map((d) => d.code)).toEqual(["W_INVALID_STYLE_VALUE", "W_UNKNOWN_STYLE_PROP"]);
    expect(comp(model!, "A").style).toEqual({ fill: "#fff" });
  });
});

describe("port and role override", () => {
  const TYPE = `component T {
  port api "API" { desc "type desc"  prop version = "v1"  prop kept = 1 }
  port plain
}
`;

  test("an override replaces label and desc and merges props", () => {
    const m = ok(`${TYPE}A : T { port api "New" { desc "new desc"  prop version = "v2"  prop extra = 3 } }`);
    const a = comp(m, "A");
    expect(a.ports.map((p) => p.name)).toEqual(["api", "plain"]);
    expect(a.ports[0]).toMatchObject({
      title: "New",
      desc: "new desc",
      props: [
        { key: "version", value: "v2" },
        { key: "kept", value: 1 },
        { key: "extra", value: 3 },
      ],
    });
  });

  test("an override without label or desc keeps the type's", () => {
    const a = comp(ok(`${TYPE}A : T { port api { prop version = "v3" } }`), "A");
    expect(a.ports[0]).toMatchObject({ title: "API", desc: "type desc", props: [{ key: "version", value: "v3" }, { key: "kept", value: 1 }] });
  });

  test("the type's own ports are not touched by an instance", () => {
    const m = ok(`${TYPE}A : T { port api "New" }\nB : T`);
    expect(comp(m, "B").ports[0]).toMatchObject({ title: "API", desc: "type desc" });
  });

  test("an instance adds ports after the type's", () => {
    const a = comp(ok(`${TYPE}A : T { port zeta  port beta }`), "A");
    expect(a.ports.map((p) => p.name)).toEqual(["api", "plain", "zeta", "beta"]);
  });

  const KIND = `connector K {
  role pub initiator [1..*] "Publisher" { prop topic = "t" }
  role sub responder [*]
}
`;

  test("a role override without direction or multiplicity inherits both", () => {
    const c = conn(ok(`${KIND}C : K { role pub "Mine" { desc "d" }  role sub }\nA : component { port p }\nattach A.p -- C.pub`), "C");
    expect(c.roles[0]).toMatchObject({ title: "Mine", desc: "d", direction: "initiator", multiplicity: { min: 1, max: null } });
    expect(c.roles[1]).toMatchObject({ title: "sub", direction: "responder", multiplicity: { min: 0, max: null } });
  });

  test("restating the type's direction and multiplicity is fine", () => {
    const m = parseCnc(`${KIND}C : K { role pub initiator [1..*]  role sub responder [0..*] }`);
    expect(m.diagnostics.map((d) => d.code)).toEqual(["W_MULT_MIN"]);
  });

  test("a role the instance adds has the default multiplicity [0..1] and goes after the type's", () => {
    const c = conn(ok(`${KIND}C : K { role extra responder }\nA : component { port p }\nattach A.p -- C.pub`), "C");
    expect(c.roles.map((r) => r.name)).toEqual(["pub", "sub", "extra"]);
    expect(c.roles[2]).toMatchObject({ direction: "responder", multiplicity: { min: 0, max: 1 } });
  });
});

describe("caption substitution", () => {
  test("{{ and }} are literal braces", () => {
    const m = ok('component T { caption "{{x}} {k} {{{k}}}"  prop k = "v" }\nA : T');
    expect(comp(m, "A").caption).toBe("{x} v {v}");
  });

  test("numbers substitute as written; a missing key stays and warns once per key", () => {
    const { model, diagnostics } = parseCnc('component T { prop n: number = 2.50 }\nA : T { caption "{n} {gone} {gone} {n}" }');
    expect(comp(model!, "A").caption).toBe("2.5 {gone} {gone} 2.5");
    expect(diagnostics.map((d) => d.code)).toEqual(["W_CAPTION_PROP"]);
  });

  test("an unset declared prop counts as missing", () => {
    const { model, diagnostics } = parseCnc('component T { caption "{o}"  prop o: string }\nA : T');
    expect(comp(model!, "A").caption).toBe("{o}");
    expect(diagnostics.map((d) => d.code)).toEqual(["W_CAPTION_PROP"]);
  });

  test("an ad-hoc prop can fill a type's caption", () => {
    const { model, diagnostics } = parseCnc('component T { caption "{x}" }\nA : T { prop x = "ad hoc" }');
    expect(diagnostics).toEqual([]);
    expect(comp(model!, "A").caption).toBe("ad hoc");
  });

  test("lone braces are text", () => {
    expect(comp(ok('A : component { caption "a } b { c {}" }'), "A").caption).toBe("a } b { c {}");
  });
});

describe("connectors", () => {
  const COMP = "component T { port p  port q }\nA : T\nB : T\n";

  test("an untyped inline connector has roles a (initiator, left) and b (responder, right)", () => {
    const m = ok(`${COMP}A.p -[c "Label"]-> B.q`);
    const c = conn(m, "c");
    expect(c).toMatchObject({ inline: true, title: "Label", header: "Label", typeName: null, typeLabel: null, caption: null });
    expect(c.roles.map((r) => [r.name, r.direction, r.multiplicity, r.attachmentCount])).toEqual([
      ["a", "initiator", { min: 0, max: 1 }, 1],
      ["b", "responder", { min: 0, max: 1 }, 1],
    ]);
    expect(m.attachments).toEqual([
      { port: "A.p", role: "c.a" },
      { port: "B.q", role: "c.b" },
    ]);
  });

  test("an inline connector takes its roles' names from the parentheses", () => {
    const c = conn(ok(`${COMP}A.p -[c (src, dst)]-> B.q { caption "x"  desc "d"  prop k = 1 }`), "c");
    expect(c.roles.map((r) => r.name)).toEqual(["src", "dst"]);
    expect(c).toMatchObject({ caption: "x", desc: "d", props: [{ key: "k", value: 1 }] });
  });

  test("a typed inline connector puts the initiator role on the left whatever the type's order", () => {
    const m = ok(`${COMP}connector K "Kay" { role srv responder  role cli initiator }\nA.p -[c : K (cli, srv)]-> B.q`);
    expect(m.attachments).toEqual([
      { port: "A.p", role: "c.cli" },
      { port: "B.q", role: "c.srv" },
    ]);
    expect(conn(m, "c").header).toBe("c · Kay");
  });

  test("an inline connector's roles can be listed in the wrong order only by mistake", () => {
    const { diagnostics } = parseCnc(`${COMP}connector K { role srv responder  role cli initiator }\nA.p -[c : K (srv, cli)]-> B.q`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_INLINE_ROLES"]);
  });

  test("a nested inline connector has the path ID OrderSvc/C9", () => {
    const m = ok(`component T { port p  port q }
connector Chan "chan" { role a initiator  role b responder }
OrderSvc : component {
  X : T
  Y : T
  X.p -[C9 : Chan]-> Y.q
}`);
    const order = comp(m, "OrderSvc");
    expect(order.children.map((c) => c.id)).toEqual(["OrderSvc/X", "OrderSvc/Y", "OrderSvc/C9"]);
    expect(order.attachments).toEqual([
      { port: "OrderSvc/X.p", role: "OrderSvc/C9.a" },
      { port: "OrderSvc/Y.q", role: "OrderSvc/C9.b" },
    ]);
    expect(m.attachments).toEqual([]);
    const c9 = order.children[2] as CncConnector;
    expect(c9.roles.map((r) => r.id)).toEqual(["OrderSvc/C9.a", "OrderSvc/C9.b"]);
    expect(c9.header).toBe("C9 · chan");
  });

  test("attach: several ports in one statement equal one statement each, and duplicates merge", () => {
    const src = `connector K { role r initiator [*] }
component T { port p }
A : T
B : T
C : K
attach A.p, B.p -- C.r
attach A.p -- C.r
`;
    const { model, diagnostics } = parseCnc(src);
    expect(diagnostics.map((d) => d.code)).toEqual(["W_DUP_ATTACH"]);
    expect(model?.attachments).toEqual([
      { port: "A.p", role: "C.r" },
      { port: "B.p", role: "C.r" },
    ]);
    expect((model?.children[2] as CncConnector).roles[0].attachmentCount).toBe(2);
  });

  test("one port may attach to several roles, of either direction", () => {
    const m = ok(`connector K { role i initiator  role r responder }
component T { port p }
A : T
C : K
attach A.p -- C.i
attach A.p -- C.r`);
    expect(m.attachments).toHaveLength(2);
  });

  test("an attach in a composite sees only its direct children; the root sees only top-level ones", () => {
    const { diagnostics } = parseCnc(`component T { port p }
connector K { role a initiator }
O : component {
  X : T
  C : K
  attach X.p -- C.a
}
attach O.p -- O.a`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNRESOLVED_REF", "E_UNRESOLVED_REF"]);
  });

  test("bind delegates a composite port to a child port; several bindings from one port are fine", () => {
    const m = ok(`component T { port p }
O : component {
  port out
  X : T
  Y : T
  bind out -> X.p
  bind out -> Y.p
}`);
    expect(comp(m, "O").bindings).toEqual([
      { outer: "O.out", inner: "O/X.p" },
      { outer: "O.out", inner: "O/Y.p" },
    ]);
  });

  test("references do not depend on declaration order", () => {
    const m = ok(`attach A.p -- C.a\nC : K\nA : T\ncomponent T { port p }\nconnector K { role a initiator }`);
    expect(m.attachments).toEqual([{ port: "A.p", role: "C.a" }]);
  });

  test("types and instances have separate name spaces; types are visible at any depth", () => {
    const m = ok("component T { port p }\nT : T\nO : component { Inner : T }");
    expect(comp(m, "T").typeName).toBe("T");
    expect((comp(m, "O").children[0] as CncComponent).typeName).toBe("T");
  });

  test("a name may repeat in different scopes", () => {
    ok("O : component { X : component }\nP : component { X : component }\nX : component");
  });
});

test("an enum of integers accepts integer defaults, and a string key may collide with a reserved word", () => {
  const m = ok('component T { prop qos: enum(0, 1, 2) = 1 }\nA : T { prop qos = 2 }');
  expect(comp(m, "A").props).toEqual([{ key: "qos", value: 2 }]);
});
