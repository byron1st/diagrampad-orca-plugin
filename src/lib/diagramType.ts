export type DiagramType = { keyword: string; direction?: string };

const KEYWORDS = [
  "flowchart-elk",
  "flowchart",
  "graph",
  "sequenceDiagram",
  "classDiagram-v2",
  "classDiagram",
  "stateDiagram-v2",
  "stateDiagram",
  "erDiagram",
  "gantt",
  "pie",
  "mindmap",
  "timeline",
  "journey",
  "gitGraph",
  "quadrantChart",
  "requirementDiagram",
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
  "sankey-beta",
  "sankey",
  "xychart-beta",
  "xychart",
  "block-beta",
  "block",
  "packet-beta",
  "packet",
  "architecture-beta",
  "architecture",
  "kanban",
  "radar-beta",
  "treemap-beta",
  "treemap",
  "venn-beta",
  "ishikawa-beta",
  "ishikawa",
  "wardley-beta",
  "treeView-beta",
  "usecase-beta",
  "swimlane-beta",
  "railroad-beta",
  "railroad-ebnf-beta",
  "railroad-abnf-beta",
  "railroad-peg-beta",
  "cynefin-beta",
  "eventmodeling",
  "agentflow-beta",
];

const DIRECTIONS = new Set(["TB", "TD", "BT", "RL", "LR"]);

/** Reads the diagram keyword (and flowchart direction) from the first meaningful line. */
export function detectDiagramType(code: string): DiagramType | null {
  const lines = code.split("\n");
  let i = 0;
  // Skip YAML front matter.
  if (lines[0]?.trim() === "---") {
    i = lines.findIndex((line, index) => index > 0 && line.trim() === "---") + 1;
    if (i === 0) return null;
  }
  for (; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === "" || line.startsWith("%%")) continue;
    const [first, second] = line.split(/[\s;]+/);
    const keyword = KEYWORDS.find((k) => k === first);
    if (!keyword) return null;
    if ((keyword === "flowchart" || keyword === "flowchart-elk" || keyword === "graph") && second && DIRECTIONS.has(second)) {
      return { keyword, direction: second };
    }
    return { keyword };
  }
  return null;
}

/** Pane-header chip text, e.g. "flowchart · TD"; null hides the chip. */
export function typeChipText(code: string): string | null {
  const type = detectDiagramType(code);
  if (!type) return null;
  return type.direction ? `${type.keyword} · ${type.direction}` : type.keyword;
}

const SHORT_NAMES: Record<string, string> = {
  graph: "flowchart",
  sequenceDiagram: "sequence",
  "classDiagram-v2": "classDiagram",
  "stateDiagram-v2": "stateDiagram",
};

/** Short type name for sidebar rows and tooltips, e.g. "sequence"; null when unknown. */
export function listTypeName(code: string): string | null {
  const type = detectDiagramType(code);
  if (!type) return null;
  return SHORT_NAMES[type.keyword] ?? type.keyword;
}

export type DiagramIconName =
  | "flowchart"
  | "sequence"
  | "class"
  | "state"
  | "er"
  | "journey"
  | "gantt"
  | "pie"
  | "quadrant"
  | "requirement"
  | "gitGraph"
  | "c4"
  | "mindmap"
  | "timeline"
  | "sankey"
  | "xychart"
  | "block"
  | "packet"
  | "kanban"
  | "architecture"
  | "radar"
  | "treemap"
  | "venn"
  | "ishikawa"
  | "wardley"
  | "treeView"
  | "usecase"
  | "swimlane"
  | "railroad"
  | "cynefin"
  | "eventmodeling"
  | "agentflow"
  | "unknown";

const ICONS: Record<string, DiagramIconName> = {
  "flowchart-elk": "flowchart",
  flowchart: "flowchart",
  graph: "flowchart",
  sequenceDiagram: "sequence",
  "classDiagram-v2": "class",
  classDiagram: "class",
  "stateDiagram-v2": "state",
  stateDiagram: "state",
  erDiagram: "er",
  gantt: "gantt",
  pie: "pie",
  mindmap: "mindmap",
  timeline: "timeline",
  journey: "journey",
  gitGraph: "gitGraph",
  quadrantChart: "quadrant",
  requirementDiagram: "requirement",
  C4Context: "c4",
  C4Container: "c4",
  C4Component: "c4",
  C4Dynamic: "c4",
  C4Deployment: "c4",
  "sankey-beta": "sankey",
  sankey: "sankey",
  "xychart-beta": "xychart",
  xychart: "xychart",
  "block-beta": "block",
  block: "block",
  "packet-beta": "packet",
  packet: "packet",
  "architecture-beta": "architecture",
  architecture: "architecture",
  kanban: "kanban",
  "radar-beta": "radar",
  "treemap-beta": "treemap",
  treemap: "treemap",
  "venn-beta": "venn",
  "ishikawa-beta": "ishikawa",
  ishikawa: "ishikawa",
  "wardley-beta": "wardley",
  "treeView-beta": "treeView",
  "usecase-beta": "usecase",
  "swimlane-beta": "swimlane",
  "railroad-beta": "railroad",
  "railroad-ebnf-beta": "railroad",
  "railroad-abnf-beta": "railroad",
  "railroad-peg-beta": "railroad",
  "cynefin-beta": "cynefin",
  eventmodeling: "eventmodeling",
  "agentflow-beta": "agentflow",
};

/** Rail tile icon for a source; variants share one icon, anything unrecognized gets "unknown". */
export function diagramIcon(code: string): DiagramIconName {
  const type = detectDiagramType(code);
  return (type && ICONS[type.keyword]) ?? "unknown";
}

const LABELS: Record<DiagramIconName, string> = {
  flowchart: "Flowchart",
  sequence: "Sequence",
  class: "Class",
  state: "State",
  er: "Entity relationship",
  journey: "User journey",
  gantt: "Gantt",
  pie: "Pie",
  quadrant: "Quadrant",
  requirement: "Requirement",
  gitGraph: "Git graph",
  c4: "C4",
  mindmap: "Mindmap",
  timeline: "Timeline",
  sankey: "Sankey",
  xychart: "XY chart",
  block: "Block",
  packet: "Packet",
  kanban: "Kanban",
  architecture: "Architecture",
  radar: "Radar",
  treemap: "Treemap",
  venn: "Venn",
  ishikawa: "Ishikawa",
  wardley: "Wardley map",
  treeView: "Tree view",
  usecase: "Use case",
  swimlane: "Swimlane",
  railroad: "Railroad",
  cynefin: "Cynefin",
  eventmodeling: "Event modeling",
  agentflow: "Agent flow",
  unknown: "Other",
};

/** Readable type name for a type icon, e.g. "Entity relationship"; "Other" for an unknown type. */
export function typeLabel(icon: DiagramIconName): string {
  return LABELS[icon];
}
