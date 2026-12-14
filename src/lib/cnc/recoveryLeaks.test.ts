// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";

/**
 * DSL 8 / plan SPEC-4: a broken statement is skipped and reported once, and the statements around it keep being
 * analysed. Each broken statement sits between good ones, and later good statements refer to names declared
 * before and after it. Any extra diagnostic is a leak.
 */
const TYPES = "component T { port p  port q }\nconnector K { role a initiator [*]  role b responder [*] }\n";
const codes = (src: string) => placed(parseCnc(src)).map((d) => d.code);

/** Top level. `attach X.p -- C.b` comes first so a following string or block cannot be read as C's label or body. */
const top = (broken: string) => `${TYPES}X : T\nC : K\nattach X.p -- C.b\n${broken}\nY : T\nattach Y.p -- C.a\nattach X.q -- C.b\n`;
/** Inside a composite; the trailing statements need X, Y, C and the composite's own port. */
const inBlock = (broken: string) =>
  `${TYPES}O : component {\n  port o\n  X : T\n  C : K\n  attach X.p -- C.b\n  ${broken}\n  Y : T\n  attach Y.p -- C.a\n  attach X.q -- C.b\n  bind o -> Y.q\n}\nZ : T\n`;
/** In the body of a component type and of a connector type. */
const inComponentType = (broken: string) => `component U {\n  ${broken}\n  port z\n}\nA : U\nA2 : U { port z }\n`;
const inConnectorType = (broken: string) => `connector V {\n  ${broken}\n  role z initiator\n}\nB : V\nB2 : V { role z initiator }\n`;

const BROKEN_ANYWHERE: [string, string][] = [
  ["attach: doubled --", "attach X.p -- -- C.a"],
  ["attach: leading comma", "attach , X.p -- C.a"],
  ["attach: no --", "attach X.p C.a"],
  ["attach: no dot", "attach X -- C.a"],
  ["attach: second dot", "attach X.p.q -- C.a"],
  ["attach: number", "attach X.p -- 1"],
  ["attach: string", 'attach X.p -- "C.a"'],
  ["attach: long garbage", "attach X.p , , X.q -- -- -- C.a C.b"],
  ["attach: stray block", "attach X.p -- C.a { }"],
  ["inline: empty brackets", "X.p -[ ]-> Y.q"],
  ["inline: no closing arrow", "X.p -[c] Y.q"],
  ["inline: one role", "X.p -[c (a)]-> Y.q"],
  ["inline: three roles", "X.p -[c (a, b, d)]-> Y.q"],
  ["inline: type name missing after colon", "X.p -[c : ]-> Y.q"],
  ["inline: label before type", 'X.p -[c "x" : K]-> Y.q'],
  ["instance: block instead of type", "Bad : { port p }"],
  ["instance: number as type", "Bad : 1"],
  ["instance: double colon", "Bad : : T"],
  ["instance: second label", 'Bad : T "a" "b"'],
  ["instance: two blocks", "Bad : T { } { }"],
  ["a bare identifier", "oops"],
  ["two bare identifiers", "oops oops"],
  ["a bare number", "42"],
  ["a bare string", '"just a string"'],
  ["a bare symbol", "->"],
  ["a stray dot", "."],
  ["a stray block", "{ port p }"],
  ["a stray bracket", "[ 1 ]"],
];

const BROKEN_IN_BLOCK_ONLY: [string, string][] = [
  ["bind: no arrow", "bind o"],
  ["bind: target without dot", "bind o -> X"],
  ["bind: arrow only", "bind -> X.p"],
  ["bind: doubled arrow", "bind o -> -> X.p"],
  ["bind: stray block", "bind o -> X.p { }"],
  ["prop: no key", "prop = 1"],
  ["prop: no value", "prop k"],
  ["prop: two keys", "prop k j = 1"],
  ["prop: unknown value type", "prop k: bogus"],
  ["prop: open enum", 'prop k: enum("a"'],
  ["prop: enum without comma", 'prop k: enum("a" "b")'],
  ["prop: trailing comma in enum", "prop k: enum(1,)"],
  ["prop: bare identifier value", "prop k = Go"],
  ["prop: number key", "prop 1 = 1"],
  ["port: no name", "port = 1"],
  ["port: number name", "port 1"],
  ["port: second label", 'port x "a" "b"'],
  ["desc: no text", "desc"],
  ["desc: number", "desc 1"],
  ["caption: no text", "caption"],
  ["caption: triple string", 'caption """t"""'],
];

describe("one broken statement is one diagnostic, wherever it sits", () => {
  test.each(BROKEN_ANYWHERE)("top level: %s", (_name, broken) => {
    const src = top(broken);
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
    // `TYPES` (2 lines), X, C, the first attach, then the broken statement.
    expect(diagnostics[0].from.line).toBe(6);
  });

  test.each([...BROKEN_ANYWHERE, ...BROKEN_IN_BLOCK_ONLY])("in a composite: %s", (_name, broken) => {
    const src = inBlock(broken);
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
    // The offending token is on the statement's line (8), or on the next one when the statement just stops short.
    expect([8, 9]).toContain(diagnostics[0].from.line);
  });
});

describe("one broken statement in a type body", () => {
  test.each([
    ["prop: no key", "prop = 1"],
    ["prop: no value", "prop k"],
    ["prop: unknown value type", "prop k: bogus"],
    ["prop: enum without comma", 'prop k: enum("a" "b")'],
    ["prop: bare identifier value", "prop k = Go"],
    ["port: no name", "port = 1"],
    ["desc: number", "desc 1"],
    ["caption: triple string", 'caption """t"""'],
    ["styles: entry without colon", 'styles { fill "x" }'],
    ["styles: entry without value", "styles { fill: }"],
    ["styles: string as key", 'styles { "fill": red }'],
    ["styles: two values", 'styles { fill: "#fff" "#000" }'],
    ["styles: stray symbols", "styles { -> -> }"],
    ["a bare identifier", "oops"],
    ["a stray dot", "."],
  ])("component type: %s", (_name, broken) => {
    expect(codes(inComponentType(broken))).toEqual(["E_SYNTAX"]);
  });

  test.each([
    ["role: bad multiplicity", "role r initiator [1..]"],
    ["role: unclosed multiplicity", "role r initiator [1"],
    ["role: empty multiplicity", "role r initiator []"],
    ["role: fraction as multiplicity", "role r initiator [1.5]"],
    ["role: negative multiplicity", "role r initiator [-1]"],
    ["role: range with a star on the left", "role r initiator [*..3]"],
    ["role: three-part range", "role r initiator [1..2..3]"],
    ["role: no name", "role = 1"],
    ["styles: entry without colon", 'styles { fill "x" }'],
  ])("connector type: %s", (_name, broken) => {
    expect(codes(inConnectorType(broken))).toEqual(["E_SYNTAX"]);
  });
});

describe("several broken statements", () => {
  test("each gets its own diagnostic, in source order, and the good ones between them still count", () => {
    const src = `${TYPES}X : T
C : K
oops oops
attach X.p -- -- C.a
Y : T
bind
attach Y.p -- C.a
attach Nowhere.p -- C.b
`;
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => [d.code, d.from.line])).toEqual([
      ["E_SYNTAX", 5],
      ["E_SYNTAX", 6],
      ["E_SYNTAX", 8],
      ["E_UNRESOLVED_REF", 10],
    ]);
    expect(model).toBeNull();
  });

  test("a broken statement right before the closing brace leaves the brace for its block", () => {
    const diagnostics = placed(parseCnc(`${TYPES}O : component {\n  X : T\n  attach X.p --\n}\nY : T\nattach Y.p -- Q.a`));
    expect(diagnostics.map((d) => [d.code, d.from.line])).toEqual([
      ["E_SYNTAX", 6],
      ["E_UNRESOLVED_REF", 8],
    ]);
  });

  test("a broken statement that owns braces is skipped whole, braces balanced, and nothing inside it is declared", () => {
    const src = `${TYPES}Bad : { X : T { port deep { desc "x" } } }\nY : T\nattach Y.p -- Y.p`;
    // Only the one syntax error and the genuine reference problem; `X` inside the skipped block never existed.
    expect(codes(src)).toEqual(["E_SYNTAX", "E_UNRESOLVED_REF"]);
  });

  test("an error deep in nested blocks does not disturb the outer ones", () => {
    const src = `${TYPES}A : component {
  B : component {
    C : component {
      port 9
      port q
    }
    port r
  }
  port s
}
D : T
`;
    expect(placed(parseCnc(src)).map((d) => [d.code, d.from.line])).toEqual([["E_SYNTAX", 6]]);
  });
});

describe("statements that stop short and are followed by a declaration", () => {
  // The next line is `Y : T`. A statement that ends early must leave that declaration alone, or Y vanishes and
  // every reference to it becomes a second, false error.
  const tail = "\nY : T\nattach Y.p -- C.a\n";
  const top2 = (broken: string) => `${TYPES}X : T\nC : K\nattach X.p -- C.b\n${broken}${tail}`;

  test.each([
    ["attach ends after --", "attach X.p --"],
    ["attach ends after a comma", "attach X.p, "],
    ["attach ends after the keyword", "attach"],
    ["inline ends after the arrow", "X.p -[c]->"],
  ])("%s: the shape is a syntax error", (_name, broken) => {
    expect(codes(top2(broken))).toContain("E_SYNTAX");
  });

  test("attach ends after --: Y is still declared (one diagnostic)", () => {
    expect(codes(top2("attach X.p --"))).toEqual(["E_SYNTAX"]);
  });

  test("attach ends after a comma: Y is still declared (one diagnostic)", () => {
    expect(codes(top2("attach X.p, "))).toEqual(["E_SYNTAX"]);
  });

  test("inline ends after the arrow: Y is still declared (one diagnostic)", () => {
    expect(codes(top2("X.p -[c]->"))).toEqual(["E_SYNTAX"]);
  });

  test("bind ends after the arrow, inside a composite: Y is still declared (one diagnostic)", () => {
    const src = `${TYPES}O : component {\n  port o\n  X : T\n  C : K\n  bind o ->\n  Y : T\n  bind o -> Y.q\n}`;
    expect(codes(src)).toEqual(["E_SYNTAX"]);
  });
});

describe("a dangling dot before a declaration", () => {
  // `B` of `B : T` must not be taken as the name after the dot: a reference is never followed by `:`.
  test("attach A.p -- C. then `B : T`: one E_SYNTAX at B, B is declared and usable", () => {
    const src = `${TYPES}A : T\nC : K\nattach A.p -- C.\nB : T\nattach B.p -- C.a\n`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line])).toEqual([["E_SYNTAX", 6]]);
  });

  test("inline A.p -[c]-> B. then `D : T`: one E_SYNTAX at D, D is declared and usable", () => {
    const src = `${TYPES}A : T\nB : T\nC : K\nA.p -[c]-> B.\nD : T\nattach D.p -- C.a\n`;
    const diagnostics = placed(parseCnc(src));
    expect(diagnostics.map((d) => [d.code, d.from.line])).toEqual([["E_SYNTAX", 7]]);
  });

  test("the same inside a block, with a typed declaration and a body", () => {
    const src = `${TYPES}O : component {\n  A : T\n  C : K\n  attach A.p -- C.\n  B : T { port z }\n  attach B.z -- C.a\n}`;
    expect(codes(src)).toEqual(["E_SYNTAX"]);
  });
});

describe("a reserved word where a reference is expected", () => {
  // One statement, one E_SYNTAX: the reserved word is part of the failed statement unless it opens the next one.
  test.each([
    ["attach: reserved port name", "attach X.port -- C.a"],
    ["attach: reserved owner name", "attach port.p -- C.a"],
    ["attach: reserved role name", "attach X.p -- C.role"],
    ["inline: reserved right port", "X.p -[c]-> Y.styles"],
    ["inline: reserved left owner", "X.bind -[c]-> Y.q"],
    ["inline: reserved type", "X.p -[c : port]-> Y.q"],
  ])("top level, %s", (_name, broken) => {
    expect(codes(top(broken))).toHaveLength(1);
  });

  test.each([
    ["attach: reserved port name", "attach X.desc -- C.a"],
    ["bind: reserved target port", "bind o -> X.prop"],
    ["bind: reserved own port", "bind caption -> X.p"],
  ])("in a composite, %s", (_name, broken) => {
    expect(codes(inBlock(broken))).toHaveLength(1);
  });

  test("the statement is still reported, and the declarations after it still resolve", () => {
    const diagnostics = codes(top("attach X.port -- C.a"));
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(new Set(diagnostics)).toEqual(new Set(["E_SYNTAX"]));
  });
});

describe("a missing direction on a type's role does not spread to its users", () => {
  const K = "component T { port p }\nconnector K { role a initiator  role b }\nA : T\nB : T\n";

  test("the role itself is reported once", () => {
    expect(codes(K)).toEqual(["E_ROLE_DIR_MISSING"]);
  });

  test("an inline use of the type adds nothing", () => {
    expect(codes(`${K}A.p -[c : K]-> B.p`)).toEqual(["E_ROLE_DIR_MISSING"]);
  });

  test("an instance that redeclares the role with a direction adds nothing", () => {
    expect(codes(`${K}C : K { role b responder }`)).toEqual(["E_ROLE_DIR_MISSING"]);
  });

  test("an instance that only attaches to the other role adds nothing", () => {
    expect(codes(`${K}C : K\nattach A.p -- C.a`)).toEqual(["E_ROLE_DIR_MISSING"]);
  });
});

describe("lexer problems do not reach the parser", () => {
  test("a bad character, a bad escape and an unterminated comment each give just their own diagnostic", () => {
    expect(codes(`${TYPES}X : T $\nC : K "a\\qb"\nattach X.p -- C.a`)).toEqual(["E_UNKNOWN_CHAR", "E_BAD_ESCAPE"]);
    expect(codes(`${TYPES}X : T\n/* never closed`)).toEqual(["E_UNTERMINATED_COMMENT"]);
  });

  test("an open string ends at its line, so the block's later lines and closing brace are still read", () => {
    const src = `${TYPES}O : component {\n  desc "never closed\n  X : T\n  attach X.p -- X.q\n}\n`;
    expect(codes(src)).toEqual(["E_UNTERMINATED_STRING", "E_UNRESOLVED_REF"]);
  });

  test("an open string that is cut at a brace hands that brace to the block", () => {
    const src = `${TYPES}O : component { desc "never closed }\nX : T\nattach X.p -- X.q\n`;
    expect(codes(src)).toEqual(["E_UNTERMINATED_STRING", "E_UNRESOLVED_REF"]);
  });
});

describe("statements cut short", () => {
  test("a typed declaration with a body after a short statement is kept", () => {
    const src = `${TYPES}X : T\nC : K\nattach X.p --\nY : T { port z }\nattach Y.z -- C.a\nattach X.p -- C.b\n`;
    expect(codes(src)).toEqual(["E_SYNTAX"]);
  });

  test("a reserved word that opens the next statement is left to it", () => {
    expect(codes(inBlock("attach X.p --\n  port q"))).toEqual(["E_SYNTAX"]);
  });

  test("input that ends inside a block gives one diagnostic", () => {
    expect(codes("A : component { attach A.p --")).toEqual(["E_SYNTAX"]);
    expect(codes("component T { prop")).toEqual(["E_SYNTAX"]);
    expect(codes("component T { styles { fill:")).toEqual(["E_SYNTAX"]);
  });
});

describe("limits", () => {
  const nest = (inner: string) => `${Array.from({ length: 64 }, (_, i) => `n${i} : component {`).join("\n")}\n${inner}\n${"}".repeat(64)}`;

  test("a connector in the deepest component is not another level, a component is", () => {
    expect(codes(`${TYPES}${nest("c : connector")}`)).toEqual([]);
    expect(codes(`${TYPES}${nest("c : K")}`)).toEqual([]);
    expect(codes(`${TYPES}${nest("c : connector { prop k = 1 }")}`)).toEqual([]);
    expect(codes(`${TYPES}${nest("d : component")}`)).toEqual(["E_MAX_DEPTH"]);
    expect(codes(`${TYPES}${nest("d : T")}`)).toEqual(["E_MAX_DEPTH"]);
  });

  test("caption substitution is linear in the caption", () => {
    const keys = 40_000;
    const caption = Array.from({ length: keys }, (_, i) => `{k${i}}`).join("");
    const started = performance.now();
    const diagnostics = parseCnc(`A : component\nA2 : component { caption "${caption}" }`).diagnostics;
    expect(diagnostics.filter((d) => d.code === "W_CAPTION_PROP")).toHaveLength(keys);
    expect(performance.now() - started).toBeLessThan(1000);
    const open = performance.now();
    parseCnc(`A : component { caption "${"{x".repeat(200_000)}" }`);
    expect(performance.now() - open).toBeLessThan(1000);
  });
});
