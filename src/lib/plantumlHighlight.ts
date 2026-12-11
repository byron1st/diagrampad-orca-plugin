import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { Tag, tags } from "@lezer/highlight";

// A line-based PlantUML highlighter, like mermaidHighlight.ts: it colors tokens and never validates them (the renderer
// reports syntax errors), so a mistake on one line does not change the colors of the others.

export const tokenTable = {
  keyword: Tag.define(tags.keyword),
  label: Tag.define(tags.string),
  arrow: Tag.define(tags.operator),
  comment: Tag.define(tags.lineComment),
  meta: Tag.define(tags.meta),
};

type State = {
  /** Inside a /' … '/ block comment. */
  inComment: boolean;
  /** The rest of the line is a label (after ":" in a message, or an activity ":…;"). */
  inLabel: boolean;
  /** A token was already read on this line. */
  lineStarted: boolean;
};

const KEYWORDS = new Set(
  [
    // sequence
    "participant", "actor", "boundary", "control", "entity", "database", "collections", "queue", "as", "autonumber",
    "activate", "deactivate", "destroy", "create", "return", "alt", "else", "opt", "loop", "par", "break", "critical",
    "group", "ref", "over", "box", "note", "left", "right", "top", "bottom", "end", "newpage",
    // class, object, use case, component, deployment
    "class", "interface", "abstract", "enum", "annotation", "object", "map", "usecase", "package", "namespace",
    "component", "node", "artifact", "cloud", "frame", "folder", "rectangle", "port", "portin", "portout", "extends",
    "implements", "together",
    // activity, state
    "start", "stop", "kill", "detach", "if", "then", "elseif", "endif", "while", "endwhile", "repeat", "fork", "again",
    "endfork", "split", "endsplit", "switch", "case", "endswitch", "partition", "state",
    // timing, gantt, layout and styling
    "robust", "concise", "clock", "binary", "lasts", "starts", "ends", "requires", "skinparam", "title", "header",
    "footer", "legend", "endlegend", "caption", "hide", "show", "scale", "direction",
  ],
);

const ARROW = /^(?:<<|<\|?|[*+#](?=[-.])|[ox](?=[-.]{2}))?(?:[-.=~]+(?:\[[^\]]*\]|(?:left|right|up|down|le|ri|do|l|r|u|d)(?=[-.]))?)+(?:\|>|>>|>|\\\\|\/\/|[*o+#x](?![\p{L}\p{N}_]))?/u;
const WORD = /^[\p{L}\p{N}_]+/u;
const STRING = /^"[^"]*"?/;

export const plantumlLanguage = StreamLanguage.define<State>({
  name: "plantuml",
  // Lets the editor's built-in toggle comment (⌘/) add and remove '.
  languageData: { commentTokens: { line: "'", block: { open: "/'", close: "'/" } } },
  startState: () => ({ inComment: false, inLabel: false, lineStarted: false }),
  copyState: (state) => ({ ...state }),
  token(stream, state) {
    if (stream.sol()) {
      state.inLabel = false;
      state.lineStarted = false;
    }
    if (state.inComment) {
      if (stream.skipTo("'/")) {
        stream.pos += 2;
        state.inComment = false;
      } else stream.skipToEnd();
      return "comment";
    }
    if (stream.eatSpace()) return null;
    if (state.inLabel) {
      stream.skipToEnd();
      return "label";
    }
    if (stream.match("/'")) {
      state.inComment = true;
      return "comment";
    }
    const atLineStart = !state.lineStarted;
    state.lineStarted = true;
    if (atLineStart && stream.peek() === "'") {
      stream.skipToEnd();
      return "comment";
    }
    if (atLineStart && stream.match(/^@(?:start|end)[a-z]+\b/i)) return "meta";
    if (atLineStart && stream.match(/^![a-z_]+/i)) return "meta";
    // `:User:` names a use case actor (the rest of the line stays code); `:step;` is an activity label to the end.
    if (atLineStart && stream.match(/^:[^:;]+:(?=\s|$)/)) return "label";
    if (atLineStart && stream.match(/^:.*$/)) return "label";
    if (stream.match(STRING)) return "label";
    if (stream.peek() === ":") {
      stream.next();
      state.inLabel = true;
      return null;
    }
    const arrow = stream.match(ARROW, false);
    if (arrow && typeof arrow !== "boolean" && arrow[0].length >= 2) {
      stream.pos += arrow[0].length;
      return "arrow";
    }
    const word = stream.match(WORD);
    if (word && typeof word !== "boolean") return KEYWORDS.has(word[0].toLowerCase()) ? "keyword" : null;
    stream.next();
    return null;
  },
  tokenTable,
});

export const plantumlHighlightStyle = HighlightStyle.define([
  { tag: tokenTable.keyword, color: "var(--dp-hl-keyword)" },
  { tag: tokenTable.label, color: "var(--dp-hl-string)" },
  { tag: tokenTable.arrow, color: "var(--dp-hl-operator)" },
  { tag: tokenTable.meta, color: "var(--dp-hl-type)" },
  { tag: tokenTable.comment, color: "var(--dp-hl-comment)", fontStyle: "italic" },
]);

export const plantumlHighlight: Extension = [plantumlLanguage, syntaxHighlighting(plantumlHighlightStyle)];
