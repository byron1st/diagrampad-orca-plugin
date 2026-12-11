import { plantumlHighlight } from "./plantumlHighlight";
import { renderPlantuml } from "./plantumlRender";
import { plantumlKind, plantumlTypeName } from "./plantumlType";
import type { DiagramSyntax } from "./syntax";

export const plantumlSyntax: DiagramSyntax = {
  id: "plantuml",
  label: "PlantUML",
  fences: ["plantuml", "puml"],
  render: renderPlantuml,
  editor: plantumlHighlight,
  // The toolbar shows the syntax label next to the chip, so the chip is the kind alone ("sequence").
  chipText: plantumlKind,
  typeName: plantumlTypeName,
};
