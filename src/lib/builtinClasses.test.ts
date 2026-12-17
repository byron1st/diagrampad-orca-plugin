import mermaid from "mermaid";
import { expect, test } from "vitest";
import { builtinClassDefs } from "./builtinClasses";
import { PALETTES } from "./diagramTheme";

const toneLine = (name: "accent" | "success" | "warning" | "danger" | "muted", scheme: "light" | "dark"): string => {
  const { fill, stroke, ink } = PALETTES[scheme][name];
  return `classDef ${name} fill:${fill},stroke:${stroke},color:${ink}${name === "muted" ? ",stroke-dasharray:4 3" : ""}`;
};

test("adds a classDef per used built-in name, in the tones of the scheme", () => {
  const code = "flowchart TD\n  A:::success --> B:::muted\n  C --> D\n  class C danger";
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual([toneLine("success", "dark"), toneLine("danger", "dark"), toneLine("muted", "dark")]);
  expect(builtinClassDefs(code, "flowchart-v2", "light")).toEqual([toneLine("success", "light"), toneLine("danger", "light"), toneLine("muted", "light")]);
  expect(toneLine("success", "dark")).toBe("classDef success fill:#0F2A1A,stroke:#22C55E,color:#86EFAC");
  expect(toneLine("muted", "light")).toBe("classDef muted fill:#FAFAFA,stroke:#A1A1AA,color:#52525B,stroke-dasharray:4 3");
});

test("an author's classDef of a name keeps that name out, alone, in a list, or after a semicolon", () => {
  expect(builtinClassDefs("flowchart TD\n A:::success\n classDef success fill:#f00", "flowchart-v2", "dark")).toEqual([]);
  expect(builtinClassDefs("flowchart TD\n A:::success\n B:::warning\n classDef a,success fill:#f00", "flowchart-v2", "dark")).toEqual([toneLine("warning", "dark")]);
  expect(builtinClassDefs("graph TD; A:::danger; classDef danger fill:#f00", "flowchart-v2", "dark")).toEqual([]);
});

test("adds nothing when no built-in name appears, or for a type that is not flowchart, class or state", () => {
  expect(builtinClassDefs("flowchart TD\n A --> B", "flowchart-v2", "dark")).toEqual([]);
  expect(builtinClassDefs("flowchart TD\n A:::successful --> B", "flowchart-v2", "dark")).toEqual([]);
  for (const type of ["sequence", "gantt", "pie", "er", "mindmap", "gitGraph"]) expect(builtinClassDefs("success danger", type, "dark")).toEqual([]);
});

// The diagram type ids come from Mermaid's own detectors, so ask the real parser.
test.each([
  ["flowchart TD\n A:::success --> B", true],
  ["graph TD\n A:::success --> B", true],
  ["flowchart-elk TD\n A:::success --> B", true],
  ["classDiagram\n class A:::success", true],
  ["classDiagram-v2\n class A:::success", true],
  ["stateDiagram\n [*] --> A\n class A success", true],
  ["stateDiagram-v2\n [*] --> A\n class A success", true],
  ["sequenceDiagram\n A->>B: success", false],
  ["pie title success\n \"danger\" : 1", false],
])("the real parser names %j so that built-in classes are %s", async (code, applies) => {
  const { diagramType } = await mermaid.parse(code);
  expect(builtinClassDefs(code, diagramType, "dark").length > 0).toBe(applies);
});

// ---- edge cases of what counts as the author's own classDef, and of what counts as a use ----

// TEST-001: left red on purpose, builtinClassDefs treats a commented-out classDef as the author's own.
test("a classDef inside a %% comment is not the author's definition, so the built-in one is still added", () => {
  const code = "flowchart TD\n  A:::success --> B\n  %% classDef success fill:#f00";
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual([toneLine("success", "dark")]);
});

test("a classDef that only appears in a node label is not the author's definition, so the built-in one is still added", () => {
  const code = 'flowchart TD\n  A:::success["how to write classDef success"] --> B';
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual([toneLine("success", "dark")]);
});

// TEST-002: left red on purpose, the stateDiagram lexer is case-insensitive but definedNames is not.
test("a stateDiagram classDef written in another case is the author's definition and keeps the built-in one out", async () => {
  const code = "stateDiagram-v2\n  [*] --> A\n  ClassDef success fill:#f00\n  class A success";
  const { diagramType } = await mermaid.parse(code);
  // The real parser must agree that this line defines the class, otherwise this test would prove nothing.
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(code);
  const classes: unknown = (diagram.db as unknown as { getClasses: () => unknown }).getClasses();
  expect(classes instanceof Map && classes.has("success")).toBe(true);
  expect(builtinClassDefs(code, diagramType, "dark")).toEqual([]);
});

test("a flowchart classDef written in another case does not parse, so it never reaches the render", async () => {
  await expect(mermaid.parse("flowchart TD\n  A:::success --> B\n  ClassDef success fill:#f00")).rejects.toThrow();
});

test("a classDef list with a space after the comma defines only the first name, so a built-in name after it is still added", async () => {
  const code = "flowchart TD\n  A:::success --> B\n  classDef a, success fill:#f00";
  const { diagramType } = await mermaid.parse(code);
  expect(builtinClassDefs(code, diagramType, "dark")).toEqual([toneLine("success", "dark")]);
});

test.each([
  ["classDef  success fill:#f00", ["warning", "danger"]],
  ["classDef\tsuccess fill:#f00", ["warning", "danger"]],
  ["classDef success,warning fill:#f00", ["danger"]],
  ["classDef warning,success fill:#f00;", ["danger"]],
] as const)("author definition %j leaves %j of success, warning and danger to the built-ins", (line, remaining) => {
  const code = `flowchart TD\n  A:::success --> B:::warning --> C:::danger\n  ${line}`;
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual(remaining.map((name) => toneLine(name, "dark")));
});

test("a built-in name counts only as a whole word with the exact case", () => {
  for (const text of ["A[successful]", "A[is_success]", "A[success_rate]", "A[Success]", "A[SUCCESS]", "A[unmuted]", "A[accents]"]) {
    expect(builtinClassDefs(`flowchart TD\n  ${text} --> B`, "flowchart-v2", "dark")).toEqual([]);
  }
  expect(builtinClassDefs("flowchart TD\n  A[success-rate] --> B", "flowchart-v2", "dark")).toEqual([toneLine("success", "dark")]);
});

test("a name that only appears in a label adds one definition that nothing uses, and no other", () => {
  // Accepted by design: a word match cannot tell a label from a class, and an unused classDef draws nothing.
  expect(builtinClassDefs('flowchart TD\n  A["success rate"] --> B["danger"]', "flowchart-v2", "light")).toEqual([toneLine("success", "light"), toneLine("danger", "light")]);
});

test("front matter and %%{init}%% blocks do not hide the diagram type, and their own words are the only extra matches", async () => {
  const frontMatter = "---\ntitle: plain title\nconfig:\n  theme: forest\n---\nflowchart TD\n  A:::success --> B";
  const init = "%%{init: {'theme': 'dark'}}%%\nflowchart TD\n  A:::danger --> B";
  const frontType = (await mermaid.parse(frontMatter)).diagramType;
  const initType = (await mermaid.parse(init)).diagramType;
  expect(builtinClassDefs(frontMatter, frontType, "light")).toEqual([toneLine("success", "light")]);
  expect(builtinClassDefs(init, initType, "light")).toEqual([toneLine("danger", "light")]);
});

test("a name in the front matter title counts as a use, like any other word match", async () => {
  const code = "---\ntitle: warning signs\n---\nflowchart TD\n  A --> B";
  const { diagramType } = await mermaid.parse(code);
  expect(builtinClassDefs(code, diagramType, "dark")).toEqual([toneLine("warning", "dark")]);
});

test("accepts a class diagram with `cssClass` and a state diagram with `class` for a built-in name", async () => {
  const classCode = 'classDiagram\n  class A\n  cssClass "A" accent';
  const stateCode = "stateDiagram-v2\n  [*] --> A\n  class A accent";
  expect(builtinClassDefs(classCode, (await mermaid.parse(classCode)).diagramType, "dark")).toEqual([toneLine("accent", "dark")]);
  expect(builtinClassDefs(stateCode, (await mermaid.parse(stateCode)).diagramType, "dark")).toEqual([toneLine("accent", "dark")]);
});

test("the added lines are one per name, in the order accent, success, warning, danger, muted, whatever the order in the source", () => {
  const code = "flowchart TD\n  A:::muted --> B:::danger --> C:::warning --> D:::success --> E:::accent";
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual(["accent", "success", "warning", "danger", "muted"].map((name) => toneLine(name as "accent", "dark")));
});

test("does not mutate or depend on state between calls (a name used twice yields one line)", () => {
  const code = "flowchart TD\n  A:::success --> B:::success\n  class C success";
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual([toneLine("success", "dark")]);
  expect(builtinClassDefs(code, "flowchart-v2", "dark")).toEqual([toneLine("success", "dark")]);
});
