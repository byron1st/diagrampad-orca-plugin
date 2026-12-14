// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import { lex } from "./lexer";

const BOM = "\uFEFF";
const kinds = (src: string) => lex(src).tokens.map((t) => [t.kind, t.value]);
const diags = (src: string) => placed(parseCnc(src)).map((d) => [d.code, d.from.line, d.from.column, d.to.line, d.to.column]);

describe("line and column of diagnostics", () => {
  // The same two-line program with every line-break form; the error is always on line 2.
  test.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
    ["lone CR", "\r"],
  ])("%s ends a line", (_name, eol) => {
    expect(diags(`component T${eol}  A : Nope${eol}`)).toEqual([["E_UNKNOWN_TYPE", 2, 6, 2, 10]]);
  });

  test("CRLF counts as one break, LF+CR and CR+CR as two", () => {
    expect(diags("component T\r\n\r\n  A : Nope")[0].slice(1, 3)).toEqual([3, 6]);
    expect(diags("component T\n\r  A : Nope")[0].slice(1, 3)).toEqual([3, 6]);
    expect(diags("component T\r\r  A : Nope")[0].slice(1, 3)).toEqual([3, 6]);
  });

  test("mixed line breaks in one file keep counting", () => {
    expect(diags("component T\nX : component\r\nY : component\rA : Nope")).toEqual([["E_UNKNOWN_TYPE", 4, 4, 4, 8]]);
  });

  test("a line break that ends the input puts the end-of-input error on the following empty line", () => {
    expect(diags("component T {\n")).toEqual([["E_SYNTAX", 2, 0, 2, 0]]);
    expect(diags("component T {\r\n")).toEqual([["E_SYNTAX", 2, 0, 2, 0]]);
    expect(diags("component T {\r")).toEqual([["E_SYNTAX", 2, 0, 2, 0]]);
    expect(diags("component T {")).toEqual([["E_SYNTAX", 1, 13, 1, 13]]);
  });

  test("a BOM takes one UTF-16 column on the first line", () => {
    expect(diags(`${BOM}A : Nope`)).toEqual([["E_UNKNOWN_TYPE", 1, 5, 1, 9]]);
    expect(diags(`${BOM}\nA : Nope`)).toEqual([["E_UNKNOWN_TYPE", 2, 4, 2, 8]]);
  });

  test("token offsets include a leading BOM", () => {
    const [ident, eof] = lex(`${BOM}ab`).tokens;
    expect([ident.start, ident.end, eof.start]).toEqual([1, 3, 3]);
  });

  test("a BOM in the middle of a line shifts the columns after it", () => {
    expect(diags(`component${BOM}T\nA :${BOM}${BOM}Nope`)).toEqual([["E_UNKNOWN_TYPE", 2, 5, 2, 9]]);
  });

  test("a range may start and end on different lines", () => {
    expect(diags("component T\r\n/* open\r\n  more")).toEqual([["E_UNTERMINATED_COMMENT", 2, 0, 2, 2]]);
    expect(diags("A : component {\r\n  port p {\r\n")).toEqual([
      ["E_SYNTAX", 3, 0, 3, 0],
    ]);
  });

  test("columns count UTF-16 code units after an astral character on the same line", () => {
    expect(diags('A : component { desc "😀😀" }\nB : Nope')).toEqual([["E_UNKNOWN_TYPE", 2, 4, 2, 8]]);
    expect(diags('A : component { desc "😀😀" prop }')[0].slice(1)).toEqual([1, 33, 1, 34]);
  });
});

describe("unknown characters", () => {
  test.each([
    ["no-break space", "\u00A0"],
    ["ideographic space", "\u3000"],
    ["vertical tab", "\v"],
    ["form feed", "\f"],
    ["line separator", "\u2028"],
    ["NUL", "\0"],
    ["a quote of the wrong kind", "'"],
    ["backtick", "`"],
    ["semicolon", ";"],
    ["hash", "#"],
    ["at sign", "@"],
  ])("%s is not whitespace", (_name, ch) => {
    expect(diags(`component${ch}T`)).toEqual([["E_UNKNOWN_CHAR", 1, 9, 1, 10]]);
  });

  test("the lexer reports a bad character and carries on, so the parser sees a clean statement", () => {
    // `$` is skipped: the rest is `attach X . p -- C . a`, which is well formed.
    const src = "component T { port p }\nconnector K { role a initiator }\nX : T\nC : K\nattach X.$p -- C.a";
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["E_UNKNOWN_CHAR"]);
    expect(placed(parseCnc("component T\n$$$\ncomponent U")).map((d) => d.code)).toEqual(["E_UNKNOWN_CHAR", "E_UNKNOWN_CHAR", "E_UNKNOWN_CHAR"]);
  });

  test("a lone surrogate is one unknown character of one code unit", () => {
    expect(lex("\uD83D").diagnostics).toMatchObject([{ code: "E_UNKNOWN_CHAR", start: 0, end: 1 }]);
    expect(lex("\uDE00x").diagnostics).toMatchObject([{ code: "E_UNKNOWN_CHAR", start: 0, end: 1 }]);
    expect(kinds("\uD83Dx")).toEqual([
      ["ident", "x"],
      ["eof", ""],
    ]);
  });

  test("an unknown character inside a string is text", () => {
    expect(lex('"a$b\u00A0#"').diagnostics).toEqual([]);
  });
});

describe("comments", () => {
  test("`/*/` does not close itself, `/**/` does", () => {
    expect(diags("/*/ component T */")).toEqual([]);
    expect(diags("/**/ component T")).toEqual([]);
    expect(diags("/*/ component T")).toEqual([["E_UNTERMINATED_COMMENT", 1, 0, 1, 2]]);
  });

  test("a stray `*/` after a closed comment is not a comment end", () => {
    expect(diags("/* a */ */")).toEqual([
      ["E_SYNTAX", 1, 8, 1, 9],
      ["E_UNKNOWN_CHAR", 1, 9, 1, 10],
    ]);
  });

  test("an unterminated comment is reported at its opening and hides everything after it", () => {
    expect(diags("A : Nope\n/* never closed\nB : AlsoNope")).toEqual([
      ["E_UNKNOWN_TYPE", 1, 4, 1, 8],
      ["E_UNTERMINATED_COMMENT", 2, 0, 2, 2],
    ]);
    expect(diags("/*")).toEqual([["E_UNTERMINATED_COMMENT", 1, 0, 1, 2]]);
    expect(diags(`${BOM}/*`)).toEqual([["E_UNTERMINATED_COMMENT", 1, 1, 1, 3]]);
  });

  test("an unterminated comment inside a block leaves the block unclosed", () => {
    expect(placed(parseCnc("A : component {\n  /* oops\n}")).map((d) => d.code)).toEqual(["E_UNTERMINATED_COMMENT", "E_SYNTAX"]);
  });

  test("a line comment ends at LF, CRLF or a lone CR, and at the end of input", () => {
    expect(diags("// c\ncomponent T")).toEqual([]);
    expect(diags("// c\r\ncomponent T")).toEqual([]);
    expect(diags("// c\rcomponent T")).toEqual([]);
    expect(diags("component T // c")).toEqual([]);
    expect(diags("//")).toEqual([]);
    expect(diags("component T //")).toEqual([]);
  });

  test("comment markers inside the other kind of comment are text", () => {
    expect(diags("// /* not a block\ncomponent T")).toEqual([]);
    expect(diags("/* // not a line */ component T")).toEqual([]);
    expect(diags("/* a\n// b\n*/ component T")).toEqual([]);
  });

  test("a comment is a token separator", () => {
    expect(kinds("a/**/b")).toEqual([
      ["ident", "a"],
      ["ident", "b"],
      ["eof", ""],
    ]);
  });

  test("a single slash is an unknown character", () => {
    expect(diags("component T /")).toEqual([["E_UNKNOWN_CHAR", 1, 12, 1, 13]]);
    expect(diags("/ /")[0][0]).toBe("E_UNKNOWN_CHAR");
  });

  test("a comment inside a statement does not end it", () => {
    expect(parseCnc("A : /* t */ component /* l */ \"x\" // end\n{ port /* p */ p }").diagnostics).toEqual([]);
  });
});

describe("strings at the end of the input", () => {
  test("a lone quote", () => {
    const { tokens, diagnostics } = lex('"');
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ["string", ""],
      ["eof", ""],
    ]);
    expect(diagnostics).toMatchObject([{ code: "E_UNTERMINATED_STRING", start: 0, end: 1 }]);
  });

  test("an open string runs to the end, a trailing backslash is kept", () => {
    expect(lex('"abc').tokens[0]).toMatchObject({ value: "abc", start: 0, end: 4 });
    const { tokens, diagnostics } = lex('"abc\\');
    expect(tokens[0]).toMatchObject({ value: "abc\\", end: 5 });
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
  });

  test("a backslash before a line break does not continue the string", () => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      const { tokens, diagnostics } = lex(`"abc\\${eol}x`);
      expect(tokens.map((t) => [t.kind, t.value])).toEqual([
        ["string", "abc\\"],
        ["ident", "x"],
        ["eof", ""],
      ]);
      expect(diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
    }
  });

  test("a string that is open at a line break ends there for every break form, and the next line is read normally", () => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      expect(diags(`component T "abc${eol}component T`)).toEqual([
        ["E_UNTERMINATED_STRING", 1, 12, 1, 16],
        ["E_DUP_NAME", 2, 10, 2, 11],
      ]);
    }
  });

  test("an unterminated string is exactly one diagnostic when it is the only problem", () => {
    expect(diags('component T "abc')).toEqual([["E_UNTERMINATED_STRING", 1, 12, 1, 16]]);
    expect(diags('component T { desc "abc')).toEqual([
      ["E_UNTERMINATED_STRING", 1, 19, 1, 23],
      ["E_SYNTAX", 1, 23, 1, 23],
    ]);
  });

  test("a brace right after the opening quote leaves an empty string and the brace", () => {
    expect(kinds('"}')).toEqual([
      ["string", ""],
      ["sym", "}"],
      ["eof", ""],
    ]);
  });

  test("only the first brace on the line cuts an open string", () => {
    expect(kinds('"a } b }')).toEqual([
      ["string", "a "],
      ["sym", "}"],
      ["ident", "b"],
      ["sym", "}"],
      ["eof", ""],
    ]);
  });

  test("a brace on a later line does not cut the string; the line end does", () => {
    expect(diags('component T { desc "abc\n}')).toEqual([["E_UNTERMINATED_STRING", 1, 19, 1, 23]]);
  });

  test("an open string that holds a bad escape reports both", () => {
    expect(lex('"a\\qb').diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING", "E_BAD_ESCAPE"]);
  });

  test("an escaped quote does not close the string", () => {
    expect(kinds('"a\\"b"')).toEqual([
      ["string", 'a"b'],
      ["eof", ""],
    ]);
    expect(lex('"a\\"').diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
  });

  test("an escaped backslash right before the closing quote still closes it", () => {
    expect(kinds('"a\\\\"')).toEqual([
      ["string", "a\\"],
      ["eof", ""],
    ]);
  });

  test("a BOM inside a string is text", () => {
    expect(kinds(`"a${BOM}b"`)[0]).toEqual(["string", `a${BOM}b`]);
  });
});

describe("triple-quoted strings at the end of the input", () => {
  test("a lone opening", () => {
    const { tokens, diagnostics } = lex('"""');
    expect(tokens[0]).toMatchObject({ kind: "triple", value: "", start: 0, end: 3 });
    expect(diagnostics).toMatchObject([{ code: "E_UNTERMINATED_STRING", start: 0, end: 3 }]);
  });

  test("an open one reads to the end of the input and is cleaned like a closed one", () => {
    const { tokens, diagnostics } = lex('desc """\n    a\n      b\n  ');
    expect(tokens[1]).toMatchObject({ kind: "triple", value: "a\n  b" });
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNTERMINATED_STRING"]);
  });

  test("a closed one may hold braces; only an open one is cut at a brace", () => {
    expect(kinds('{ desc """a } """')).toEqual([
      ["sym", "{"],
      ["ident", "desc"],
      ["triple", "a } "],
      ["eof", ""],
    ]);
  });

  test("CR, CRLF and LF inside one are all a single newline after cleanup", () => {
    expect(kinds('"""a\rb\r\nc\nd"""')[0]).toEqual(["triple", "a\nb\nc\nd"]);
  });

  test("an empty one and one that holds only blank lines", () => {
    expect(kinds('""""""')[0]).toEqual(["triple", ""]);
    expect(kinds('"""\n\n"""')[0]).toEqual(["triple", ""]);
    expect(kinds('"""\n   \n   """')[0]).toEqual(["triple", ""]);
  });

  test("quotes inside are text as long as there are never three in a row", () => {
    expect(kinds('"""a "b" ""c"""')[0]).toEqual(["triple", 'a "b" ""c']);
  });

  test("a BOM inside one is text, not indentation", () => {
    expect(kinds(`"""\n${BOM}a\n  b"""`)[0]).toEqual(["triple", `${BOM}a\n  b`]);
  });

  test("mixed tab and space indentation removes only the shared prefix", () => {
    expect(kinds('"""\n\t  a\n\t    b\n\t  """')[0]).toEqual(["triple", "a\n  b"]);
    expect(kinds('"""\n  a\n\tb\n"""')[0]).toEqual(["triple", "  a\n\tb"]);
  });

  test("a whitespace-only line keeps nothing, even when it is deeper than the common indent", () => {
    expect(kinds('"""\n  a\n        \n  b\n"""')[0]).toEqual(["triple", "a\n\nb"]);
  });

  test("text on the opening line counts as a line for the common indent", () => {
    expect(kinds('"""a\n  b\n"""')[0]).toEqual(["triple", "a\n  b"]);
  });

  test("only the last line is dropped when blank, never an inner one", () => {
    expect(kinds('"""\na\n\n"""')[0]).toEqual(["triple", "a\n"]);
  });
});

describe("numbers next to other tokens", () => {
  test("`1..2` is a range, not a malformed decimal", () => {
    expect(kinds("1..2")).toEqual([
      ["number", 1],
      ["sym", ".."],
      ["number", 2],
      ["eof", ""],
    ]);
  });

  test("leading zeros are fine, a trailing dot is not part of the number", () => {
    expect(kinds("007 1.")[0]).toEqual(["number", 7]);
    expect(kinds("1.").map((t) => t[1])).toEqual([1, ".", ""]);
  });

  test("a digit run followed by letters is a number and an identifier", () => {
    expect(kinds("1a")).toEqual([
      ["number", 1],
      ["ident", "a"],
      ["eof", ""],
    ]);
    expect(kinds("a1")).toEqual([
      ["ident", "a1"],
      ["eof", ""],
    ]);
  });

  test("two decimal points make a number and a dot sequence", () => {
    expect(kinds("1.5.2").map((t) => t[1])).toEqual([1.5, ".", 2, ""]);
  });

  test("`-` meets its neighbours", () => {
    expect(kinds("a-1").map((t) => t[1])).toEqual(["a", -1, ""]);
    expect(kinds("->").map((t) => t[1])).toEqual(["->", ""]);
    // `-->` is `--` and a stray `>`.
    expect(lex("-->").tokens.map((t) => t.value)).toEqual(["--", ""]);
    expect(lex("-->").diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_CHAR"]);
  });
});
