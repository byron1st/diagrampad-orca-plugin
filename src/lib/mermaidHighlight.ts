import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StringStream } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { Tag, tags } from "@lezer/highlight";

// A line-based Mermaid highlighter. It colors tokens, it does not validate them (the renderer
// reports syntax errors), so a mistake on one line never takes the rest of the document's colors.

export const tokenTable = {
  keyword: Tag.define(tags.keyword),
  direction: Tag.define(tags.modifier),
  label: Tag.define(tags.string),
  arrow: Tag.define(tags.operator),
  edgeText: Tag.define(tags.string),
  comment: Tag.define(tags.lineComment),
  meta: Tag.define(tags.meta),
};

type Style = keyof typeof tokenTable | null;

type State = {
  /** Diagram keyword from the first line, normalized (e.g. "graph" → "flowchart"); null until seen. */
  type: string | null;
  inFrontmatter: boolean;
  /** Tokens already matched by a lookahead, as [length, style]. */
  queue: [number, Style][];
  /** Closing delimiter of an open bracket label. */
  close: string | null;
  /** Style for the rest of the line, e.g. after ":". */
  rest: Style;
  lineStart: boolean;
  /** On the diagram keyword's line, e.g. "pie title Pets". */
  firstLine: boolean;
  expectDirection: boolean;
  /** Flowchart style keyword seen; its first argument is plain, the rest is a label. */
  styleArgs: boolean;
  /** Inside a class body { … }. */
  inBody: boolean;
};

type Rule = (stream: StringStream, state: State) => Style;

const DIAGRAM_ALIASES: Record<string, string> = {
  graph: "flowchart",
  "classDiagram-v2": "classDiagram",
  "stateDiagram-v2": "stateDiagram",
  C4Context: "C4",
  C4Container: "C4",
  C4Component: "C4",
  C4Dynamic: "C4",
  C4Deployment: "C4",
  "sankey-beta": "sankey",
  "xychart-beta": "xychart",
  "block-beta": "block",
  "packet-beta": "packet",
  "architecture-beta": "architecture",
  "radar-beta": "radar",
  "treemap-beta": "treemap",
};
const DIRECTION = /^(?:TB|TD|BT|RL|LR)\b/;
const STRING = /^"[^"]*"?/;
const WORD = /^[\p{L}\p{N}_$]+(?:-(?=[\p{L}\p{N}_])[\p{L}\p{N}_$]+)*/u;
const SEQ_WORD = /^[\p{L}\p{N}_$]+/u;
const ANNOTATION = /^<<[^>]*>>/;
const SIDE = /^(?:left of|right of|over)\b/i;

function matched(result: boolean | RegExpMatchArray | null): RegExpMatchArray | null {
  return result && typeof result !== "boolean" ? result : null;
}

function emit(stream: StringStream, state: State, parts: [number, Style][]): Style {
  const [first, ...rest] = parts.filter(([length]) => length > 0);
  state.queue = rest;
  stream.pos += first[0];
  return first[1];
}

/** Inside an open bracket label: the text up to the closer (quoted text may contain it), then the closer. */
function readLabel(stream: StringStream, state: State, close: string): Style {
  if (stream.match(close)) {
    state.close = null;
    return null;
  }
  if (stream.match(STRING)) return "label";
  const stops = [stream.string.indexOf(close, stream.pos), stream.string.indexOf('"', stream.pos)].filter((i) => i >= 0);
  stream.pos = stops.length > 0 ? Math.min(...stops) : stream.string.length;
  return "label";
}

function openBracket(stream: StringStream, state: State, openers: [string, string][]): boolean {
  for (const [open, close] of openers) {
    if (stream.match(open)) {
      state.close = close;
      return true;
    }
  }
  return false;
}

function keywordLine(state: State, word: string, keywords: Set<string>): Style {
  if (!state.lineStart || !keywords.has(word)) return null;
  if (word === "direction") state.expectDirection = true;
  return "keyword";
}

// flowchart / graph

const FLOW_KEYWORDS = new Set(["subgraph", "end", "direction", "click", "style", "linkStyle", "classDef", "class"]);
const FLOW_STYLE_KEYWORDS = new Set(["style", "linkStyle", "classDef"]);
// Longest first: "(((" before "((" before "(".
const FLOW_OPENERS: [string, string][] = [
  ["(((", ")))"],
  ["((", "))"],
  ["([", "])"],
  ["[(", ")]"],
  ["[[", "]]"],
  ["{{", "}}"],
  ["@{", "}"],
  ["[", "]"],
  ["(", ")"],
  ["{", "}"],
  [">", "]"],
];
const FLOW_ARROW = /^(?:[<ox*]?(?:-{2,}|={2,}|-?\.+-)[>ox*]?|~~~)/;
// "A -- text --> B", "A == text ==> B", "A -. text .-> B"
const FLOW_EDGE_TEXT = /^(--|==|-\.)(?=\s)(.+?)(-{2,}[>ox]?|={2,}[>ox]?|\.-+[>ox]?)/;

const flowchart: Rule = (stream, state) => {
  if (state.close) return readLabel(stream, state, state.close);
  if (state.expectDirection && stream.match(DIRECTION)) {
    state.expectDirection = false;
    return "direction";
  }
  if (stream.match(STRING)) return "label";
  const edge = matched(stream.match(FLOW_EDGE_TEXT, false));
  if (edge) {
    return emit(stream, state, [
      [edge[1].length, "arrow"],
      [edge[2].length, "edgeText"],
      [edge[3].length, "arrow"],
    ]);
  }
  if (stream.match(FLOW_ARROW)) return "arrow";
  const pipe = matched(stream.match(/^\|[^|]*\|/, false));
  if (pipe) {
    return emit(stream, state, [
      [1, null],
      [pipe[0].length - 2, "edgeText"],
      [1, null],
    ]);
  }
  if (openBracket(stream, state, FLOW_OPENERS)) return null;
  const word = matched(stream.match(WORD));
  if (word) {
    if (state.styleArgs) {
      state.styleArgs = false;
      state.rest = "label";
      return null;
    }
    const style = keywordLine(state, word[0], FLOW_KEYWORDS);
    if (style && FLOW_STYLE_KEYWORDS.has(word[0])) state.styleArgs = true;
    return style;
  }
  stream.next();
  return null;
};

// sequenceDiagram

const SEQ_KEYWORDS = new Set([
  "participant", "actor", "activate", "deactivate", "note", "loop", "alt", "else", "opt", "par", "and",
  "critical", "option", "break", "rect", "end", "autonumber", "create", "destroy", "box", "link", "links",
  "properties", "details", "title", "acctitle", "accdescr",
]);
// Keywords followed by free text (a block or diagram title).
const SEQ_TEXT_KEYWORDS = new Set(["loop", "alt", "else", "opt", "par", "and", "critical", "option", "break", "box", "title"]);
const SEQ_ARROW = /^(?:<<)?--?(?:>>|>|x|\))[+-]?/;

const sequence: Rule = (stream, state) => {
  if (stream.match(SEQ_ARROW)) return "arrow";
  if (stream.match(SIDE)) return "direction";
  if (stream.eat(":")) {
    state.rest = "label";
    return null;
  }
  const word = matched(stream.match(SEQ_WORD));
  if (word) {
    const lower = word[0].toLowerCase();
    if (!state.lineStart) return lower === "as" ? "keyword" : null;
    if (!SEQ_KEYWORDS.has(lower)) return null;
    if (SEQ_TEXT_KEYWORDS.has(lower)) state.rest = "label";
    return "keyword";
  }
  stream.next();
  return null;
};

// classDiagram

const CLASS_KEYWORDS = new Set(["class", "namespace", "note", "direction", "classDef", "style", "cssClass", "callback", "link", "click"]);
const CLASS_ARROW = /^(?:<\||\*|o|<|\(\))?(?:--|\.\.)(?:\|>|\*|o|>|\(\))?/;

const classDiagram: Rule = (stream, state) => {
  if (state.close) return readLabel(stream, state, state.close);
  if (stream.match(ANNOTATION)) return "keyword";
  if (state.inBody) {
    if (stream.eat("}")) state.inBody = false;
    else if (!stream.match(/^[^}<]+/)) stream.next();
    return null;
  }
  if (state.expectDirection && stream.match(DIRECTION)) {
    state.expectDirection = false;
    return "direction";
  }
  if (stream.match(STRING)) return "label";
  if (stream.match(CLASS_ARROW)) return "arrow";
  if (stream.match(":::")) return null;
  if (stream.eat(":")) {
    state.rest = "label";
    return null;
  }
  if (stream.eat("{")) {
    state.inBody = true;
    return null;
  }
  if (openBracket(stream, state, [["[", "]"]])) return null;
  const word = matched(stream.match(WORD));
  if (word) {
    if (word[0] === "for" && !state.lineStart) return "keyword"; // note for X
    return keywordLine(state, word[0], CLASS_KEYWORDS);
  }
  stream.next();
  return null;
};

// Every other diagram: a table of keywords, an arrow pattern and label rules.

type Spec = {
  /** Keywords at the start of a line. */
  keywords?: string[];
  /** Line-start keywords followed by free text, e.g. "title", "section". */
  text?: string[];
  /** Keywords anywhere on a line. */
  inline?: string[];
  arrow?: RegExp;
  /** Text after ":" is a label. */
  colon?: boolean;
  /** Bracket pairs whose content is a label, longest opener first. */
  brackets?: [string, string][];
  /** Extra tokens colored as keywords, e.g. "[*]". */
  marker?: RegExp;
  /** A line-start word followed by "(" is a keyword, e.g. C4's Person(…). */
  calls?: boolean;
  /** Note placement "left of", "right of", "over" is a direction. */
  sides?: boolean;
};

// "||--o{" or the word form "only one to zero or more".
const ER_CARDINALITY = "(?:only one|zero or one|one or zero|zero or more|zero or many|one or more|one or many|many\\(\\d+\\)|[01]\\+)";
const ER_ARROW = new RegExp(
  `^(?:[|}o][|o](?:--|\\.\\.)[|o][|{o]|${ER_CARDINALITY}\\s+(?:--|\\.\\.|to|optionally to)\\s+${ER_CARDINALITY}(?!\\w))`,
);

const COMMON_TEXT = ["title", "accTitle", "accDescr"];

function specRule(spec: Spec): Rule {
  const keywords = new Set(spec.keywords);
  const text = new Set([...COMMON_TEXT, ...(spec.text ?? [])]);
  const inline = new Set(spec.inline);
  return (stream, state) => {
    if (state.close) return readLabel(stream, state, state.close);
    if (state.expectDirection && stream.match(DIRECTION)) {
      state.expectDirection = false;
      return "direction";
    }
    if (spec.marker && stream.match(spec.marker)) return "keyword";
    if (spec.sides && stream.match(SIDE)) return "direction";
    if (stream.match(STRING)) return "label";
    if (spec.arrow && stream.match(spec.arrow)) return "arrow";
    if (stream.match(":::")) return null;
    if (spec.colon && stream.eat(":")) {
      state.rest = "label";
      return null;
    }
    if (spec.brackets && openBracket(stream, state, spec.brackets)) return null;
    const word = matched(stream.match(WORD));
    if (word) {
      const atStart = state.lineStart || state.firstLine;
      if (atStart && text.has(word[0])) {
        state.rest = "label";
        return "keyword";
      }
      if (inline.has(word[0])) return "keyword";
      if (state.lineStart && (keywords.has(word[0]) || (spec.calls && stream.peek() === "("))) {
        if (word[0] === "direction") state.expectDirection = true;
        return "keyword";
      }
      return null;
    }
    stream.next();
    return null;
  };
}

const SPECS: Record<string, Spec> = {
  stateDiagram: {
    keywords: ["state", "note", "end", "direction", "classDef", "class", "style"],
    inline: ["as"],
    arrow: /^--(?:>)?/,
    colon: true,
    marker: /^(?:\[\*\]|<<[^>]*>>)/,
    sides: true,
  },
  erDiagram: {
    keywords: ["direction", "style", "classDef", "class"],
    inline: ["PK", "FK", "UK"],
    arrow: ER_ARROW,
    colon: true,
    brackets: [["[", "]"]],
  },
  gantt: {
    keywords: ["inclusiveEndDates", "topAxis"],
    text: ["dateFormat", "axisFormat", "tickInterval", "excludes", "includes", "todayMarker", "weekday", "weekend", "section"],
    colon: true,
  },
  pie: { inline: ["showData"], colon: true },
  journey: { text: ["section"], colon: true },
  mindmap: {
    brackets: [
      ["((", "))"],
      ["))", "(("],
      ["{{", "}}"],
      ["(", ")"],
      [")", "("],
      ["[", "]"],
    ],
    marker: /^::icon\([^)]*\)/,
  },
  timeline: { text: ["section"], colon: true },
  gitGraph: {
    keywords: ["commit", "branch", "checkout", "switch", "merge", "cherry-pick"],
    inline: ["id", "tag", "type", "order", "parent", "NORMAL", "REVERSE", "HIGHLIGHT"],
  },
  quadrantChart: {
    keywords: ["classDef"],
    text: ["x-axis", "y-axis", "quadrant-1", "quadrant-2", "quadrant-3", "quadrant-4"],
    colon: true,
  },
  requirementDiagram: {
    keywords: [
      "requirement", "functionalRequirement", "interfaceRequirement", "performanceRequirement",
      "physicalRequirement", "designConstraint", "element", "id", "text", "risk", "verifymethod", "type",
      "docref", "direction", "style", "classDef", "class",
    ],
    inline: ["contains", "copies", "derives", "satisfies", "verifies", "refines", "traces"],
    arrow: /^(?:<-|->|-)/,
    colon: true,
  },
  C4: { calls: true },
  sankey: {},
  xychart: {
    keywords: ["x-axis", "y-axis", "line", "bar"],
    inline: ["horizontal", "vertical"],
    arrow: /^-->/,
    brackets: [["[", "]"]],
  },
  block: {
    keywords: ["columns", "block", "end", "space", "classDef", "class", "style"],
    arrow: FLOW_ARROW,
    brackets: FLOW_OPENERS,
  },
  packet: { colon: true },
  architecture: {
    keywords: ["group", "service", "junction"],
    inline: ["in"],
    arrow: /^<?-->?/,
    brackets: [
      ["(", ")"],
      ["[", "]"],
    ],
  },
  kanban: {
    brackets: [
      ["@{", "}"],
      ["[", "]"],
    ],
  },
  radar: {
    keywords: ["axis", "curve", "max", "min", "ticks", "showLegend", "graticule"],
    brackets: [
      ["[", "]"],
      ["{", "}"],
    ],
  },
  treemap: { colon: true },
};

const RULES = new Map<string, Rule>([
  ["flowchart", flowchart],
  ["sequenceDiagram", sequence],
  ["classDiagram", classDiagram],
  ...Object.entries(SPECS).map(([type, spec]): [string, Rule] => [type, specRule(spec)]),
]);
/** Unknown diagram types still get strings, titles and comments. */
const fallback = specRule({});

export const mermaidLanguage = StreamLanguage.define<State>({
  name: "mermaid",
  // Lets the editor's built-in toggle comment (⌘/) add and remove %%.
  languageData: { commentTokens: { line: "%%" } },
  startState: () => ({
    type: null,
    inFrontmatter: false,
    queue: [],
    close: null,
    rest: null,
    lineStart: true,
    firstLine: false,
    expectDirection: false,
    styleArgs: false,
    inBody: false,
  }),
  copyState: (state) => ({ ...state, queue: [...state.queue] }),
  token(stream, state) {
    if (stream.sol()) {
      state.queue = [];
      state.close = null;
      state.rest = null;
      state.lineStart = true;
      state.firstLine = false;
      state.expectDirection = false;
      state.styleArgs = false;
    }
    const queued = state.queue.shift();
    if (queued) {
      stream.pos += queued[0];
      return queued[1];
    }
    if (state.inFrontmatter) {
      if (stream.sol() && stream.match(/^---\s*$/)) state.inFrontmatter = false;
      else stream.skipToEnd();
      return "meta";
    }
    if (state.type === null && stream.sol() && stream.match(/^---\s*$/)) {
      state.inFrontmatter = true;
      return "meta";
    }
    if (stream.eatSpace()) return null;
    if (state.rest) {
      stream.skipToEnd();
      return state.rest;
    }
    if (stream.match("%%")) {
      stream.skipToEnd();
      return "comment";
    }
    if (state.type === null) {
      const name = matched(stream.match(/^[\w-]+/));
      if (!name) {
        stream.next();
        return null;
      }
      state.type = Object.hasOwn(DIAGRAM_ALIASES, name[0]) ? DIAGRAM_ALIASES[name[0]] : name[0];
      state.firstLine = true;
      state.expectDirection = true;
      state.lineStart = false;
      return "keyword";
    }
    const style = (RULES.get(state.type) ?? fallback)(stream, state);
    state.lineStart = false;
    return style;
  },
  tokenTable,
});

const highlight = HighlightStyle.define([
  { tag: tokenTable.keyword, color: "var(--dp-hl-keyword)" },
  { tag: tokenTable.direction, color: "var(--dp-hl-type)" },
  { tag: tokenTable.label, color: "var(--dp-hl-string)" },
  { tag: tokenTable.arrow, color: "var(--dp-hl-operator)" },
  { tag: tokenTable.edgeText, color: "var(--dp-hl-literal)" },
  { tag: [tokenTable.comment, tokenTable.meta], color: "var(--dp-hl-comment)", fontStyle: "italic" },
]);

export const mermaidHighlight: Extension = [mermaidLanguage, syntaxHighlighting(highlight)];
