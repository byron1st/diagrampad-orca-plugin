// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncComponent, CncConnector, CncModel } from "./model";

const BASE = "component T { port p  port q }\nA : T\nB : T\n";
const CONNECTOR = (roles: string) => `connector K { ${roles} }\n`;
const at = (src: string) => placed(parseCnc(src)).map((d) => [d.code, d.from.line, d.from.column, d.to.line, d.to.column]);

function ok(src: string): CncModel {
  const { model, diagnostics } = parseCnc(src);
  expect(diagnostics).toEqual([]);
  if (!model) throw new Error("expected a model");
  return model;
}
const connectorNamed = (m: CncModel, name: string) => m.children.find((c) => c.name === name) as CncConnector;

describe("typed inline connectors: the type's roles", () => {
  // Source rows: each `A.p -[c : K ...]-> B.q` below is on line 5 of BASE + a one-line type.
  const use = (roles: string, tail = "") => `${BASE}${CONNECTOR(roles)}A.p -[c : K${tail}]-> B.q`;

  test.each([
    ["no roles", "", 0],
    ["one role", "role a initiator", 1],
    ["three roles", "role a initiator  role b responder  role c responder", 3],
    ["four roles", "role a initiator  role b responder  role c initiator  role d responder", 4],
  ])("E_INLINE_ARITY for a type with %s, at the type token", (_name, roles) => {
    const src = use(roles);
    const line = src.split("\n").findIndex((l) => l.startsWith("A.p")) + 1;
    expect(at(src)).toEqual([["E_INLINE_ARITY", line, 10, line, 11]]);
  });

  test("a type without a block has no roles", () => {
    expect(at(`${BASE}connector K\nA.p -[c : K]-> B.q`)).toEqual([["E_INLINE_ARITY", 5, 10, 5, 11]]);
  });

  test.each([
    ["two initiators", "role a initiator  role b initiator"],
    ["two responders", "role a responder  role b responder"],
  ])("E_INLINE_ROLES for %s (a peer-shaped type), at the type token", (_name, roles) => {
    const src = use(roles);
    const line = src.split("\n").findIndex((l) => l.startsWith("A.p")) + 1;
    expect(at(src)).toEqual([["E_INLINE_ROLES", line, 10, line, 11]]);
  });

  test("the same peer-shaped type is usable with an instance declaration and attach", () => {
    ok(`${BASE}${CONNECTOR("role a initiator [*]  role b initiator [*]")}C : K\nattach A.p -- C.a\nattach B.q -- C.b`);
  });

  test("the initiator role goes left whatever order the type lists them in", () => {
    const m = ok(`${BASE}${CONNECTOR("role r responder  role i initiator")}A.p -[c : K]-> B.q`);
    expect(m.attachments).toEqual([
      { port: "A.p", role: "c.i" },
      { port: "B.q", role: "c.r" },
    ]);
    // Roles keep the type's declared order in the connector, independent of which side they attach to.
    expect(connectorNamed(m, "c").roles.map((r) => r.name)).toEqual(["r", "i"]);
  });

  test("a type's multiplicities, labels and props reach the inline connector's roles", () => {
    const m = ok(`${BASE}connector K {
  role src initiator [1] "Source" { prop topic = "t" }
  role dst responder [1..2] "Sink"
}
A.p -[c : K]-> B.q`);
    expect(connectorNamed(m, "c").roles).toMatchObject([
      { name: "src", title: "Source", multiplicity: { min: 1, max: 1 }, props: [{ key: "topic", value: "t" }], attachmentCount: 1 },
      { name: "dst", title: "Sink", multiplicity: { min: 1, max: 2 }, attachmentCount: 1 },
    ]);
  });

  test("two inline connectors of one type have separate roles, so the second raises no E_MULT_MAX", () => {
    expect(parseCnc(`${BASE}${CONNECTOR("role a initiator  role b responder")}A.p -[c1 : K]-> B.q\nA.q -[c2 : K]-> B.p`).diagnostics).toEqual([]);
  });
});

describe("the role list in parentheses", () => {
  const TYPE = CONNECTOR("role cli initiator  role srv responder");
  const use = (roles: string) => `${BASE}${TYPE}A.p -[c : K (${roles})]-> B.q`;

  test("names that match the type, in (initiator, responder) order, are accepted", () => {
    const m = ok(use("cli, srv"));
    expect(m.attachments).toEqual([
      { port: "A.p", role: "c.cli" },
      { port: "B.q", role: "c.srv" },
    ]);
  });

  test("an unknown name is E_INLINE_ROLES on that name", () => {
    expect(at(use("cli, nope"))).toEqual([["E_INLINE_ROLES", 5, 18, 5, 22]]);
    expect(at(use("nope, srv"))).toEqual([["E_INLINE_ROLES", 5, 13, 5, 17]]);
  });

  test("the right names in the wrong order are E_INLINE_ROLES over both names", () => {
    expect(at(use("srv, cli"))).toEqual([["E_INLINE_ROLES", 5, 13, 5, 21]]);
  });

  test("a repeated name is a duplicate at the second", () => {
    expect(at(use("cli, cli"))).toEqual([["E_DUP_NAME", 5, 18, 5, 21]]);
    expect(at(use("srv, srv"))).toEqual([["E_DUP_NAME", 5, 18, 5, 21]]);
  });

  test("a parenthesised list on an untyped connector names its roles; the left one initiates", () => {
    const m = ok(`${BASE}A.p -[c (from, to)]-> B.q`);
    expect(connectorNamed(m, "c").roles.map((r) => [r.name, r.direction])).toEqual([
      ["from", "initiator"],
      ["to", "responder"],
    ]);
  });

  test("an untyped connector with equal role names is E_DUP_NAME at the second", () => {
    expect(at(`${BASE}A.p -[c (x, x)]-> B.q`)).toEqual([["E_DUP_NAME", 4, 12, 4, 13]]);
  });

  test("label, type and roles together; label and roles in the wrong order", () => {
    const m = ok(`${BASE}${TYPE}A.p -[c : K "Link" (cli, srv)]-> B.q`);
    expect(connectorNamed(m, "c")).toMatchObject({ title: "Link", header: "Link · K" });
    expect(parseCnc(`${BASE}${TYPE}A.p -[c : K (cli, srv) "Link"]-> B.q`).diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("role names in the list may be the contextual keywords", () => {
    ok(`${BASE}A.p -[c (initiator, responder)]-> B.q`);
  });
});

describe("what an inline connector declares", () => {
  test("an untyped one has roles a and b with the default multiplicity, and no type", () => {
    const c = connectorNamed(ok(`${BASE}A.p -[c]-> B.q`), "c");
    expect(c).toMatchObject({ kind: "connector", inline: true, typeName: null, typeLabel: null, header: "c", title: "c", desc: null, caption: null, props: [], style: {} });
    expect(c.roles.map((r) => [r.id, r.name, r.title, r.direction, r.multiplicity, r.desc, r.props])).toEqual([
      ["c.a", "a", "a", "initiator", { min: 0, max: 1 }, null, []],
      ["c.b", "b", "b", "responder", { min: 0, max: 1 }, null, []],
    ]);
  });

  test("the label is the title and the header of an untyped one", () => {
    const c = connectorNamed(ok(`${BASE}A.p -[c "Audit trail"]-> B.q`), "c");
    expect([c.title, c.header]).toEqual(["Audit trail", "Audit trail"]);
  });

  test("a typed one's header is the label (or name) and the type's label (or name)", () => {
    const m = ok(`${BASE}connector Plain { role a initiator  role b responder }
connector Fancy "Fancy One" { role a initiator  role b responder }
A.p -[c1 : Plain]-> B.q
A.p -[c2 : Fancy]-> B.q
A.q -[c3 : Plain "Mine"]-> B.p
A.q -[c4 : Fancy "Mine"]-> B.p`);
    expect(["c1", "c2", "c3", "c4"].map((n) => connectorNamed(m, n).header)).toEqual(["c1 · Plain", "c2 · Fancy One", "Mine · Plain", "Mine · Fancy One"]);
  });

  test("the block may hold desc, caption and prop; a desc in the block replaces the type's, props override defaults", () => {
    const m = ok(`${BASE}connector K {
  desc "type"
  caption "{who} says {what}"
  prop who: string = "type"
  prop what = "hi"
  role a initiator
  role b responder
}
A.p -[c : K]-> B.q
A.q -[d : K]-> B.p { desc "one"  desc "two"  caption "d: {who}"  prop who = "d" }`);
    expect(connectorNamed(m, "c")).toMatchObject({ desc: "type", caption: "type says hi" });
    expect(connectorNamed(m, "d")).toMatchObject({ desc: "one\ntwo", caption: "d: d", props: [{ key: "who", value: "d" }, { key: "what", value: "hi" }] });
  });

  test("an inline connector is one more child of its scope, between and after its neighbours in source order", () => {
    const m = ok(`${BASE}A.p -[x]-> B.q\nC : component\nA.q -[y]-> B.p\nD : component`);
    expect(m.children.map((c) => c.name)).toEqual(["A", "B", "x", "C", "y", "D"]);
  });

  test("it shares the instance namespace with components and connectors", () => {
    expect(at(`${BASE}K : component\nA.p -[K]-> B.q`)).toEqual([["E_DUP_NAME", 5, 6, 5, 7]]);
    expect(at(`${BASE}connector Kt { role a initiator }\nK : Kt\nA.p -[K]-> B.q`)).toEqual([["E_DUP_NAME", 6, 6, 6, 7]]);
  });

  test("a type with the same name as the inline connector does not collide", () => {
    ok(`${BASE}component x\nA.p -[x]-> B.q`);
  });

  test("an unknown or wrong-kind type is flagged once on the type token, with no follow-up errors", () => {
    expect(at(`${BASE}A.p -[c : Nope]-> B.q`)).toEqual([["E_UNKNOWN_TYPE", 4, 10, 4, 14]]);
    expect(at(`${BASE}A.p -[c : T]-> B.q`)).toEqual([["E_ELEMENT_KIND", 4, 10, 4, 11]]);
    // Even with a role list: the type is the problem, not the names.
    expect(at(`${BASE}A.p -[c : Nope (x, y)]-> B.q`)).toEqual([["E_UNKNOWN_TYPE", 4, 10, 4, 14]]);
    expect(at(`${BASE}A.p -[c : T (x, y)]-> B.q`)).toEqual([["E_ELEMENT_KIND", 4, 10, 4, 11]]);
  });

  test("a failed inline connector leaves no attachments and a later reference to its name stays quiet", () => {
    const { model, diagnostics } = parseCnc(`${BASE}connector Kc { role a initiator [*] }\nA.p -[c : Kc]-> B.q\nattach A.q -- c.a`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_INLINE_ARITY"]);
    expect(model).toBeNull();
  });

  test("the ends are references like any other: kinds, scope and existence are checked, one error per bad end", () => {
    expect(at(`${BASE}A.zz -[c]-> B.zz`).map((d) => d[0])).toEqual(["E_UNRESOLVED_REF", "E_UNRESOLVED_REF"]);
    expect(at(`${BASE}A.p -[c]-> Nope.q`)).toEqual([["E_UNRESOLVED_REF", 4, 11, 4, 15]]);
    expect(at(`${BASE}O : component { Z : T }\nZ.p -[c]-> B.q`)).toEqual([["E_SCOPE", 5, 0, 5, 1]]);
  });

  test("it works for components nested several levels deep and for composites as ends", () => {
    const m = ok(`component T { port p }
O : component { P : component { port p  I : T  bind p -> I.p }  Q : component { port p  J : T  bind p -> J.p }  P.p -[c]-> Q.p }`);
    const o = m.children[0] as CncComponent;
    expect(o.attachments).toEqual([
      { port: "O/P.p", role: "O/c.a" },
      { port: "O/Q.p", role: "O/c.b" },
    ]);
  });
});
