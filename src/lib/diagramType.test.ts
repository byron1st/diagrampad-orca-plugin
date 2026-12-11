import { expect, test } from "vitest";
import { detectDiagramType, diagramIcon, listTypeName, typeChipText, typeLabel } from "./diagramType";

test.each([
  ["flowchart TD\n  A-->B", "flowchart · TD", "flowchart"],
  ["graph LR; A-->B", "graph · LR", "flowchart"],
  ["flowchart\n  A-->B", "flowchart", "flowchart"],
  ["%% comment\n\n  sequenceDiagram\n  A->>B: hi", "sequenceDiagram", "sequence"],
  ["---\ntitle: X\n---\nstateDiagram-v2\n  [*] --> A", "stateDiagram-v2", "stateDiagram"],
  ["erDiagram\n  A ||--o{ B : x", "erDiagram", "erDiagram"],
  ['pie title Pets\n  "Dogs" : 1', "pie", "pie"],
  ["classDiagram-v2\n  A <|-- B", "classDiagram-v2", "classDiagram"],
])("detects %j", (code, chip, short) => {
  expect(typeChipText(code)).toBe(chip);
  expect(listTypeName(code)).toBe(short);
});

test.each([[""], ["   \n%% only a comment"], ["hello world"], ["---\nunterminated front matter"], ["info"], ["zenuml"]])("returns null for %j", (code) => {
  expect(detectDiagramType(code)).toBeNull();
  expect(typeChipText(code)).toBeNull();
  expect(listTypeName(code)).toBeNull();
  expect(diagramIcon(code)).toBe("unknown");
});

test.each([
  ["flowchart", "flowchart"],
  ["graph", "flowchart"],
  ["flowchart-elk", "flowchart"],
  ["sequenceDiagram", "sequence"],
  ["classDiagram", "class"],
  ["classDiagram-v2", "class"],
  ["stateDiagram", "state"],
  ["stateDiagram-v2", "state"],
  ["erDiagram", "er"],
  ["journey", "journey"],
  ["gantt", "gantt"],
  ["pie", "pie"],
  ["quadrantChart", "quadrant"],
  ["requirementDiagram", "requirement"],
  ["gitGraph", "gitGraph"],
  ["C4Context", "c4"],
  ["C4Container", "c4"],
  ["C4Component", "c4"],
  ["C4Dynamic", "c4"],
  ["C4Deployment", "c4"],
  ["mindmap", "mindmap"],
  ["timeline", "timeline"],
  ["sankey", "sankey"],
  ["sankey-beta", "sankey"],
  ["xychart", "xychart"],
  ["xychart-beta", "xychart"],
  ["block", "block"],
  ["block-beta", "block"],
  ["packet", "packet"],
  ["packet-beta", "packet"],
  ["kanban", "kanban"],
  ["architecture-beta", "architecture"],
  ["radar-beta", "radar"],
  ["treemap-beta", "treemap"],
  ["venn-beta", "venn"],
  ["ishikawa", "ishikawa"],
  ["ishikawa-beta", "ishikawa"],
  ["wardley-beta", "wardley"],
  ["treeView-beta", "treeView"],
  ["usecase-beta", "usecase"],
  ["swimlane-beta", "swimlane"],
  ["railroad-beta", "railroad"],
  ["railroad-ebnf-beta", "railroad"],
  ["railroad-abnf-beta", "railroad"],
  ["railroad-peg-beta", "railroad"],
  ["cynefin-beta", "cynefin"],
  ["eventmodeling", "eventmodeling"],
  ["agentflow-beta", "agentflow"],
])("%s gets the %s icon, also after front matter, comments and an init directive", (keyword, icon) => {
  expect(diagramIcon(`${keyword}\n  x`)).toBe(icon);
  expect(diagramIcon(`---\ntitle: T\n---\n%%{init: {"theme": "base"}}%%\n%% note\n\n${keyword}`)).toBe(icon);
});

test.each([
  ["venn-beta", "venn-beta"],
  ["ishikawa", "ishikawa"],
  ["wardley-beta", "wardley-beta"],
  ["treeView-beta", "treeView-beta"],
  ["usecase-beta", "usecase-beta"],
  ["swimlane-beta", "swimlane-beta"],
  ["railroad-beta", "railroad-beta"],
  ["railroad-ebnf-beta", "railroad-ebnf-beta"],
  ["railroad-abnf-beta", "railroad-abnf-beta"],
  ["railroad-peg-beta", "railroad-peg-beta"],
  ["cynefin-beta", "cynefin-beta"],
  ["eventmodeling", "eventmodeling"],
  ["agentflow-beta", "agentflow-beta"],
])("detects the newer %s type for the chip and the sidebar", (keyword, name) => {
  expect(typeChipText(`${keyword}\n  x`)).toBe(keyword);
  expect(listTypeName(`${keyword}\n  x`)).toBe(name);
});

test("gives each type icon a readable name", () => {
  expect(typeLabel(diagramIcon("erDiagram"))).toBe("Entity relationship");
  expect(typeLabel(diagramIcon("gitGraph"))).toBe("Git graph");
  expect(typeLabel(diagramIcon("graph LR"))).toBe("Flowchart");
  expect(typeLabel(diagramIcon(""))).toBe("Other");
});
