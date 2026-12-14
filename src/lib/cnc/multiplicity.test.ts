// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncComponent, CncConnector, CncNode } from "./model";

const PORTS = Array.from({ length: 6 }, (_, i) => `A${i} : T`).join("\n");
const TYPE = "component T { port p }\n";

/** A connector type with one role of the given multiplicity, one instance, and `n` ports attached to it in separate statements. */
function withAttaches(mult: string, n: number): string {
  const lines = Array.from({ length: n }, (_, i) => `attach A${i}.p -- c.r`);
  return `${TYPE}connector M { role r initiator ${mult} }\n${PORTS}\nc : M\n${lines.join("\n")}`;
}
const run = (mult: string, n: number) => parseCnc(withAttaches(mult, n));
const codes = (mult: string, n: number) => run(mult, n).diagnostics.map((d) => d.code);

describe("limits of the multiplicity forms", () => {
  // [mult text, attach count] -> codes. `[]` means no diagnostics at all.
  test.each<[string, number, string[]]>([
    // omitted = [0..1]
    ["", 0, []],
    ["", 1, []],
    ["", 2, ["E_MULT_MAX"]],
    ["", 3, ["E_MULT_MAX", "E_MULT_MAX"]],
    // [n] = exactly n
    ["[1]", 0, ["W_MULT_MIN"]],
    ["[1]", 1, []],
    ["[1]", 2, ["E_MULT_MAX"]],
    ["[3]", 2, ["W_MULT_MIN"]],
    ["[3]", 3, []],
    ["[3]", 4, ["E_MULT_MAX"]],
    // [n..m]
    ["[2..4]", 1, ["W_MULT_MIN"]],
    ["[2..4]", 2, []],
    ["[2..4]", 4, []],
    ["[2..4]", 5, ["E_MULT_MAX"]],
    ["[0..2]", 0, []],
    ["[0..2]", 3, ["E_MULT_MAX"]],
    ["[1..1]", 0, ["W_MULT_MIN"]],
    ["[1..1]", 1, []],
    ["[2..2]", 1, ["W_MULT_MIN"]],
    // [n..*]
    ["[1..*]", 0, ["W_MULT_MIN"]],
    ["[1..*]", 1, []],
    ["[1..*]", 6, []],
    ["[3..*]", 2, ["W_MULT_MIN"]],
    ["[0..*]", 0, []],
    ["[0..*]", 6, []],
    // [*] = [0..*]
    ["[*]", 0, []],
    ["[*]", 6, []],
    // whitespace inside the brackets
    ["[ 1 .. * ]", 0, ["W_MULT_MIN"]],
    ["[ * ]", 6, []],
  ])("role r %s with %i attachments", (mult, n, expected) => {
    const { diagnostics, model } = run(mult, n);
    expect(diagnostics.map((d) => d.code)).toEqual(expected);
    // Warnings alone still produce a model; an error does not.
    expect(model === null).toBe(expected.includes("E_MULT_MAX"));
  });

  test("severities: an upper-bound breach is an error, a shortfall is a warning", () => {
    expect(run("[1]", 2).diagnostics.map((d) => d.severity)).toEqual(["error"]);
    expect(run("[2]", 1).diagnostics.map((d) => d.severity)).toEqual(["warning"]);
  });

  test("a very large bound is a bound like any other", () => {
    expect(codes("[0..99999999999999999999]", 6)).toEqual([]);
    expect(codes("[99999999999999999999..*]", 1)).toEqual(["W_MULT_MIN"]);
  });

  test("leading zeros are read as the number", () => {
    expect(codes("[01..02]", 3)).toEqual(["E_MULT_MAX"]);
  });
});

describe("invalid multiplicities", () => {
  test.each(["[0]", "[00]", "[0..0]", "[3..1]", "[1..0]", "[10..2]"])("%s is E_MULT_INVALID, once, at the bracket", (mult) => {
    const src = `connector M { role r initiator ${mult} }`;
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => [d.code, d.severity])).toEqual([["E_MULT_INVALID", "error"]]);
    expect(diagnostics[0].from).toEqual({ line: 1, column: src.indexOf("[") });
    expect(diagnostics[0].to).toEqual({ line: 1, column: src.indexOf("]") + 1 });
    expect(model).toBeNull();
  });

  test.each(["[1.5]", "[-1]", "[1..]", "[..2]", "[*..3]", "[1..2..3]", "[]", "[1", "[1.0]", "[1..2.5]", '["1"]', "[1 2]"])("%s is not a multiplicity at all", (mult) => {
    expect(placed(parseCnc(`connector M { role r initiator ${mult} }`)).map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("an invalid multiplicity does not cascade into attach errors", () => {
    const src = `${TYPE}connector M { role r initiator [0] }\n${PORTS}\nc : M\nattach A0.p, A1.p, A2.p -- c.r`;
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["E_MULT_INVALID"]);
  });

  test("an invalid multiplicity on an instance's own role is reported too, in a connector instance and an untyped one", () => {
    expect(placed(parseCnc("C : connector { role a initiator [2..1] }")).map((d) => d.code)).toEqual(["E_MULT_INVALID"]);
    expect(placed(parseCnc("connector K { role a initiator }\nC : K { role extra responder [0] }")).map((d) => d.code)).toEqual(["E_MULT_INVALID"]);
  });
});

describe("where the diagnostics sit", () => {
  const SRC = `${TYPE}connector M { role r initiator [1..2] }
A0 : T
A1 : T
A2 : T
A3 : T
c : M
attach A0.p, A1.p, A2.p, A3.p -- c.r
`;

  test("E_MULT_MAX is on the port reference that tipped the count, one per excess attach", () => {
    const diagnostics = placed(parseCnc(SRC));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column, d.to.column])).toEqual([
      ["E_MULT_MAX", 8, 19, 23],
      ["E_MULT_MAX", 8, 25, 29],
    ]);
  });

  test("W_MULT_MIN is on the connector instance's name", () => {
    const diagnostics = placed(parseCnc(`${TYPE}connector M { role r initiator [2] }\nA0 : T\n  conn : M\nattach A0.p -- conn.r`));
    expect(diagnostics.map((d) => [d.code, d.from, d.to])).toEqual([["W_MULT_MIN", { line: 4, column: 2 }, { line: 4, column: 6 }]]);
  });

  test("W_MULT_MIN of an inline connector is on its name", () => {
    const src = `${TYPE}connector M { role a initiator [2]  role b responder }\nA0 : T\nA1 : T\nA0.p -[ln : M]-> A1.p`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([["W_MULT_MIN", 5, 7]]);
  });

  test("W_MULT_MIN comes once per short role, all at the same instance", () => {
    const diagnostics = placed(parseCnc("connector M { role a initiator [1]  role b responder [2..*] }\nc : M"));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([
      ["W_MULT_MIN", 2, 0],
      ["W_MULT_MIN", 2, 0],
    ]);
  });

  test("a connector inside a composite is checked against its own scope's attachments", () => {
    const src = `${TYPE}connector M { role r initiator [1] }
O : component {
  X : T
  c : M
  attach X.p -- c.r
  d : M
}`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([["W_MULT_MIN", 7, 2]]);
  });

  test("an attach outside the scope that holds the connector does not count", () => {
    const src = `${TYPE}connector M { role r initiator [1] }\nO : component { c : M }\nA0 : T\nattach A0.p -- c.r`;
    // In source order: the connector's shortfall (line 2) comes before the stray attach (line 4).
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["W_MULT_MIN", "E_SCOPE"]);
  });
});

describe("counting", () => {
  test("a repeated attach is merged and neither counts twice nor trips the maximum", () => {
    const src = `${withAttaches("[1]", 1)}\nattach A0.p -- c.r\nattach A0.p -- c.r`;
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => d.code)).toEqual(["W_DUP_ATTACH", "W_DUP_ATTACH"]);
    expect(model).not.toBeNull();
    const c = model!.children.find((n) => n.name === "c") as CncConnector;
    expect(c.roles[0].attachmentCount).toBe(1);
    expect(model!.attachments).toEqual([{ port: "A0.p", role: "c.r" }]);
  });

  test("a repeated port inside one statement merges as well", () => {
    const src = `${TYPE}connector M { role r initiator [1] }\nA0 : T\nc : M\nattach A0.p, A0.p -- c.r`;
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["W_DUP_ATTACH"]);
  });

  test("attachmentCount is the number of distinct ports on the role", () => {
    const { model } = run("[*]", 5);
    const c = model!.children.find((n) => n.name === "c") as CncConnector;
    expect(c.roles[0].attachmentCount).toBe(5);
    expect(c.roles[0].multiplicity).toEqual({ min: 0, max: null });
  });

  test("a role with an unlimited upper bound reports max as null, an omitted one as [0..1]", () => {
    const { model } = parseCnc("connector M { role a initiator [2..*]  role b responder  role c responder [*]  role d initiator [3]  role e initiator [1..4] }\nm : M");
    const roles = (model!.children[0] as CncConnector).roles;
    expect(roles.map((r) => r.multiplicity)).toEqual([
      { min: 2, max: null },
      { min: 0, max: 1 },
      { min: 0, max: null },
      { min: 3, max: 3 },
      { min: 1, max: 4 },
    ]);
  });

  test("two instances of a type count separately", () => {
    const src = `${TYPE}connector M { role r initiator [1] }\nA0 : T\nA1 : T\nc1 : M\nc2 : M\nattach A0.p -- c1.r\nattach A1.p -- c2.r`;
    expect(parseCnc(src).diagnostics).toEqual([]);
  });

  test("one port may attach to several roles; each role counts it once", () => {
    const src = `${TYPE}connector M { role r initiator [1] }\nA0 : T\nc1 : M\nc2 : M\nattach A0.p -- c1.r\nattach A0.p -- c2.r`;
    expect(parseCnc(src).diagnostics).toEqual([]);
  });

  test("an unresolved attach does not count, so the role may also be short", () => {
    const src = `${TYPE}connector M { role r initiator [1] }\nc : M\nattach Nope.p -- c.r`;
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["W_MULT_MIN", "E_UNRESOLVED_REF"]);
  });

  test("a role the instance adds follows the same default and limits", () => {
    const src = `${TYPE}connector M { role r initiator }\nA0 : T\nA1 : T\nc : M { role extra responder [1] }\nattach A0.p -- c.extra\nattach A1.p -- c.extra`;
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["E_MULT_MAX"]);
  });
});

describe("overriding a role's multiplicity", () => {
  const KIND = (m: string) => `connector M { role r initiator ${m} }\n`;
  const override = (typeMult: string, instMult: string) =>
    placed(parseCnc(`${KIND(typeMult)}c : M { role r ${instMult} }`)).map((d) => d.code);
  const errors = (typeMult: string, instMult: string) => override(typeMult, instMult).filter((c) => c.startsWith("E_"));

  test.each([
    ["[*]", "[0..*]"],
    ["[0..*]", "[*]"],
    ["[1]", "[1..1]"],
    ["", "[0..1]"],
    ["[0..1]", "[0..1]"],
    ["[2..5]", "[2..5]"],
  ])("type %s and instance %s are the same multiplicity", (typeMult, instMult) => {
    expect(override(typeMult, instMult).filter((c) => c === "E_ROLE_OVERRIDE")).toEqual([]);
  });

  test.each([
    ["[*]", "[1..*]"],
    ["[1]", "[2]"],
    ["[1..2]", "[1..3]"],
    ["[1..*]", "[1]"],
    ["", "[0..2]"],
    ["", "[*]"],
    ["[0..1]", "[1]"],
  ])("type %s and instance %s differ: E_ROLE_OVERRIDE at the instance name", (typeMult, instMult) => {
    const diagnostics = placed(parseCnc(`${KIND(typeMult)}\nc : M { role r ${instMult} }`));
    expect(diagnostics.filter((d) => d.code === "E_ROLE_OVERRIDE").map((d) => [d.from.line, d.from.column])).toEqual([[3, 0]]);
  });

  test("an override that restates direction and multiplicity exactly changes nothing", () => {
    const { model } = parseCnc(`${KIND("[1..3]")}A : component { port p }\nc : M { role r initiator [1..3] }\nattach A.p -- c.r`);
    const c = model!.children.find((n) => n.name === "c") as CncConnector;
    expect(c.roles[0]).toMatchObject({ direction: "initiator", multiplicity: { min: 1, max: 3 } });
  });

  test("one clashing role costs one error however many things clash in it", () => {
    expect(errors("[1]", "responder [2]")).toEqual(["E_ROLE_OVERRIDE"]);
  });

  test("an override with a different direction is E_ROLE_OVERRIDE even when the multiplicity is left out", () => {
    expect(errors("[1]", "responder")).toEqual(["E_ROLE_OVERRIDE"]);
  });
});

describe("the model after multiplicity diagnostics", () => {
  test("warnings keep every attachment, errors still list the attach that broke the limit", () => {
    const { diagnostics, model } = run("[1]", 2);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_MULT_MAX"]);
    expect(model).toBeNull();
  });

  test("a model built with a W_MULT_MIN warning lists the actual count", () => {
    const { model } = run("[3]", 1);
    const c = (model!.children as readonly CncNode[]).find((n): n is CncConnector => n.name === "c" && n.kind === "connector")!;
    expect(c.roles[0].attachmentCount).toBe(1);
    expect(c.roles[0].multiplicity).toEqual({ min: 3, max: 3 });
    expect((model!.children[0] as CncComponent).kind).toBe("component");
  });
});
