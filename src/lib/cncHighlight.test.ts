import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { highlightTree, tagHighlighter } from "@lezer/highlight";
import { expect, test } from "vitest";
import { cncHighlightStyle, cncLanguage, tokenTable } from "./cncHighlight";

const highlighter = tagHighlighter(Object.entries(tokenTable).map(([name, tag]) => ({ tag, class: name })));

/** Highlighted tokens as "style:text"; unstyled text is left out. */
function tokens(doc: string): string[] {
  const tree = ensureSyntaxTree(EditorState.create({ doc, extensions: cncLanguage }), doc.length, 5000);
  if (!tree) throw new Error("parse did not finish");
  const out: string[] = [];
  highlightTree(tree, highlighter, (from, to, style) => out.push(`${style}:${doc.slice(from, to)}`));
  return out;
}

test("reserved words, strings, numbers and the contextual role and prop keywords", () => {
  const doc = ['component Svc "Service" {', "  prop replicas: number = 1.5", '  prop kind: enum("a", "b") = "a"', "  role caller initiator", "}"].join("\n");
  expect(tokens(doc)).toEqual([
    "keyword:component",
    'string:"Service"',
    "keyword:prop",
    "keyword:number",
    "number:1.5",
    "keyword:prop",
    "keyword:enum",
    'string:"a"',
    'string:"b"',
    'string:"a"',
    "keyword:role",
    "keyword:initiator",
  ]);
});

test("contextual keywords are plain words elsewhere", () => {
  // A type named `string`, a role named `initiator`, and a prop key `number`.
  expect(tokens("S : string\nrole initiator responder\nprop number: string")).toEqual([
    "keyword:role",
    "keyword:responder",
    "keyword:prop",
    "keyword:string",
  ]);
});

test("connection operators", () => {
  expect(tokens("A.a -[C1 : Https]-> B.b\nattach A.a -- C1.x\nA.a -> B.b")).toEqual([
    "operator:-[",
    "operator:]->",
    "keyword:attach",
    "operator:--",
    "operator:->",
  ]);
});

test("line and block comments, the block one across lines", () => {
  expect(tokens("// one\n/* two\nthree */ component A\nB /* x */ C")).toEqual([
    "comment:// one",
    "comment:/* two",
    "comment:three */",
    "keyword:component",
    "comment:/* x */",
  ]);
});

test("triple-quoted strings span lines and escapes stay inside a string", () => {
  expect(tokens('desc """\n  a "quote"\n"""\nB "x\\"y" 2')).toEqual([
    "keyword:desc",
    'string:"""',
    'string:  a "quote"',
    'string:"""',
    'string:"x\\"y"',
    "number:2",
  ]);
});

test("an unclosed string ends at the line's end and does not color the next line", () => {
  expect(tokens('A "oops\ncomponent B')).toEqual(['string:"oops', "keyword:component"]);
});

test("operators inside strings and comments are not operators", () => {
  expect(tokens('A "x -[ y ]-> z -- w -> v"')).toEqual(['string:"x -[ y ]-> z -- w -> v"']);
  expect(tokens("// a -[ b ]-> c -- d\n/* e -[ f */")).toEqual(["comment:// a -[ b ]-> c -- d", "comment:/* e -[ f */"]);
  expect(tokens('desc """\n  a -[C1]-> b\n"""')).toEqual(["keyword:desc", 'string:"""', 'string:  a -[C1]-> b', 'string:"""']);
});

test("comment and string openers inside the other are plain text of it", () => {
  expect(tokens('A "http://x /* y */ z"')).toEqual(['string:"http://x /* y */ z"']);
  expect(tokens('// "not a string\nB "s"')).toEqual(['comment:// "not a string', 'string:"s"']);
  expect(tokens('/* "open */ B "s"')).toEqual(['comment:/* "open */', 'string:"s"']);
});

test("an unterminated block comment colors everything after it, to the end of the file", () => {
  expect(tokens("component A\n/* never closed\ncomponent B\n// x\n")).toEqual(["keyword:component", "comment:/* never closed", "comment:component B", "comment:// x"]);
});

test("an unterminated triple-quoted string colors everything after it, to the end of the file", () => {
  expect(tokens('desc """open\ncomponent B\n"x"')).toEqual(["keyword:desc", 'string:"""open', "string:component B", 'string:"x"']);
});

test("an empty triple-quoted string closes at once, and a plain empty string is not a triple opener", () => {
  expect(tokens('desc """"""\ncomponent A')).toEqual(["keyword:desc", 'string:""""""', "keyword:component"]);
  expect(tokens('A "" component')).toEqual(['string:""', "keyword:component"]);
});

test("a string that ends in a lone backslash stays inside the string at the line end", () => {
  expect(tokens('A "abc\\\ncomponent B')).toEqual(['string:"abc\\', "keyword:component"]);
});

test("reserved and contextual words are keywords only as whole words", () => {
  const doc = "components portal myrole role2 propx attach_all desc2 binder styles_x Component PORT";
  expect(tokens(doc)).toEqual([]);
  // A role named `initiators` still takes the real direction after it; `initiators` in the direction slot is plain.
  expect(tokens("role initiators initiator\nrole x initiators")).toEqual(["keyword:role", "keyword:initiator", "keyword:role"]);
  expect(tokens("prop a: strings\nprop b: numbers\nprop c: enums")).toEqual(["keyword:prop", "keyword:prop", "keyword:prop"]);
});

test("a role's direction is recognized only in the second word after role", () => {
  expect(tokens("role caller initiator [1]")).toEqual(["keyword:role", "keyword:initiator", "number:1"]);
  // One word too few or too many: the direction word is plain.
  expect(tokens("role initiator\nrole a b initiator")).toEqual(["keyword:role", "keyword:role"]);
  // The state resets on the next line.
  expect(tokens("role\ninitiator")).toEqual(["keyword:role"]);
});

test("a prop's value type is recognized after its colon and only on that line", () => {
  expect(tokens("prop a: string\nstring")).toEqual(["keyword:prop", "keyword:string"]);
  expect(tokens("prop a = string")).toEqual(["keyword:prop"]);
  expect(tokens("a: string")).toEqual([]);
});

test("numbers: signed, decimal, and not inside identifiers", () => {
  expect(tokens("prop a = -3\nprop b = 2.5\nC1 x2 3x")).toEqual(["keyword:prop", "number:-3", "keyword:prop", "number:2.5", "number:3"]);
});

test("an empty document has no tokens", () => {
  expect(tokens("")).toEqual([]);
});

test("each token kind gets its editor color", () => {
  const rules = cncHighlightStyle.module?.getRules() ?? "";
  const colors: Record<keyof typeof tokenTable, string> = {
    keyword: "var(--dp-hl-keyword)",
    string: "var(--dp-hl-string)",
    number: "var(--dp-hl-literal)",
    operator: "var(--dp-hl-operator)",
    comment: "var(--dp-hl-comment)",
  };
  for (const [name, color] of Object.entries(colors) as [keyof typeof tokenTable, string][]) {
    const className = cncHighlightStyle.style([tokenTable[name]]);
    expect(className, name).toBeTruthy();
    const rule = rules.split("\n").find((line) => line.startsWith(`.${className} `) || line.startsWith(`.${className}{`));
    expect(rule, name).toContain(`color: ${color}`);
  }
  expect(rules).toMatch(/font-style: italic/);
});
