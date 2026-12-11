import type { DiagramIconName } from "./diagramType";

/** An @start line; the group is the diagram keyword (uml, mindmap, …). */
export const START_LINE = /^\s*@start([a-z]+)\b/i;

const LINE_BREAK = /\r\n|\r|\n/;

/** Splits a source into lines the way the engine does. */
export function sourceLines(code: string): string[] {
  return [...eachLine(code)];
}

/** The source's lines one at a time, so a scan that stops early does not split the whole source. */
function* eachLine(code: string): Generator<string> {
  const breaks = new RegExp(LINE_BREAK.source, "g");
  let from = 0;
  for (let match = breaks.exec(code); match; match = breaks.exec(code)) {
    yield code.slice(from, match.index);
    from = match.index + match[0].length;
  }
  yield code.slice(from);
}

/** A predicate fed lines in order; true for a blank line or one inside a ' or /' … '/ comment. */
export function commentTracker(): (line: string) => boolean {
  let inComment = false;
  return (raw) => {
    const line = raw.trim();
    if (inComment) {
      inComment = !line.includes("'/");
      return true;
    }
    if (line.startsWith("/'")) {
      inComment = !line.slice(2).includes("'/");
      return true;
    }
    return line === "" || line.startsWith("'");
  };
}

/**
 * The index of the @start line when it is the first line that is not blank or a comment, else -1. Detection, style
 * injection and kind naming all use this, so they agree on which line starts the diagram.
 */
export function startLineIndex(lines: Iterable<string>): number {
  const isComment = commentTracker();
  let index = 0;
  for (const line of lines) {
    if (!isComment(line)) return START_LINE.test(line) ? index : -1;
    index += 1;
  }
  return -1;
}

/** True when the source is PlantUML: its first line that is not blank or a comment is an @start line. */
export const isPlantuml = (code: string): boolean => startLineIndex(eachLine(code)) >= 0;

/** The start line's index and keyword (uml, mindmap, …, lowercase), or index -1 and null when it is not PlantUML. */
export function startLine(lines: string[]): { index: number; keyword: string | null } {
  const index = startLineIndex(lines);
  return { index, keyword: index < 0 ? null : (START_LINE.exec(lines[index])?.[1].toLowerCase() ?? null) };
}

// PlantUML keywords ignore case, so the rules do too. @startuml covers many diagrams. The first body line that only
// one of them uses names it; within a line, earlier rules win (class and state lines can contain arrows). Sequence lines (participants, arrows) also appear in use case,
// component and other diagrams, so a diagram is a sequence only when no line matches a distinctive rule.
const UML_RULES: [RegExp, string][] = [
  [/^(?:state\b|\[\*\])/i, "state"],
  // Class relations (inheritance, composition, aggregation, realization) appear only in class-like diagrams.
  [/^(?:(?:abstract\s+)?class|interface|enum|annotation|abstract)\b|^entity\b.*\{|<\|[-.]|[-.]\|>|\*--|--\*|\bo--|--o\b/i, "class"],
  [/^(?:object|map)\b/i, "object"],
  [/^(?:start|stop)$|^:.*;$|^if\s*\(|^(?:fork|repeat|while)\b|^\(\*\)/i, "activity"],
  [/^(?:usecase\b|\(.*\)|rectangle\b.*\{|:[^:]+:)|-+>\s*\(|\)\s*<-+/i, "usecase"],
  // package, folder, frame, cloud and rectangle group things in most diagram types, so they name none.
  [/^(?:component|node|artifact|port|portin|portout)\b|^\[(?![^\]]*-+>)[^\]]+\]/i, "component"],
  [/^(?:robust|concise|clock|binary)\b/i, "timing"],
];
const SEQUENCE = /^(?:participant|actor|boundary|control|entity|database|collections|queue|autonumber|activate)\b|-+>|<-+/i;

const BLOCK_KINDS: Record<string, string> = {
  mindmap: "mindmap",
  wbs: "wbs",
  gantt: "gantt",
  json: "json",
  yaml: "yaml",
  salt: "salt",
  ebnf: "ebnf",
  regex: "regex",
  chen: "chen",
  nwdiag: "nwdiag",
  chronology: "chronology",
  files: "files",
  board: "board",
  dot: "dot",
  creole: "creole",
};

// The sidebar, search and the editor ask for the kinds of the same sources over and over. A least-recently-used cache
// (Map keeps insertion order) holds a whole saved list while dropping the old drafts an edit leaves behind. It is
// bounded by the characters it keeps, so editing a large source cannot pile up copies of it.
const kinds = new Map<string, string | null>();
const KIND_CACHE_CHARS = 2_000_000;
let cachedChars = 0;

/** The diagram kind, e.g. "sequence" for an @startuml sequence diagram or "mindmap"; null when unknown. */
export function plantumlKind(code: string): string | null {
  let kind = kinds.get(code);
  if (kind === undefined) {
    kind = kindOf(code);
    cachedChars += code.length;
  } else kinds.delete(code);
  kinds.set(code, kind);
  for (const oldest of kinds.keys()) {
    if (cachedChars <= KIND_CACHE_CHARS || oldest === code) break;
    kinds.delete(oldest);
    cachedChars -= oldest.length;
  }
  return kind;
}

function kindOf(code: string): string | null {
  const lines = sourceLines(code);
  const { index: start, keyword } = startLine(lines);
  if (keyword === null) return null;
  if (keyword !== "uml") return BLOCK_KINDS[keyword] ?? null;
  const isComment = commentTracker();
  let inStyle = false;
  // The end of a multi-line note, legend, title, header or footer, whose free text names nothing.
  let blockEnd: RegExp | null = null;
  let sequence = false;
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim();
    // Comments and <style> blocks name things (class, node, …) without being the diagram's body.
    if (isComment(line)) continue;
    if (/^<style>/i.test(line)) inStyle = true;
    if (inStyle) {
      if (/<\/style>/i.test(line)) inStyle = false;
      continue;
    }
    if (blockEnd) {
      if (blockEnd.test(line)) blockEnd = null;
      continue;
    }
    // A note is multi-line only when nothing follows its position: `note "text" as N` and `note left: text` are one line.
    const opener = /^(?:[hr]?note\b(?!.*[:"])|legend\b|(title|header|footer)$)/i.exec(line);
    if (opener) {
      blockEnd = opener[1] ? new RegExp(`^end\\s*${opener[1]}\\b`, "i") : /^end\s*[hr]?note\b|^end\s*legend\b/i;
      continue;
    }
    if (line.startsWith("!") || /^(?:skinparam|title|hide|show)\b/i.test(line)) continue;
    if (/^@end/i.test(line)) break;
    const rule = UML_RULES.find(([pattern]) => pattern.test(line));
    if (rule) return rule[1];
    sequence ||= SEQUENCE.test(line);
  }
  return sequence ? "sequence" : null;
}

const ICONS: Record<string, DiagramIconName> = {
  sequence: "sequence",
  class: "class",
  object: "class",
  usecase: "usecase",
  component: "architecture",
  nwdiag: "architecture",
  activity: "flowchart",
  state: "state",
  timing: "timeline",
  chronology: "timeline",
  mindmap: "mindmap",
  wbs: "treeView",
  json: "treeView",
  yaml: "treeView",
  files: "treeView",
  gantt: "gantt",
  chen: "er",
  ebnf: "railroad",
  regex: "railroad",
  board: "kanban",
};

function label(code: string, separator: string): string {
  const kind = plantumlKind(code);
  return kind ? `PlantUML${separator}${kind}` : "PlantUML";
}

/** Pane-header chip text, e.g. "PlantUML · sequence". */
export const plantumlChipText = (code: string): string => label(code, " · ");

/** Short type name for sidebar rows and search, e.g. "PlantUML sequence". */
export const plantumlTypeName = (code: string): string => label(code, " ");

export function plantumlIcon(code: string): DiagramIconName {
  const kind = plantumlKind(code);
  return (kind !== null && ICONS[kind]) || "unknown";
}
