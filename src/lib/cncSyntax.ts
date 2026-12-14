import { cncHighlight } from "./cncHighlight";
import { renderCnc } from "./cnc";
import type { DiagramSyntax } from "./syntax";

export const cncSyntax: DiagramSyntax = {
  id: "cnc",
  label: "C&C",
  fences: ["cnc"],
  render: renderCnc,
  editor: cncHighlight,
  // The DSL has no diagram types, so there is no chip; the type name only names export files (cnc.svg).
  chipText: () => null,
  typeName: () => "cnc",
};
