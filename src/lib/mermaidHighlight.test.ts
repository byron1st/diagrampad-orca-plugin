import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { highlightTree, tagHighlighter } from "@lezer/highlight";
import { expect, test } from "vitest";
import { mermaidLanguage, tokenTable } from "./mermaidHighlight";

const highlighter = tagHighlighter(Object.entries(tokenTable).map(([name, tag]) => ({ tag, class: name })));

/** Highlighted tokens as "style:text"; unstyled text is left out. */
function tokens(doc: string): string[] {
  const tree = ensureSyntaxTree(EditorState.create({ doc, extensions: mermaidLanguage }), doc.length, 5000);
  if (!tree) throw new Error("parse did not finish");
  const out: string[] = [];
  highlightTree(tree, highlighter, (from, to, style) => out.push(`${style}:${doc.slice(from, to)}`));
  return out;
}

test("flowchart without a direction highlights the whole body", () => {
  expect(tokens("flowchart\n  A[Start] --> B{Ok?}\n  B -->|Yes| C")).toEqual([
    "keyword:flowchart",
    "label:Start",
    "arrow:-->",
    "label:Ok?",
    "arrow:-->",
    "edgeText:Yes",
  ]);
});

test("flowchart directions, edge text, keywords and style values", () => {
  const doc = [
    "graph LR",
    "  A -- yes --> B",
    "  B -. no .-> C((Circle))",
    "  subgraph S [Title]",
    "    direction TB",
    "  end",
    "  classDef hot fill:#f96",
    "  class A hot",
  ].join("\n");
  expect(tokens(doc)).toEqual([
    "keyword:graph",
    "direction:LR",
    "arrow:--",
    "edgeText: yes ",
    "arrow:-->",
    "arrow:-.",
    "edgeText: no ",
    "arrow:.->",
    "label:Circle",
    "keyword:subgraph",
    "label:Title",
    "keyword:direction",
    "direction:TB",
    "keyword:end",
    "keyword:classDef",
    "label:fill:#f96",
    "keyword:class",
  ]);
});

test("an unclosed label stops at the end of its line", () => {
  expect(tokens("flowchart TD\n  A[call(x) --> B\n  C --> D")).toEqual([
    "keyword:flowchart",
    "direction:TD",
    "label:call(x) --> B",
    "arrow:-->",
  ]);
});

test("a quoted label may contain the closing bracket", () => {
  expect(tokens('flowchart TD\n  A("Call (x)") --> B["a ] b"]')).toEqual([
    "keyword:flowchart",
    "direction:TD",
    'label:"Call (x)"',
    "arrow:-->",
    'label:"a ] b"',
  ]);
});

test("re-highlighting after an edit matches a fresh parse, including multi-line class bodies", () => {
  const before = "classDiagram\n  class A {\n    +x\n  }\n  A --> B : uses";
  const state = EditorState.create({ doc: before, extensions: mermaidLanguage });
  ensureSyntaxTree(state, before.length, 5000);
  const edited = state.update({ changes: { from: before.indexOf("+x"), insert: "<<interface>>\n    " } }).state;
  const tree = ensureSyntaxTree(edited, edited.doc.length, 5000);
  if (!tree) throw new Error("parse did not finish");
  const doc = edited.doc.toString();
  const out: string[] = [];
  highlightTree(tree, highlighter, (from, to, style) => out.push(`${style}:${doc.slice(from, to)}`));
  expect(out).toEqual(tokens(doc));
  expect(out).toEqual(["keyword:classDiagram", "keyword:class", "keyword:<<interface>>", "arrow:-->", "label:uses"]);
});

test("sequence keywords, sides, arrows and message text", () => {
  const doc = "sequenceDiagram\n  participant A as Alice\n  A->>+B: Hi\n  loop Every minute\n  Note right of B: Thinks\n  end";
  expect(tokens(doc)).toEqual([
    "keyword:sequenceDiagram",
    "keyword:participant",
    "keyword:as",
    "arrow:->>+",
    "label:Hi",
    "keyword:loop",
    "label:Every minute",
    "keyword:Note",
    "direction:right of",
    "label:Thinks",
    "keyword:end",
  ]);
});

test("classDiagram highlights its keyword, annotations, relations and labels", () => {
  const doc = [
    "classDiagram",
    "  direction RL",
    "  class Animal {",
    "    <<abstract>>",
    "    +eat() void",
    "  }",
    '  Duck "1" *-- "many" Egg : lays',
    '  class Egg["Egg label"]',
    '  note for Duck "can fly"',
  ].join("\n");
  expect(tokens(doc)).toEqual([
    "keyword:classDiagram",
    "keyword:direction",
    "direction:RL",
    "keyword:class",
    "keyword:<<abstract>>",
    'label:"1"',
    "arrow:*--",
    'label:"many"',
    "label:lays",
    "keyword:class",
    'label:"Egg label"',
    "keyword:note",
    "keyword:for",
    'label:"can fly"',
  ]);
});

test("frontmatter, init directives and comments", () => {
  expect(tokens("---\ntitle: Demo\n---\n%%{init: {}}%%\nflowchart LR\n  %% note")).toEqual([
    "meta:---",
    "meta:title: Demo",
    "meta:---",
    "comment:%%{init: {}}%%",
    "keyword:flowchart",
    "direction:LR",
    "comment:%% note",
  ]);
});

test.each([
  ["stateDiagram-v2\n  [*] --> Idle\n  Idle --> Done: ok", ["keyword:stateDiagram-v2", "keyword:[*]", "arrow:-->", "arrow:-->", "label:ok"]],
  [
    'erDiagram\n  A ||--o{ B : "has"\n  A {\n    uuid id PK\n  }',
    ["keyword:erDiagram", "arrow:||--o{", 'label:"has"', "keyword:PK"],
  ],
  ["erDiagram\n  A only one to zero or more B : has", ["keyword:erDiagram", "arrow:only one to zero or more", "label:has"]],
  ["kanban\n  Todo\n    Over budget", ["keyword:kanban"]],
  ['pie showData title Pets\n  "Dogs" : 386', ["keyword:pie", "keyword:showData", "keyword:title", "label:Pets", 'label:"Dogs"', "label:386"]],
  [
    "gantt\n  dateFormat YYYY-MM-DD\n  section Build\n  Lint :done, t1, 2026-11-02, 1d",
    ["keyword:gantt", "keyword:dateFormat", "label:YYYY-MM-DD", "keyword:section", "label:Build", "label:done, t1, 2026-11-02, 1d"],
  ],
  ["journey\n  section Go\n    Make tea: 5: Me", ["keyword:journey", "keyword:section", "label:Go", "label:5: Me"]],
  ["mindmap\n  root((Topic))\n    ::icon(fa fa-book)", ["keyword:mindmap", "label:Topic", "keyword:::icon(fa fa-book)"]],
  ["timeline\n  title History\n  2002 : LinkedIn", ["keyword:timeline", "keyword:title", "label:History", "label:LinkedIn"]],
  [
    'gitGraph LR:\n  commit id: "A"\n  cherry-pick id: "A"',
    ["keyword:gitGraph", "direction:LR", "keyword:commit", "keyword:id", 'label:"A"', "keyword:cherry-pick", "keyword:id", 'label:"A"'],
  ],
  [
    "quadrantChart\n  x-axis Low --> High\n  A: [0.3, 0.6]",
    ["keyword:quadrantChart", "keyword:x-axis", "label:Low --> High", "label:[0.3, 0.6]"],
  ],
  [
    "requirementDiagram\n  requirement r {\n    id: 1\n  }\n  e - satisfies -> r",
    ["keyword:requirementDiagram", "keyword:requirement", "keyword:id", "label:1", "arrow:-", "keyword:satisfies", "arrow:->"],
  ],
  ['C4Context\n  Person(a, "Customer")', ["keyword:C4Context", "keyword:Person", 'label:"Customer"']],
  ['xychart-beta\n  x-axis [jan, feb]\n  y-axis "Revenue" 0 --> 10', ["keyword:xychart-beta", "keyword:x-axis", "label:jan, feb", "keyword:y-axis", 'label:"Revenue"', "arrow:-->"]],
  ['block-beta\n  columns 2\n  a["A"] --> b', ["keyword:block-beta", "keyword:columns", 'label:"A"', "arrow:-->"]],
  ['packet-beta\n  0-15: "Source Port"', ["keyword:packet-beta", 'label:"Source Port"']],
  [
    "architecture-beta\n  service db(database)[Database] in api\n  db:L -- R:server",
    ["keyword:architecture-beta", "keyword:service", "label:database", "label:Database", "keyword:in", "arrow:--"],
  ],
  ["kanban\n  Todo\n    id1[Write docs]@{ ticket: MC-1 }", ["keyword:kanban", "label:Write docs", "label:ticket: MC-1 "]],
  ['radar-beta\n  axis A, B\n  curve c["Label"]{1, 2}', ["keyword:radar-beta", "keyword:axis", "keyword:curve", 'label:"Label"', "label:1, 2"]],
  ['treemap-beta\n  "Leaf": 10', ["keyword:treemap-beta", 'label:"Leaf"', "label:10"]],
  ["sankey-beta\n  a,b,10", ["keyword:sankey-beta"]],
  ['unknownDiagram\n  title Hello\n  x "y"', ["keyword:unknownDiagram", "keyword:title", "label:Hello", 'label:"y"']],
])("%s", (doc, expected) => {
  expect(tokens(doc)).toEqual(expected);
});
