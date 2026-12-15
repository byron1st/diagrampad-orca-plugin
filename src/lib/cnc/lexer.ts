import type { RawDiagnostic } from "./ast";

export type Token = {
  kind: "ident" | "string" | "triple" | "number" | "sym" | "eof";
  /** The source text of the token; the symbol itself for `sym`. */
  text: string;
  /** Cooked content for strings (escapes resolved, triple quotes cleaned), the numeric value for numbers, else `text`. */
  value: string | number;
  start: number;
  end: number;
};

const ESCAPES: Readonly<Record<string, string>> = { '"': '"', "\\": "\\", "'": "'", "/": "/", n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };
const SINGLE_SYMBOLS = new Set(["{", "}", ".", ":", "=", ",", "(", ")", "[", "]", "*"]);
const IDENT = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUMBER = /-?[0-9]+(?:\.[0-9]+)?/y;

const isLineBreak = (c: string | undefined) => c === "\n" || c === "\r";
const isWhitespace = (c: string) => c === " " || c === "\t" || c === "\r" || c === "\n" || c === "\uFEFF";

function matchAt(re: RegExp, src: string, at: number): string | null {
  re.lastIndex = at;
  const m = re.exec(src);
  return m ? m[0] : null;
}

/** DSL 3: the four steps that turn a raw `"""` body into text. */
export function cleanTriple(raw: string): string {
  let text = raw.replace(/\r\n?/g, "\n");
  if (text.startsWith("\n")) text = text.slice(1);
  const lines = text.split("\n");
  if (/^[ \t]*$/.test(lines[lines.length - 1])) lines.pop();
  let indent: string | null = null;
  for (const line of lines) {
    if (/^[ \t]*$/.test(line)) continue;
    const lead = /^[ \t]*/.exec(line)![0];
    if (indent === null) indent = lead;
    else {
      let k = 0;
      while (k < indent.length && k < lead.length && indent[k] === lead[k]) k++;
      indent = indent.slice(0, k);
    }
  }
  const cut = indent?.length ?? 0;
  return lines.map((line) => (/^[ \t]*$/.test(line) ? "" : line.slice(cut))).join("\n");
}

/** Splits source into tokens. Lexical problems are reported and skipped, so the parser never sees them. */
export function lex(src: string): { tokens: Token[]; diagnostics: RawDiagnostic[] } {
  const tokens: Token[] = [];
  const diagnostics: RawDiagnostic[] = [];
  const n = src.length;
  const error = (code: string, message: string, start: number, end: number) =>
    diagnostics.push({ severity: "error", code, message, start, end });
  const push = (kind: Token["kind"], start: number, end: number, value?: string | number) => {
    const text = src.slice(start, end);
    tokens.push({ kind, text, value: value ?? text, start, end });
  };

  /** Resolves escapes in [from, to); an unsupported one is reported and kept as written. */
  const cook = (from: number, to: number): string => {
    let out = "";
    for (let j = from; j < to; j++) {
      const c = src[j];
      if (c !== "\\" || j + 1 >= to) {
        out += c;
        continue;
      }
      const mapped = ESCAPES[src[j + 1]];
      if (mapped === undefined) {
        error("E_BAD_ESCAPE", `Unsupported escape '\\${src[j + 1]}'.`, j, j + 2);
        out += c + src[j + 1];
      } else out += mapped;
      j++;
    }
    return out;
  };

  let i = 0;
  while (i < n) {
    const c = src[i];
    if (isWhitespace(c)) {
      i++;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < n && !isLineBreak(src[i])) i++;
    } else if (c === "/" && src[i + 1] === "*") {
      const close = src.indexOf("*/", i + 2);
      if (close < 0) {
        error("E_UNTERMINATED_COMMENT", "Unterminated block comment.", i, i + 2);
        i = n;
      } else i = close + 2;
    } else if (c === '"' && src.startsWith('"""', i)) {
      const close = src.indexOf('"""', i + 3);
      let contentEnd = close;
      let end = close + 3;
      if (close < 0) {
        // An unclosed block ends before the next `}` (or the input's end), so the outer block still closes.
        const brace = src.indexOf("}", i + 3);
        contentEnd = end = brace < 0 ? n : brace;
        error("E_UNTERMINATED_STRING", "Unterminated multi-line string.", i, i + 3);
      }
      push("triple", i, end, cleanTriple(src.slice(i + 3, contentEnd)));
      i = end;
    } else if (c === '"') {
      let j = i + 1;
      let brace = -1;
      let closed = false;
      while (j < n && !isLineBreak(src[j])) {
        if (src[j] === '"') {
          closed = true;
          break;
        }
        if (src[j] === "}" && brace < 0) brace = j;
        j += src[j] === "\\" && j + 1 < n && !isLineBreak(src[j + 1]) ? 2 : 1;
      }
      let end = j + 1;
      let contentEnd = j;
      if (!closed) {
        // Ends at the line's end or just before the first `}` on it, whichever comes first.
        contentEnd = end = brace >= 0 ? brace : j;
        error("E_UNTERMINATED_STRING", "Unterminated string.", i, Math.max(end, i + 1));
      }
      push("string", i, end, cook(i + 1, contentEnd));
      i = end;
    } else if (c === "-" && (src[i + 1] === "-" || src[i + 1] === ">" || src[i + 1] === "[")) {
      push("sym", i, i + 2);
      i += 2;
    } else if (c === "]" && src.startsWith("]->", i)) {
      push("sym", i, i + 3);
      i += 3;
    } else if (c === "." && src[i + 1] === ".") {
      push("sym", i, i + 2);
      i += 2;
    } else if (SINGLE_SYMBOLS.has(c)) {
      push("sym", i, i + 1);
      i++;
    } else {
      const ident = matchAt(IDENT, src, i);
      const num = ident ? null : matchAt(NUMBER, src, i);
      if (ident) {
        push("ident", i, i + ident.length);
        i += ident.length;
      } else if (num) {
        push("number", i, i + num.length, Number(num));
        i += num.length;
      } else {
        const len = (src.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
        error("E_UNKNOWN_CHAR", `Unexpected character '${src.slice(i, i + len)}'.`, i, i + len);
        i += len;
      }
    }
  }
  tokens.push({ kind: "eof", text: "", value: "", start: n, end: n });
  return { tokens, diagnostics };
}
