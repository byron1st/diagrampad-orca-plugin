import { listTypeName, typeChipText } from "./diagramType";
import { mermaidHighlight } from "./mermaidHighlight";
import { renderMermaid } from "./render";
import type { DiagramSyntax } from "./syntax";

export const mermaidSyntax: DiagramSyntax = {
  id: "mermaid",
  label: "Mermaid",
  fences: ["mermaid"],
  render: renderMermaid,
  editor: mermaidHighlight,
  chipText: typeChipText,
  typeName: listTypeName,
};
