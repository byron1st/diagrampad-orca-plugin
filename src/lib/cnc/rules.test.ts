// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncComponent, CncConnector, CncModel, CncNode } from "./model";

function ok(source: string): CncModel {
  const result = parseCnc(source);
    const { model } = result;
    const diagnostics = placed(result);
  expect(diagnostics).toEqual([]);
  if (!model) throw new Error("expected a model");
  return model;
}
const codes = (src: string) => placed(parseCnc(src)).map((d) => d.code);
const comp = (nodes: readonly CncNode[], name: string) => nodes.find((c) => c.name === name) as CncComponent;
const conn = (nodes: readonly CncNode[], name: string) => nodes.find((c) => c.name === name) as CncConnector;
/** Text of the first diagnostic's range. */
function flagged(src: string): string {
  const d = placed(parseCnc(src))[0];
  const lines = src.split("\n");
  return lines[d.from.line - 1].slice(d.from.column, d.to.line === d.from.line ? d.to.column : undefined);
}

describe("names", () => {
  test.each(["component", "connector", "port", "role", "attach", "bind", "styles", "desc", "prop", "caption"])("`%s` cannot name anything", (word) => {
    expect(codes(`component ${word}`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`connector ${word}`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`A : component { port ${word} }`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`connector K { role ${word} initiator }`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`A : component { prop ${word} = 1 }`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`${word} : component`)).toEqual(["E_RESERVED_NAME"]);
  });

  test("the reserved name is flagged exactly, and the declaration is kept so later references do not cascade", () => {
    expect(flagged("component port")).toBe("port");
    // The reserved-named instance is still declared, so nothing else is reported for it.
    // (The reference itself can only be written with a reserved word, which is a syntax error of its own; see recoveryLeaks.)
    expect(codes("component T { port p }\nconnector K { role a initiator }\ndesc : T\nC : K\nattach C.a -- C.a")).toEqual(["E_RESERVED_NAME", "E_UNRESOLVED_REF"]);
  });

  test("a reserved word as an inline connector's name or role name", () => {
    const base = "component T { port p }\nA : T\nB : T\n";
    expect(codes(`${base}A.p -[bind]-> B.p`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`${base}A.p -[c (role, b)]-> B.p`)).toEqual(["E_RESERVED_NAME"]);
    expect(codes(`${base}A.p -[c (a, attach)]-> B.p`)).toEqual(["E_RESERVED_NAME"]);
  });

  test("a reserved word is fine inside a string, as a prop key, as a label and as text", () => {
    const m = ok('component T "port"\nA : T "desc" { prop "role" = "bind"  desc "attach"  caption "styles" }');
    expect(comp(m.children, "A")).toMatchObject({ title: "desc", stereotype: "port", caption: "styles", props: [{ key: "role", value: "bind" }] });
  });

  test("the contextual keywords are ordinary names everywhere else", () => {
    const m = ok(`component string { prop number = 1  prop enum: string = "x"  port initiator  port responder }
connector responder { role initiator initiator  role string responder  role enum responder }
A : string { port number }
c : responder
attach A.initiator -- c.initiator
attach A.responder -- c.string`);
    expect(comp(m.children, "A").ports.map((p) => p.name)).toEqual(["initiator", "responder", "number"]);
    expect(conn(m.children, "c").roles.map((r) => [r.name, r.direction])).toEqual([
      ["initiator", "initiator"],
      ["string", "responder"],
      ["enum", "responder"],
    ]);
  });

  test("a role named like a direction, with or without the direction after it", () => {
    expect(codes("connector K { role initiator initiator }")).toEqual([]);
    expect(codes("connector K { role responder responder [1] }\nC : K")).toEqual(["W_MULT_MIN"]);
    expect(codes("connector K { role initiator }")).toEqual(["E_ROLE_DIR_MISSING"]);
  });

  test("identifiers are case sensitive", () => {
    const m = ok("component T\ncomponent t\nA : T\na : t\nPort : component");
    expect(m.children.map((c) => c.name)).toEqual(["A", "a", "Port"]);
    expect(m.children.map((c) => (c.kind === "component" ? c.typeName : null))).toEqual(["T", "t", null]);
  });

  test("names may start with an underscore and hold digits", () => {
    ok("_a1 : component { port _p9  port __ }");
    expect(codes("1a : component")).toContain("E_SYNTAX");
  });
});

describe("duplicate names", () => {
  /** `‸` marks where the diagnostic must start; it is removed before parsing. */
  const MARK = "‸";
  test.each([
    ["two component types", `component T\ncomponent ${MARK}T`],
    ["a component type and a connector type", `component T\nconnector ${MARK}T`],
    ["two instances", `A : component\n${MARK}A : component`],
    ["an instance and a connector instance", `connector K\nA : component\n${MARK}A : K`],
    ["two ports", `A : component { port p  port ${MARK}p }`],
    ["two ports in a type", `component T { port p  port ${MARK}p }`],
    ["two overrides of a type port", `component T { port p }\nA : T { port p  port ${MARK}p }`],
    ["two roles", `C : connector { role r initiator  role ${MARK}r responder }`],
    ["two roles in a type", `connector K { role r initiator  role ${MARK}r responder }`],
    ["two overrides of a type role", `connector K { role r initiator }\nC : K { role r  role ${MARK}r }`],
    ["two props in a type", `component T { prop k = 1  prop ${MARK}k = 2 }`],
    ["two props in a type port", `component T { port p { prop k = 1  prop ${MARK}k = 2 } }`],
  ])("%s", (_name, marked) => {
    const at = marked.indexOf(MARK);
    const before = marked.slice(0, at).split("\n");
    const diagnostics = placed(parseCnc(marked.replace(MARK, "")));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([["E_DUP_NAME", before.length, before[before.length - 1].length]]);
  });

  test("the type namespace is shared by components and connectors, and apart from the instance namespace", () => {
    expect(codes("component X\nX : component\nconnector Y\nY : connector")).toEqual([]);
  });

  test("a duplicate type does not hide the first, so uses of it stay valid", () => {
    expect(codes("component T { port p }\ncomponent T\nA : T { port p }")).toEqual(["E_DUP_NAME"]);
  });

  test("a duplicate instance does not attach to the first one's ports twice", () => {
    expect(codes("component T { port p }\nconnector K { role a initiator [*] }\nA : T\nA : T\nC : K\nattach A.p -- C.a")).toEqual(["E_DUP_NAME"]);
  });

  test("the same prop key on an instance is not a duplicate: the last value wins", () => {
    expect(comp(ok("A : component { prop k = 1  prop k = 2  prop k = 3 }").children, "A").props).toEqual([{ key: "k", value: 3 }]);
  });

  test("a port and a role may share a name, as they belong to different owners", () => {
    ok("component T { port x }\nconnector K { role x initiator }");
  });

  test("an inline connector's two role names must differ, with or without a type", () => {
    const base = "component T { port p }\nconnector K { role a initiator  role b responder }\nA : T\nB : T\n";
    expect(codes(`${base}A.p -[c (x, x)]-> B.p`)).toEqual(["E_DUP_NAME"]);
    expect(codes(`${base}A.p -[c : K (a, a)]-> B.p`)).toEqual(["E_DUP_NAME"]);
  });
});

describe("where an item may appear (E_ELEMENT_KIND)", () => {
  // [description, source, the item flagged]
  test.each<[string, string, string]>([
    ["role in a component type", "component T { role r initiator }", "role"],
    ["port in a connector type", "connector K { port p }", "port"],
    ["bind in a component type", "component T { bind a -> B.c }", "bind"],
    ["bind in a connector type", "connector K { bind a -> B.c }", "bind"],
    ["attach in a component type", "component T { attach A.p -- C.a }", "attach"],
    ["attach in a connector type", "connector K { attach A.p -- C.a }", "attach"],
    ["an instance in a component type", "component T { A : component }", "A"],
    ["an instance in a connector type", "connector K { A : component }", "A"],
    ["an inline connector in a component type", "component T { A.p -[c]-> B.q }", "A"],
    ["styles in an instance", "A : component { styles { fill: red } }", "styles"],
    ["styles in a connector instance", "C : connector { styles { fill: red } }", "styles"],
    ["role in a component instance", "A : component { role r initiator }", "role"],
    ["port in a connector instance", "C : connector { port p }", "port"],
    ["bind in a connector instance", "C : connector { bind a -> B.c }", "bind"],
    ["attach in a connector instance", "C : connector { attach A.p -- C.a }", "attach"],
    ["a child instance in a connector instance", "C : connector { A : component }", "A"],
    ["an inline connector in a connector instance", "C : connector { A.p -[c]-> B.q }", "A"],
    ["port in a port body", "A : component { port p { port q } }", "port"],
    ["role in a role body", "C : connector { role r initiator { role s initiator } }", "role"],
    ["caption in a port body", "A : component { port p { caption \"x\" } }", "caption"],
    ["styles in a port body", "component T { port p { styles { fill: red } } }", "styles"],
    ["bind in a port body", "A : component { port p { bind p -> B.c } }", "bind"],
    ["port in an inline connector's block", "component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { port z }", "port"],
    ["role in an inline connector's block", "component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { role z initiator }", "role"],
    ["styles in an inline connector's block", "component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { styles { fill: red } }", "styles"],
    ["an instance in an inline connector's block", "component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { X : T }", "X"],
  ])("%s", (_name, src, token) => {
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_ELEMENT_KIND"]);
    expect(flagged(src).startsWith(token)).toBe(true);
  });

  test.each([
    ["desc", 'desc "x"'],
    ["port", "port p"],
    ["role", "role r initiator"],
    ["styles", "styles { fill: red }"],
    ["prop", "prop k = 1"],
    ["caption", 'caption "x"'],
    ["bind", "bind a -> B.c"],
  ])("`%s` at the top level is a syntax error, not an item in the wrong place", (_name, stmt) => {
    expect(codes(stmt)).toEqual(["E_SYNTAX"]);
  });

  test("attach and inline connectors are allowed at the top level", () => {
    ok("component T { port p }\nconnector K { role a initiator  role b responder }\nA : T\nB : T\nC : K\nattach A.p -- C.a\nB.p -[d]-> A.p");
  });

  test("an inline connector with a component type is flagged on the type token", () => {
    const src = "component T { port p }\nA : T\nB : T\nA.p -[c : T]-> B.p";
    expect(flagged(src)).toBe("T");
    expect(parseCnc(src).diagnostics[0].from).toEqual({ line: 4, column: 10 });
  });

  test("an item in the wrong place does not drop the rest of its owner's body", () => {
    // `role r` is out of place, but `port p` after it is still a port and the instance keeps its name.
    const diagnostics = placed(parseCnc("component T { port p }\nA : component { role r initiator  port p }\nattach A.p -- Nowhere.q"));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_ELEMENT_KIND", "E_UNRESOLVED_REF"]);
  });

  test("nested type declarations are E_NESTED_TYPE wherever they are, and are skipped with their block", () => {
    for (const src of [
      "A : component {\n  component X { port p }\n  port q\n}",
      "A : component { connector K { role a initiator } }",
      "component T { component X }",
      "component T { connector K \"label\" }",
      "A : component { port p { component X } }",
      "A : component { B : component { component X } }",
      "A : component { component }",
    ]) {
      expect(codes(src)).toEqual(["E_NESTED_TYPE"]);
    }
  });

  test("a nested type declaration is flagged on its keyword", () => {
    const diagnostics = placed(parseCnc("A : component {\n  connector K\n}"));
    expect(diagnostics[0]).toMatchObject({ code: "E_NESTED_TYPE", from: { line: 2, column: 2 }, to: { line: 2, column: 11 } });
  });
});

describe("prop declarations and values", () => {
  test("a type's `prop k = value` declares the value type by inference", () => {
    expect(codes('component T { prop n = 1  prop s = "x" }\nA : T { prop n = 2  prop s = "y" }')).toEqual([]);
    expect(codes('component T { prop n = 1 }\nA : T { prop n = "x" }')).toEqual(["E_PROP_TYPE"]);
    expect(codes('component T { prop s = "x" }\nA : T { prop s = 1 }')).toEqual(["E_PROP_TYPE"]);
  });

  test("the value is flagged on its own token", () => {
    expect(flagged('component T { prop n: number = "x" }')).toBe('"x"');
    expect(flagged('component T { prop n: number }\nA : T { prop n = "x" }')).toBe('"x"');
  });

  test("an instance cannot declare a value type, in any body that accepts props", () => {
    for (const src of [
      "A : component { prop k: string }",
      "A : component { prop k: number = 1 }",
      'A : component { prop k: enum("a") }',
      "A : component { port p { prop k: string } }",
      "C : connector { role r initiator { prop k: string } }",
      "C : connector { prop k: string }",
      "component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { prop k: string }",
    ]) {
      expect(codes(src)).toEqual(["E_PROP_DECL_IN_INSTANCE"]);
    }
  });

  test("a declaration in an instance is one error, and the model is not built", () => {
    const { model } = parseCnc("component T { prop k = 1 }\nA : T { prop k: number = 5 }");
    expect(model).toBeNull();
    expect(parseCnc("A : component { prop k: string = \"x\" }").diagnostics).toHaveLength(1);
  });

  test("a prop on a port or role of a type is a declaration and merges with the instance's value", () => {
    const m = ok(`component T { port p { prop v: number = 1  prop w: string } }
connector K { role r initiator { prop z: enum("a", "b") = "a" } }
A : T { port p { prop v = 2  prop w = "w"  prop extra = 3 } }
C : K { role r { prop z = "b" } }`);
    expect(comp(m.children, "A").ports[0].props).toEqual([
      { key: "v", value: 2 },
      { key: "w", value: "w" },
      { key: "extra", value: 3 },
    ]);
    expect(conn(m.children, "C").roles[0].props).toEqual([{ key: "z", value: "b" }]);
  });

  test("an override's value is checked against the type's declaration", () => {
    expect(codes("component T { port p { prop v: number = 1 } }\nA : T { port p { prop v = \"x\" } }")).toEqual(["E_PROP_TYPE"]);
    expect(codes('connector K { role r initiator { prop z: enum("a") } }\nC : K { role r { prop z = "q" } }')).toEqual(["E_ENUM_VALUE"]);
  });

  test("a type that never gets an instance still checks its own defaults", () => {
    expect(codes('component T { prop n: number = "x" }')).toEqual(["E_PROP_TYPE"]);
    expect(codes('component T { port p { prop n: number = "x" } }')).toEqual(["E_PROP_TYPE"]);
  });

  test("a rejected default is reported once, and an instance may still set the prop", () => {
    const diagnostics = placed(parseCnc('component T { prop n: number = "x" }\nA : T { prop n = 2 }'));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_PROP_TYPE"]);
  });

  test("an ad-hoc prop is a string or a number, with the literal's own kind", () => {
    const a = comp(ok('A : component { prop s = "1"  prop n = 1  prop f = 1.50  prop neg = -2 }').children, "A");
    expect(a.props).toEqual([
      { key: "s", value: "1" },
      { key: "n", value: 1 },
      { key: "f", value: 1.5 },
      { key: "neg", value: -2 },
    ]);
  });

  test("a bare identifier is never a value", () => {
    for (const v of ["Go", "true", "null", "string"]) expect(codes(`A : component { prop k = ${v} }`)).toEqual(["E_SYNTAX"]);
  });

  test("a prop in a type needs a type or a default", () => {
    expect(codes("component T { prop k }")).toEqual(["E_SYNTAX"]);
    expect(codes("component T { prop k: string }")).toEqual([]);
  });

  test("props keep schema order, then the order ad-hoc ones were first set", () => {
    const a = comp(
      ok('component T { prop z = 1  prop a = 2 }\nA : T { prop q = 1  prop a = 9  prop b = 1  prop q = 2  prop z = 7 }').children,
      "A",
    );
    expect(a.props.map((p) => [p.key, p.value])).toEqual([
      ["z", 7],
      ["a", 9],
      ["q", 2],
      ["b", 1],
    ]);
  });
});

describe("enums", () => {
  test.each([
    ["empty", "enum()", "enum()"],
    ["mixed, string first", 'enum("a", 1)', "1"],
    ["mixed, number first", 'enum(1, "a")', '"a"'],
    ["fractional", "enum(1.5)", "1.5"],
    ["fractional after an integer", "enum(1, 2.5)", "2.5"],
    ["duplicate string", 'enum("a", "b", "a")', '"a"'],
    ["duplicate integer", "enum(1, 2, 1)", "1"],
    ["the same number written twice", "enum(1, 1.0)", "1.0"],
  ])("%s is E_ENUM_INVALID at the offending member", (_name, enumText, token) => {
    const src = `component T { prop e: ${enumText} }`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_ENUM_INVALID"]);
    // The range is the member (the whole `enum()` when there is none), at its last occurrence for a duplicate.
    expect(src.slice(diagnostics[0].from.column, diagnostics[0].to.column)).toBe(token);
    expect(diagnostics[0].from.column).toBe(src.lastIndexOf(token));
  });

  test("an invalid enum is reported once and does not cascade into its defaults or users", () => {
    expect(codes('component T { prop e: enum("a", 1) = "zzz" }\nA : T { prop e = "q" }\nB : T { prop e = 5 }')).toEqual(["E_ENUM_INVALID"]);
    expect(codes('component T { prop e: enum() = 1 }\nA : T { prop e = "q" }')).toEqual(["E_ENUM_INVALID"]);
  });

  test("negative and zero integers are members, strings of digits are strings", () => {
    ok("component T { prop e: enum(-1, 0, 1) = -1 }\nA : T { prop e = 0 }");
    expect(codes('component T { prop e: enum("1", "2") = "1" }\nA : T { prop e = 1 }')).toEqual(["E_ENUM_VALUE"]);
  });

  test("a value must be a member, a default must be a member, and a number is not its string", () => {
    expect(codes('component T { prop e: enum("a", "b") = "c" }')).toEqual(["E_ENUM_VALUE"]);
    expect(codes('component T { prop e: enum(1, 2) }\nA : T { prop e = 3 }')).toEqual(["E_ENUM_VALUE"]);
    expect(codes('component T { prop e: enum(1, 2) }\nA : T { prop e = "1" }')).toEqual(["E_ENUM_VALUE"]);
    expect(codes('component T { prop e: enum(1, 2) }\nA : T { prop e = 1.5 }')).toEqual(["E_ENUM_VALUE"]);
  });

  test("a one-member enum is fine, and its value is the member", () => {
    const m = ok('component T { prop e: enum("only") = "only" }\nA : T');
    expect(comp(m.children, "A").props).toEqual([{ key: "e", value: "only" }]);
  });

  test("a wrong enum value is not applied, and a later right one is", () => {
    const diagnostics = placed(parseCnc('component T { prop e: enum("a", "b") = "a" }\nA : T { prop e = "zz"  prop e = "b" }'));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_ENUM_VALUE"]);
  });
});

describe("styles", () => {
  const styleOf = (styles: string) => {
    const result = parseCnc(`component T { styles { ${styles} } }\nA : T`);
    const { model } = result;
    const diagnostics = placed(result);
    return { style: model ? comp(model.children, "A").style : null, codes: diagnostics.map((d) => d.code) };
  };

  test("the four properties and the values each takes", () => {
    expect(styleOf('fill: "#fff"  stroke: red  strokeWidth: 0  dash: solid')).toEqual({
      style: { fill: "#fff", stroke: "red", strokeWidth: 0, dash: "solid" },
      codes: [],
    });
    expect(styleOf('dash: "dotted"  strokeWidth: 2.5').style).toEqual({ dash: "dotted", strokeWidth: 2.5 });
  });

  test("a negative width is a number: passed through as written, no warning (the renderer clamps it)", () => {
    expect(styleOf("strokeWidth: -0.5")).toEqual({ style: { strokeWidth: -0.5 }, codes: [] });
  });

  test.each([
    ["a number as a color", "fill: 3"],
    ["a quoted number as a width", 'strokeWidth: "2"'],
    ["a bare word as a width", "strokeWidth: wide"],
    ["an unknown dash", "dash: wavy"],
    ["a dash with the wrong case", "dash: Dashed"],
    ["a number as a dash", "dash: 1"],
    ["a malformed hex color", 'stroke: "#12"'],
    ["a color word that is not one", "fill: nope"],
    ["rgb without commas", 'fill: "rgb(1 2 3)"'],
    ["rgb with five parts", 'fill: "rgb(1, 2, 3, 4, 5)"'],
    ["hsl without percents", 'fill: "hsl(1, 2, 3)"'],
    ["an empty color", 'fill: ""'],
  ])("%s is W_INVALID_STYLE_VALUE and leaves the style as it was", (_name, entry) => {
    expect(styleOf(entry)).toEqual({ style: {}, codes: ["W_INVALID_STYLE_VALUE"] });
  });

  test.each(["Fill", "STROKE", "strokewidth", "stroke_width", "shape", "color", "dashed"])("`%s` is an unknown style property", (key) => {
    expect(styleOf(`${key}: red`)).toEqual({ style: {}, codes: ["W_UNKNOWN_STYLE_PROP"] });
  });

  test("the warning for an unknown property is on the key, for a bad value on the value", () => {
    const src = 'component T { styles { shape: round  fill: "nope" } }';
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, src.slice(d.from.column, d.to.column)])).toEqual([
      ["W_UNKNOWN_STYLE_PROP", "shape"],
      ["W_INVALID_STYLE_VALUE", '"nope"'],
    ]);
  });

  test("a style in a component type and in a connector type reaches its instances", () => {
    const m = ok(`component T { styles { fill: "#abc" } }
connector K { styles { stroke: "#123"  dash: dashed  strokeWidth: 3 } role a initiator  role b responder }
A : T
B : T
C : K`);
    expect(comp(m.children, "A").style).toEqual({ fill: "#abc" });
    expect(conn(m.children, "C").style).toEqual({ stroke: "#123", dash: "dashed", strokeWidth: 3 });
  });

  test("an inline connector of a typed kind takes the type's styles; an untyped one has none", () => {
    const m = ok(`component T { port p }
connector K { styles { dash: dotted } role a initiator  role b responder }
A : T
B : T
A.p -[typed : K]-> B.p
A.p -[plain]-> B.p`);
    expect(conn(m.children, "typed").style).toEqual({ dash: "dotted" });
    expect(conn(m.children, "plain").style).toEqual({});
  });

  test("the model's style objects do not alias between instances", () => {
    const m = ok("component T { styles { fill: red } }\nA : T\nB : T");
    expect(comp(m.children, "A").style).not.toBe(comp(m.children, "B").style);
  });

  test("a color is trimmed, and any letter case is accepted for a function or a name", () => {
    expect(styleOf('fill: "  #ABCDEF  "  stroke: "RGBA(1,2,3,.5)"').style).toEqual({ fill: "#ABCDEF", stroke: "RGBA(1,2,3,.5)" });
    expect(styleOf("fill: RED").style).toEqual({ fill: "RED" });
  });

  test("an empty styles block is fine, and several blocks may each be empty", () => {
    expect(styleOf("")).toEqual({ style: {}, codes: [] });
  });
});

describe("caption substitution corner cases", () => {
  const caption = (type: string, inst = "A : T") => {
    const result = parseCnc(`${type}\n${inst}`);
    const { model } = result;
    const diagnostics = placed(result);
    return { caption: model ? comp(model.children, "A").caption : "(no model)", codes: diagnostics.map((d) => d.code) };
  };

  test("an empty `{}`, an unclosed `{`, a stray `}` and a nested `{` are text", () => {
    expect(caption('component T { caption "a{}b" }').caption).toBe("a{}b");
    expect(caption('component T { caption "a{b" }').caption).toBe("a{b");
    expect(caption('component T { caption "a}b" }').caption).toBe("a}b");
    expect(caption('component T { caption "{k{j}" prop j = 1 }')).toEqual({ caption: "{k1", codes: [] });
  });

  test("escaped braces next to a substitution", () => {
    expect(caption('component T { caption "{{{k}}}" prop k = 1 }').caption).toBe("{1}");
    expect(caption('component T { caption "{{k}}" prop k = 1 }').caption).toBe("{k}");
    expect(caption('component T { caption "}}{{" }').caption).toBe("}{");
    expect(caption('component T { caption "{{{{" }').caption).toBe("{{");
  });

  test("a key may be a string key with spaces", () => {
    const result = parseCnc('A : component { prop "two words" = 1  caption "{two words}" }');
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics).toEqual([]);
    expect(comp(model!.children, "A").caption).toBe("1");
  });

  test("the warning is once per missing key per element, at the instance's own caption or at its name when inherited", () => {
    const src = 'component T { caption "{x} {y} {x}" }\nA : T\nB : T { caption "{z}" }\n  C : T';
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([
      ["W_CAPTION_PROP", 2, 0],
      ["W_CAPTION_PROP", 2, 0],
      ["W_CAPTION_PROP", 3, 16],
      ["W_CAPTION_PROP", 4, 2],
      ["W_CAPTION_PROP", 4, 2],
    ]);
  });

  test("a type with a caption that no instance uses is not warned about", () => {
    expect(codes('component T { caption "{x}" }')).toEqual([]);
  });

  test("an instance's own caption replaces the inherited one, and a value set by the instance fills the type's caption", () => {
    expect(caption('component T { caption "{k}" }', 'A : T { prop k = "v" }').caption).toBe("v");
    expect(caption('component T { caption "{k}" prop k = "t" }', 'A : T { caption "mine {k}" }').caption).toBe("mine t");
  });

  test("a caption never reads a prop of another element", () => {
    const result = parseCnc('component T { prop k = "of T" }\nA : component { prop k = "of A"  B : T { caption "{k}" } }');
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics).toEqual([]);
    expect(comp(comp(model!.children, "A").children, "B").caption).toBe("of T");
  });

  test("an inline connector's caption sees its own block's props", () => {
    const m = ok('component T { port p }\nA : T\nB : T\nA.p -[c]-> B.p { prop k = "v"  caption "k={k}" }');
    expect(conn(m.children, "c").caption).toBe("k=v");
  });

  test("a number prop reads back as JavaScript prints it", () => {
    expect(caption('component T { caption "{n}" prop n = 1.50 }').caption).toBe("1.5");
    expect(caption('component T { caption "{n}" prop n = -3 }').caption).toBe("-3");
    expect(caption('component T { caption "{n}" prop n = 0.0 }').caption).toBe("0");
  });

  test("a substituted value that itself holds braces is not substituted again", () => {
    expect(caption('component T { caption "{k}" prop k = "{j}" prop j = 1 }').caption).toBe("{j}");
  });

  test("a caption in an instance body replaces an earlier one; the last wins", () => {
    expect(caption("component T", 'A : T { caption "one"  caption "two" }').caption).toBe("two");
  });

  test("an element without any caption has null", () => {
    expect(caption("component T").caption).toBeNull();
  });
});

describe("desc", () => {
  test("a port's and a role's own desc statements join with a newline, and an override replaces them", () => {
    const m = ok(`component T { port p { desc "a"  desc "b" } }
connector K { role r initiator { desc "x"  desc """y
z""" } }
A : T
B : T { port p { desc "new" } }
C : K
D : K { role r { desc "new" } }
E : K { role r }`);
    expect(comp(m.children, "A").ports[0].desc).toBe("a\nb");
    expect(comp(m.children, "B").ports[0].desc).toBe("new");
    expect(conn(m.children, "C").roles[0].desc).toBe("x\ny\nz");
    expect(conn(m.children, "D").roles[0].desc).toBe("new");
    expect(conn(m.children, "E").roles[0].desc).toBe("x\ny\nz");
  });

  test("a type's desc is inherited by an inline connector of that type", () => {
    const m = ok('component T { port p }\nconnector K { desc "kdesc" role a initiator  role b responder }\nA : T\nB : T\nA.p -[c : K]-> B.p\nA.p -[d : K]-> B.p { desc "own" }');
    expect(conn(m.children, "c").desc).toBe("kdesc");
    expect(conn(m.children, "d").desc).toBe("own");
  });

  test("a port without a desc has null", () => {
    expect(comp(ok("A : component { port p }").children, "A").ports[0].desc).toBeNull();
  });

  test("an empty desc string is a desc", () => {
    expect(comp(ok('A : component { desc "" }').children, "A").desc).toBe("");
  });
});
