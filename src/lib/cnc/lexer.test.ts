// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { cleanTriple, lex } from "./lexer";

const values = (src: string) => lex(src).tokens.filter((t) => t.kind !== "eof").map((t) => [t.kind, t.value]);
const codes = (src: string) => parseCnc(src).diagnostics.map((d) => d.code);

describe("strings", () => {
  test.each([
    ['\\"', '"'],
    ["\\\\", "\\"],
    ["\\'", "'"],
    ["\\/", "/"],
    ["\\n", "\n"],
    ["\\t", "\t"],
    ["\\r", "\r"],
    ["\\b", "\b"],
    ["\\f", "\f"],
  ])("escape %s", (escape, expected) => {
    const { tokens, diagnostics } = lex(`"a${escape}b"`);
    expect(diagnostics).toEqual([]);
    expect(tokens[0]).toMatchObject({ kind: "string", value: `a${expected}b` });
  });

  test("an unsupported escape is E_BAD_ESCAPE at the backslash and is kept as written", () => {
    const { tokens, diagnostics } = lex('"a\\qb \\u0041"');
    expect(diagnostics.map((d) => [d.code, d.start, d.end])).toEqual([
      ["E_BAD_ESCAPE", 2, 4],
      ["E_BAD_ESCAPE", 6, 8],
    ]);
    expect(tokens[0].value).toBe("a\\qb \\u0041");
  });

  test("a closed string may hold a brace", () => {
    expect(values('"a}b"')).toEqual([["string", "a}b"]]);
  });

  test("an unterminated string stops at the line end", () => {
    const { tokens, diagnostics } = lex('"abc\nx');
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ["string", "abc"],
      ["ident", "x"],
      ["eof", ""],
    ]);
  });

  test("an unterminated string stops just before the next brace, so the outer block survives", () => {
    expect(values('{ "abc }')).toEqual([
      ["sym", "{"],
      ["string", "abc "],
      ["sym", "}"],
    ]);
    // Exactly one error: the closing brace of the block is still there.
    expect(codes('component T { desc "oops }\nA : T')).toEqual(["E_UNTERMINATED_STRING"]);
    expect(codes('component T { desc "oops }')).toEqual(["E_UNTERMINATED_STRING"]);
  });

  test("a quote right before a brace-free line end still ends the string at the line end", () => {
    expect(codes('component T "abc')).toEqual(["E_UNTERMINATED_STRING"]);
  });
});

describe("triple-quoted strings", () => {
  test("cleanup, step by step", () => {
    // 1. line breaks become \n
    expect(cleanTriple("a\r\nb\rc")).toBe("a\nb\nc");
    // 2. one line break right after the opening quotes goes; a second stays
    expect(cleanTriple("\na")).toBe("a");
    expect(cleanTriple("\n\na")).toBe("\na");
    // 3. a last line of blanks goes
    expect(cleanTriple("\na\n  ")).toBe("a");
    expect(cleanTriple("\na\n\n  ")).toBe("a\n");
    expect(cleanTriple("   ")).toBe("");
    // 4. the common indent of non-blank lines goes; blank lines become empty
    expect(cleanTriple("\n    a\n      b\n  \n    c\n  ")).toBe("a\n  b\n\nc");
    expect(cleanTriple("\n\ta\n\t\tb")).toBe("a\n\tb");
    expect(cleanTriple("\n  a\n\tb")).toBe("  a\n\tb");
  });

  test("the lexer applies the cleanup, CRLF included", () => {
    expect(values('"""\r\n    first\r\n      second\r\n    """')).toEqual([["triple", "first\n  second"]]);
  });

  test("escapes are not processed", () => {
    expect(values('"""a\\nb"""')).toEqual([["triple", "a\\nb"]]);
  });

  test("only desc accepts one", () => {
    expect(codes('component T { desc """ok""" }')).toEqual([]);
    expect(codes('component T """x"""')).toEqual(["E_SYNTAX"]);
    expect(codes('component T { caption """x""" }')).toEqual(["E_SYNTAX"]);
  });

  test("an unterminated one stops before the next brace, or at the input's end", () => {
    expect(values('{ desc """abc }')).toEqual([
      ["sym", "{"],
      ["ident", "desc"],
      ["triple", "abc "],
      ["sym", "}"],
    ]);
    expect(codes('component T { desc """abc }')).toEqual(["E_UNTERMINATED_STRING"]);
    const { tokens, diagnostics } = lex('desc """abc\n def');
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
    expect(tokens[1]).toMatchObject({ kind: "triple", value: "abc\n def" });
  });
});

describe("whitespace and comments", () => {
  test("a BOM is whitespace, even between tokens", () => {
    expect(codes("﻿component T")).toEqual([]);
    expect(codes("component﻿T")).toEqual([]);
  });

  test("line and block comments are skipped", () => {
    expect(codes("// one\ncomponent /* two\nlines */ T // three")).toEqual([]);
  });

  test("an unterminated block comment is E_UNTERMINATED_COMMENT and swallows the rest", () => {
    expect(codes("component T\n/* open\ncomponent U")).toEqual(["E_UNTERMINATED_COMMENT"]);
  });

  test("block comments do not nest", () => {
    expect(codes("/* a /* b */ c */")).toContain("E_SYNTAX");
  });

  test("a comment's slashes inside a string are text", () => {
    expect(values('"a // b /* c"')).toEqual([["string", "a // b /* c"]]);
  });
});

describe("numbers and symbols", () => {
  test("NUMBER form", () => {
    expect(values("0 12 -3 4.25 -0.5")).toEqual([
      ["number", 0],
      ["number", 12],
      ["number", -3],
      ["number", 4.25],
      ["number", -0.5],
    ]);
  });

  test.each([
    ["1e3", "E_SYNTAX"],
    [".5", "E_SYNTAX"],
    ["1.", "E_SYNTAX"],
    ["+1", "E_UNKNOWN_CHAR"],
  ])("%s is not a number", (text, code) => {
    expect(codes(`component T { prop n = ${text} }`)).toEqual([code]);
  });

  test("multi-character symbols", () => {
    expect(values("-- -> -[ ]-> .. [1..*]").map(([, v]) => v)).toEqual(["--", "->", "-[", "]->", "..", "[", 1, "..", "*", "]"]);
  });

  test("a lone dash is an unknown character", () => {
    expect(codes("component T { prop n = - }")).toContain("E_UNKNOWN_CHAR");
  });

  test("identifiers are ASCII only", () => {
    expect(codes("component 한글")).toContain("E_UNKNOWN_CHAR");
    expect(codes('component T "한글 레이블"')).toEqual([]);
  });

  test("an astral unknown character is reported once, over both code units", () => {
    const { diagnostics } = lex("😀");
    expect(diagnostics).toMatchObject([{ code: "E_UNKNOWN_CHAR", start: 0, end: 2 }]);
  });
});
