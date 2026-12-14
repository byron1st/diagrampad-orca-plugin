import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { Tag, tags } from "@lezer/highlight";

// A line-based C&C highlighter, like plantumlHighlight.ts: it colors tokens and never validates them (the parser
// reports syntax errors), so a mistake on one line does not change the colors of the others.

export const tokenTable = {
  keyword: Tag.define(tags.keyword),
  string: Tag.define(tags.string),
  number: Tag.define(tags.number),
  operator: Tag.define(tags.operator),
  comment: Tag.define(tags.lineComment),
};

type State = {
  /** Inside a block comment. */
  inComment: boolean;
  /** Inside a """ string. */
  inTriple: boolean;
  /** Words since `role` on this line: 0 none, 1 name next, 2 direction next. */
  role: 0 | 1 | 2;
  /** `prop` seen on this line, so a `:` starts its type. */
  prop: boolean;
  /** The next word is a prop's value type. */
  propType: boolean;
};

const RESERVED = new Set(["component", "connector", "port", "role", "attach", "bind", "styles", "desc", "prop", "caption"]);
const DIRECTIONS = new Set(["initiator", "responder"]);
const VALUE_TYPES = new Set(["string", "number", "enum"]);
const WORD = /^[A-Za-z_][A-Za-z0-9_]*/;
const NUMBER = /^-?[0-9]+(?:\.[0-9]+)?/;
const OPERATOR = /^(?:\]->|--|->|-\[)/;

export const cncLanguage = StreamLanguage.define<State>({
  name: "cnc",
  // Lets the editor's built-in toggle comment (⌘/) add and remove //.
  languageData: { commentTokens: { line: "//", block: { open: "/*", close: "*/" } } },
  startState: () => ({ inComment: false, inTriple: false, role: 0, prop: false, propType: false }),
  copyState: (state) => ({ ...state }),
  token(stream, state) {
    if (stream.sol()) {
      state.role = 0;
      state.prop = false;
      state.propType = false;
    }
    if (state.inComment) {
      if (stream.skipTo("*/")) {
        stream.pos += 2;
        state.inComment = false;
      } else stream.skipToEnd();
      return "comment";
    }
    if (state.inTriple) {
      if (stream.skipTo('"""')) {
        stream.pos += 3;
        state.inTriple = false;
      } else stream.skipToEnd();
      return "string";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/*")) {
      state.inComment = true;
      return "comment";
    }
    if (stream.match('"""')) {
      state.inTriple = true;
      return "string";
    }
    if (stream.peek() === '"') {
      stream.next();
      while (!stream.eol()) {
        const c = stream.next();
        if (c === "\\") stream.next();
        else if (c === '"') break;
      }
      return "string";
    }
    if (stream.match(OPERATOR)) return "operator";
    const word = stream.match(WORD);
    if (word && typeof word !== "boolean") {
      const text = word[0];
      const role = state.role;
      state.role = role === 1 ? 2 : 0;
      const propType = state.propType;
      state.propType = false;
      if (RESERVED.has(text)) {
        state.role = text === "role" ? 1 : 0;
        if (text === "prop") state.prop = true;
        return "keyword";
      }
      if (role === 2 && DIRECTIONS.has(text)) return "keyword";
      if (propType && VALUE_TYPES.has(text)) return "keyword";
      return null;
    }
    if (stream.match(NUMBER)) return "number";
    if (stream.peek() === ":" && state.prop) {
      state.prop = false;
      state.propType = true;
    }
    stream.next();
    return null;
  },
  tokenTable,
});

export const cncHighlightStyle = HighlightStyle.define([
  { tag: tokenTable.keyword, color: "var(--dp-hl-keyword)" },
  { tag: tokenTable.string, color: "var(--dp-hl-string)" },
  { tag: tokenTable.number, color: "var(--dp-hl-literal)" },
  { tag: tokenTable.operator, color: "var(--dp-hl-operator)" },
  { tag: tokenTable.comment, color: "var(--dp-hl-comment)", fontStyle: "italic" },
]);

export const cncHighlight: Extension = [cncLanguage, syntaxHighlighting(cncHighlightStyle)];
