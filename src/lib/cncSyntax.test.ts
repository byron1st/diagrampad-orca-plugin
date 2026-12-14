import { expect, test } from "vitest";
import { exportFileName } from "./export";
import { renderCnc } from "./cnc";
import { cncHighlight } from "./cncHighlight";
import { cncSyntax } from "./cncSyntax";
import { SYNTAXES, syntaxById, syntaxForFence } from "./syntax";

test("the C&C adapter is registered and picked by the cnc fence, case-insensitively", () => {
  expect(SYNTAXES).toContain(cncSyntax);
  expect(syntaxForFence("CNC")).toBe(cncSyntax);
  expect(syntaxById("cnc")).toBe(cncSyntax);
});

test("fields: label, fences, no chip, the type name names export files", () => {
  expect(cncSyntax.id).toBe("cnc");
  expect(cncSyntax.label).toBe("C&C");
  expect(cncSyntax.fences).toEqual(["cnc"]);
  expect(cncSyntax.chipText("component A")).toBeNull();
  expect(cncSyntax.typeName("")).toBe("cnc");
  expect(exportFileName(cncSyntax.typeName("component A"), 1, 1, "svg")).toBe("cnc.svg");
  expect(exportFileName(cncSyntax.typeName("component A"), 2, 2, "png")).toBe("cnc-2.png");
});

test("chipText is null and typeName is cnc whatever the source holds", () => {
  const sources = ["", "   \n", "component A", "flowchart TD\n  A --> B", "@startuml\nA -> B\n@enduml", "sequenceDiagram", "```cnc\nx\n```", "\u{1F600}"];
  for (const source of sources) {
    expect(cncSyntax.chipText(source), JSON.stringify(source)).toBeNull();
    expect(cncSyntax.typeName(source), JSON.stringify(source)).toBe("cnc");
  }
});

test("export names derive from the type name: cnc.svg for a lone block, numbered among several", () => {
  expect(exportFileName(cncSyntax.typeName(""), 1, 1, "png")).toBe("cnc.png");
  expect(exportFileName(cncSyntax.typeName("x"), 1, 3, "svg")).toBe("cnc-1.svg");
  expect(exportFileName(cncSyntax.typeName("x"), 3, 3, "svg")).toBe("cnc-3.svg");
});

test("the adapter carries the C&C editor extension and render function", () => {
  expect(cncSyntax.editor).toBe(cncHighlight);
  expect(cncSyntax.render).toBe(renderCnc);
});
