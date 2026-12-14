// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";

/** `‸` marks where the diagnostic must start; it is removed before parsing. */
const MARK = "‸";

type Row = [code: string, severity: "error" | "warning", source: string];

function deepNesting(levels: number): string {
  const names = Array.from({ length: levels }, (_, i) => `n${i + 1}`);
  const open = names.map((n, i) => `${i === levels - 1 ? MARK : ""}${n} : component {`).join("\n");
  return `${open}\n${"}".repeat(levels)}`;
}

const TYPES = "component T { port p  port q }\nconnector K { role a initiator  role b responder }\n";

// One minimal source per DSL 8 code, positioned by the rules in the plan's Key decisions.
const ROWS: Row[] = [
  ["E_UNKNOWN_CHAR", "error", `component T\n${MARK}$`],
  ["E_UNTERMINATED_STRING", "error", `component T ${MARK}"abc`],
  ["E_UNTERMINATED_COMMENT", "error", `component T\n${MARK}/* never closed`],
  ["E_BAD_ESCAPE", "error", `component T "a${MARK}\\q"`],
  ["E_SYNTAX", "error", `A : component { prop ${MARK}}`],
  ["E_RESERVED_NAME", "error", `component ${MARK}port`],
  ["E_MAX_DEPTH", "error", deepNesting(65)],
  ["E_NESTED_TYPE", "error", `A : component {\n  ${MARK}component T\n}`],
  ["E_ROLE_DIR_MISSING", "error", `connector K { role ${MARK}r }`],
  ["E_DUP_NAME", "error", `component T\ncomponent ${MARK}T`],
  ["E_UNKNOWN_TYPE", "error", `A : ${MARK}Servce`],
  ["E_ELEMENT_KIND", "error", `component T { ${MARK}role r initiator }`],
  ["E_UNRESOLVED_REF", "error", `${TYPES}A : T\nC : K\nattach ${MARK}Nope.p -- C.a`],
  ["E_SCOPE", "error", `${TYPES}O : component { I : T }\nC : K\nattach ${MARK}I.p -- C.a`],
  ["E_ROLE_OVERRIDE", "error", `connector K { role a initiator }\n${MARK}C : K { role a responder }`],
  ["E_PROP_DECL_IN_INSTANCE", "error", `A : component { prop ${MARK}x: string }`],
  ["E_PROP_TYPE", "error", `component T { prop n: number = ${MARK}"x" }`],
  ["E_ENUM_INVALID", "error", `component T { prop e: ${MARK}enum() }`],
  ["E_ENUM_VALUE", "error", `component T { prop e: enum("a") = ${MARK}"b" }`],
  ["E_MULT_INVALID", "error", `connector K { role a initiator ${MARK}[3..1] }`],
  ["E_MULT_MAX", "error", `${TYPES}A : T\nB : T\nC : K\nattach A.p -- C.a\nattach ${MARK}B.p -- C.a`],
  ["E_INLINE_ARITY", "error", `component T { port p }\nconnector K { role a initiator }\nA : T\nB : T\nA.p -[c : ${MARK}K]-> B.p`],
  ["E_INLINE_ROLES", "error", `component T { port p }\nconnector K { role a initiator  role b initiator }\nA : T\nB : T\nA.p -[c : ${MARK}K]-> B.p`],
  ["W_MULT_MIN", "warning", `connector K { role a initiator [1] }\n${MARK}C : K`],
  ["W_CAPTION_PROP", "warning", `connector K { caption "{x}" }\n${MARK}C : K`],
  ["W_UNKNOWN_STYLE_PROP", "warning", `component T { styles { ${MARK}shape: round } }`],
  ["W_INVALID_STYLE_VALUE", "warning", `component T { styles { fill: ${MARK}"nope" } }`],
  ["W_DUP_ATTACH", "warning", `component T { port p }\nconnector K { role a initiator [*] }\nA : T\nC : K\nattach A.p -- C.a\nattach ${MARK}A.p -- C.a`],
  ["W_DUP_BIND", "warning", `component T { port p }\nO : component {\n  port q\n  I : T\n  bind q -> I.p\n  ${MARK}bind q -> I.p\n}`],
];

// Further placements of codes that fire in more than one place.
const VARIANTS: Row[] = [
  ["E_SYNTAX", "error", `component T {\n  port p\n${MARK}`],
  ["E_SYNTAX", "error", `A : component { port p }\n${MARK}}`],
  ["E_SYNTAX", "error", `component T { prop n = ${MARK}.5 }`],
  ["E_SYNTAX", "error", `component T { prop n = 1${MARK}e3 }`],
  ["E_SYNTAX", "error", `A : component { caption ${MARK}"""y""" }`],
  ["E_SYNTAX", "error", `A : component { port p ${MARK}"""x""" }`],
  ["E_UNKNOWN_CHAR", "error", `component T { prop n = ${MARK}+1 }`],
  ["E_RESERVED_NAME", "error", `component T { prop ${MARK}caption = 1 }`],
  ["E_RESERVED_NAME", "error", `${MARK}desc : component`],
  ["E_ROLE_DIR_MISSING", "error", `connector K { role a initiator }\nC : K { role ${MARK}x }`],
  ["E_DUP_NAME", "error", `A : component\n${MARK}A : component`],
  ["E_DUP_NAME", "error", `component T { port p  port ${MARK}p }`],
  ["E_DUP_NAME", "error", `component T { prop k = 1  prop ${MARK}k = 2 }`],
  ["E_DUP_NAME", "error", `A : component { port p  port ${MARK}p }`],
  ["E_DUP_NAME", "error", `${TYPES}A : T\nB : T\nA.p -[c : K]-> B.p\nC : K\n${MARK}c : K`],
  ["E_DUP_NAME", "error", `${TYPES}A : T\nB : T\nA.p -[c (x, ${MARK}x)]-> B.p`],
  ["E_UNKNOWN_TYPE", "error", `${TYPES}A : T\nB : T\nA.p -[c : ${MARK}Nope]-> B.p`],
  ["E_ELEMENT_KIND", "error", `connector K { ${MARK}port p }`],
  ["E_ELEMENT_KIND", "error", `A : component { ${MARK}styles { fill: red } }`],
  ["E_ELEMENT_KIND", "error", `${TYPES}C : K { ${MARK}bind a -> x.y }`],
  ["E_ELEMENT_KIND", "error", `${TYPES}A : T\nB : T\nA.p -[c : ${MARK}T]-> B.p`],
  ["E_ELEMENT_KIND", "error", `component T { port p { ${MARK}caption "x" } }`],
  ["E_UNRESOLVED_REF", "error", `${TYPES}A : T\nC : K\nattach A.${MARK}zzz -- C.a`],
  ["E_UNRESOLVED_REF", "error", `${TYPES}A : T\nC : K\nattach A.p -- ${MARK}A.a`],
  ["E_UNRESOLVED_REF", "error", `${TYPES}A : T\nC : K\nattach C.a -- C.b`.replace("C.a --", `${MARK}C.a --`)],
  ["E_UNRESOLVED_REF", "error", `${TYPES}O : component { port q  I : T  bind ${MARK}zzz -> I.p }`],
  ["E_SCOPE", "error", `${TYPES}O : component { I : T }\nJ : T\nJ.p -[c : K]-> ${MARK}I.p`],
  ["E_PROP_TYPE", "error", `component T { prop s: string = ${MARK}1 }`],
  ["E_PROP_TYPE", "error", `component T { prop n: number }\nA : T { prop n = ${MARK}"x" }`],
  ["E_ENUM_INVALID", "error", `component T { prop e: enum("a", ${MARK}1) }`],
  ["E_ENUM_INVALID", "error", `component T { prop e: enum(1, ${MARK}1.5) }`],
  ["E_ENUM_INVALID", "error", `component T { prop e: enum("a", ${MARK}"a") }`],
  ["E_ENUM_VALUE", "error", `component T { prop e: enum(1, 2) }\nA : T { prop e = ${MARK}3 }`],
  ["E_ENUM_VALUE", "error", `component T { prop e: enum("1") }\nA : T { prop e = ${MARK}1 }`],
  ["E_MULT_INVALID", "error", `connector K { role a initiator ${MARK}[0] }`],
  ["E_MULT_INVALID", "error", `connector K { role a initiator ${MARK}[0..0] }`],
  ["E_MULT_INVALID", "error", `C : connector { role a initiator ${MARK}[2..1] }`],
  ["E_ROLE_OVERRIDE", "error", `connector K { role a initiator [0..2] }\n${MARK}C : K { role a initiator [0..1] }`],
  ["W_MULT_MIN", "warning", `${TYPES}connector M { role a initiator [2..*]  role b responder }\nA : T\nB : T\n${MARK}c : M\nattach A.p -- c.a`],
  ["W_CAPTION_PROP", "warning", `C : connector { caption ${MARK}"x {y}" }`],
  ["W_CAPTION_PROP", "warning", `connector K { caption "{k}"  prop k: string }\n${MARK}C : K`],
  ["W_INVALID_STYLE_VALUE", "warning", `component T { styles { strokeWidth: ${MARK}"1" } }`],
  ["W_INVALID_STYLE_VALUE", "warning", `component T { styles { dash: ${MARK}wavy } }`],
  ["W_DUP_ATTACH", "warning", `${TYPES}A : T\nB : T\nC : K\nattach A.p, ${MARK}A.p -- C.a`],
  ["E_UNTERMINATED_STRING", "error", `component T { desc ${MARK}"""abc }\nA : T`],
];

function run(source: string) {
  const at = source.indexOf(MARK);
  expect(at).toBeGreaterThanOrEqual(0);
  const text = source.replace(MARK, "");
  const before = source.slice(0, at).split("\n");
  return { result: parseCnc(text), line: before.length, column: before[before.length - 1].length };
}

describe("DSL 8 codes", () => {
  test.each(ROWS)("%s (%s)", (code, severity, source) => {
    const { result, line, column } = run(source);
    expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([[code, severity]]);
    expect(result.diagnostics[0].from).toEqual({ line, column });
    expect(result.model === null).toBe(severity === "error");
  });

  test.each(VARIANTS)("%s (%s) at another place", (code, severity, source) => {
    const { result, line, column } = run(source);
    expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([[code, severity]]);
    expect(result.diagnostics[0].from).toEqual({ line, column });
  });

  test("the table covers every code once", () => {
    expect(new Set(ROWS.map((r) => r[0])).size).toBe(29);
  });
});

test("diagnostics carry an end after their start, and messages are English sentences", () => {
  const { diagnostics } = parseCnc("A : Servce");
  expect(diagnostics).toEqual([
    {
      severity: "error",
      code: "E_UNKNOWN_TYPE",
      message: "Unknown type 'Servce'.",
      from: { line: 1, column: 4 },
      to: { line: 1, column: 10 },
    },
  ]);
});

test("positions count lines for LF, CRLF and CR, and columns in UTF-16 units", () => {
  const pos = (src: string) => parseCnc(src).diagnostics[0].from;
  expect(pos("component T\r\ncomponent T")).toEqual({ line: 2, column: 10 });
  expect(pos("component T\rcomponent T")).toEqual({ line: 2, column: 10 });
  expect(pos("﻿component T\n\ncomponent T")).toEqual({ line: 3, column: 10 });
  expect(pos('component T "😀"\ncomponent T')).toEqual({ line: 2, column: 10 });
  expect(pos('A : component { desc "😀" prop x: string }')).toEqual({ line: 1, column: 31 });
});

test("diagnostics come out in source order across lexer, parser and model stages", () => {
  const { diagnostics } = parseCnc('A : Nope\nB : component { prop }\ncomponent T "x\nC : AlsoNope $');
  expect(diagnostics.map((d) => [d.code, d.from?.line])).toEqual([
    ["E_UNKNOWN_TYPE", 1],
    ["E_SYNTAX", 2],
    ["E_UNTERMINATED_STRING", 3],
    ["E_UNKNOWN_TYPE", 4],
    ["E_UNKNOWN_CHAR", 4],
  ]);
});

test("warnings alone still build the model", () => {
  const { model, diagnostics } = parseCnc("connector K { role a initiator [1] }\nC : K");
  expect(diagnostics.map((d) => d.code)).toEqual(["W_MULT_MIN"]);
  expect(model?.children).toHaveLength(1);
});
