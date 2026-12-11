import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { highlightTree, tagHighlighter } from "@lezer/highlight";
import { expect, test } from "vitest";
import { plantumlHighlightStyle, plantumlLanguage, tokenTable } from "./plantumlHighlight";

const highlighter = tagHighlighter(Object.entries(tokenTable).map(([name, tag]) => ({ tag, class: name })));

/** Highlighted tokens as "style:text"; unstyled text is left out. */
function tokens(doc: string): string[] {
  const tree = ensureSyntaxTree(EditorState.create({ doc, extensions: plantumlLanguage }), doc.length, 5000);
  if (!tree) throw new Error("parse did not finish");
  const out: string[] = [];
  highlightTree(tree, highlighter, (from, to, style) => out.push(`${style}:${doc.slice(from, to)}`));
  return out;
}

test("sequence: block markers, keywords, arrows, messages, comments and directives", () => {
  const doc = [
    "@startuml",
    "!theme plain",
    "skinparam roundCorner 4",
    "' a comment",
    'participant "Web App" as W',
    "W -> B : hello -> there",
    "B --> W",
    "alt ok",
    "end",
    "@enduml",
  ].join("\n");
  expect(tokens(doc)).toEqual([
    "meta:@startuml",
    "meta:!theme",
    "keyword:skinparam",
    "comment:' a comment",
    "keyword:participant",
    'label:"Web App"',
    "keyword:as",
    "arrow:->",
    "label:hello -> there",
    "arrow:-->",
    "keyword:alt",
    "keyword:end",
    "meta:@enduml",
  ]);
});

test("class and activity bodies", () => {
  expect(tokens("class A\nA <|-- B\nA *-- C\nstart\n:do it;\nif (x?) then (yes)\nendif")).toEqual([
    "keyword:class",
    "arrow:<|--",
    "arrow:*--",
    "keyword:start",
    "label::do it;",
    "keyword:if",
    "keyword:then",
    "keyword:endif",
  ]);
});

test("words that look like arrow heads or layout words are not arrows or keywords", () => {
  expect(tokens("x-ray -> to : of\nA o-- B")).toEqual(["arrow:->", "label:of", "arrow:o--"]);
});

test("a use case actor line keeps its arrow", () => {
  expect(tokens(":User: --> (Login)")).toEqual(["label::User:", "arrow:-->"]);
});

test("block comments span lines and a broken line does not affect the next", () => {
  expect(tokens("/' one\ntwo '/\nA -> B : ((\nB -> A")).toEqual(["comment:/' one", "comment:two '/", "arrow:->", "label:((", "arrow:->"]);
});

test("each token kind gets its editor color", () => {
  const rules = plantumlHighlightStyle.module?.getRules() ?? "";
  const colors: Record<keyof typeof tokenTable, string> = {
    keyword: "var(--dp-hl-keyword)",
    label: "var(--dp-hl-string)",
    arrow: "var(--dp-hl-operator)",
    meta: "var(--dp-hl-type)",
    comment: "var(--dp-hl-comment)",
  };
  for (const [name, color] of Object.entries(colors) as [keyof typeof tokenTable, string][]) {
    const className = plantumlHighlightStyle.style([tokenTable[name]]);
    expect(className, name).toBeTruthy();
    const rule = rules.split("\n").find((line) => line.startsWith(`.${className} `) || line.startsWith(`.${className}{`));
    expect(rule, name).toContain(`color: ${color}`);
  }
  expect(rules).toMatch(/font-style: italic/);
});
