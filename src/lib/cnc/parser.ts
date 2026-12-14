import type {
  DirectionAst,
  FileAst,
  InstanceAst,
  Item,
  Literal,
  MultAst,
  Name,
  PropAst,
  PropTypeAst,
  Range,
  RawDiagnostic,
  Ref,
  StrLit,
  StylesAst,
  TypeAst,
} from "./ast";
import type { Token } from "./lexer";

const RESERVED = new Set(["component", "connector", "port", "role", "attach", "bind", "styles", "desc", "prop", "caption"]);
/** Nesting of component instances allowed (DSL 4). */
const MAX_INSTANCE_DEPTH = 64;
/** Blocks of every kind nested inside each other; keeps recursion bounded on hostile input. */
const MAX_BLOCK_DEPTH = 72;

class ParseError extends Error {
  constructor(readonly diag: RawDiagnostic) {
    super(diag.message);
  }
}

type Ctx = {
  /** At the top level, where type declarations live. */
  top: boolean;
  /** Directly inside a type's body, where a role must state its direction. */
  typeBody: boolean;
  /** Component instance bodies enclosing this point. */
  instances: number;
  /** Blocks of any kind enclosing this point. */
  blocks: number;
};

const isSym = (t: Token, s: string) => t.kind === "sym" && t.text === s;
const isWord = (t: Token, s: string) => t.kind === "ident" && t.text === s;
const rangeOf = (t: Token): Range => ({ start: t.start, end: t.end });

function describe(t: Token): string {
  if (t.kind === "eof") return "end of input";
  if (t.kind === "string" || t.kind === "triple") return "string";
  if (t.kind === "number") return `number ${t.text}`;
  return `'${t.text}'`;
}

/** Recursive descent over DSL 4. One error per statement: it is skipped and parsing resumes at the next statement or the block's `}`. */
export function parse(tokens: readonly Token[]): { file: FileAst; diagnostics: RawDiagnostic[] } {
  const diagnostics: RawDiagnostic[] = [];
  let pos = 0;
  let eofReported = false;

  // Connectors do not nest components, so one inside the deepest component is not another level; types are found by a pre-scan, as they may come later.
  const connectorTypes = new Set<string>();
  for (let i = 0; i + 1 < tokens.length; i++) if (isWord(tokens[i], "connector") && tokens[i + 1].kind === "ident") connectorTypes.add(tokens[i + 1].text);

  const peek = (k = 0): Token => tokens[Math.min(pos + k, tokens.length - 1)];
  const next = (): Token => {
    const t = peek();
    if (t.kind !== "eof") pos++;
    return t;
  };
  const endOfLast = () => tokens[Math.max(pos - 1, 0)].end;
  const report = (code: string, message: string, range: Range) =>
    diagnostics.push({ severity: "error", code, message, start: range.start, end: range.end });
  const fail = (t: Token, expected: string): never => {
    // A statement cut short by the end of input is the one diagnostic for it; the enclosing block adds none.
    if (t.kind === "eof") eofReported = true;
    throw new ParseError({
      severity: "error",
      code: "E_SYNTAX",
      message: `Unexpected ${describe(t)}; expected ${expected}.`,
      start: t.start,
      end: t.end,
    });
  };
  const expectSym = (s: string): Token => {
    const t = peek();
    if (!isSym(t, s)) fail(t, `'${s}'`);
    return next();
  };
  const reportEof = () => {
    if (eofReported) return;
    eofReported = true;
    report("E_SYNTAX", "Unexpected end of input; expected '}'.", rangeOf(peek()));
  };

  /** A name being declared; a reserved word is reported but kept so parsing goes on. */
  const declName = (what: string): Name => {
    const t = peek();
    if (t.kind !== "ident") fail(t, what);
    next();
    if (RESERVED.has(t.text)) report("E_RESERVED_NAME", `'${t.text}' is a reserved word and cannot be used as a name.`, rangeOf(t));
    return { text: t.text, range: rangeOf(t) };
  };
  /** A name being referred to; reserved words can never be declared, so they are plain syntax errors here. */
  const refName = (): Name => {
    const t = peek();
    if (t.kind !== "ident") fail(t, "an identifier");
    // A reference is never followed by `:`, so this is the next declaration (`attach A.p -- C.` then `B : T`); leave it for recovery.
    if (isSym(peek(1), ":")) fail(t, "an identifier");
    if (RESERVED.has(t.text)) {
      // Taken as this statement's own token (`X.port`, `bind caption ->`) unless it opens the next statement (`port q`).
      if (isSym(tokens[pos - 1], ".") || !startsStatement()) next();
      fail(t, "an identifier");
    }
    next();
    return { text: t.text, range: rangeOf(t) };
  };
  const anchorRef = (): Ref => {
    const owner = refName();
    expectSym(".");
    const anchor = refName();
    return { owner, anchor, range: { start: owner.range.start, end: anchor.range.end } };
  };
  const label = (): StrLit | null => {
    const t = peek();
    if (t.kind === "string") {
      next();
      return { value: String(t.value), range: rangeOf(t) };
    }
    if (t.kind === "triple") fail(t, "a one-line string");
    return null;
  };
  const literal = (): Literal => {
    const t = peek();
    if (t.kind === "string") {
      next();
      return { kind: "string", value: String(t.value), range: rangeOf(t) };
    }
    if (t.kind === "number") {
      next();
      return { kind: "number", value: Number(t.value), range: rangeOf(t) };
    }
    return fail(t, "a string or number");
  };

  /** Does a statement start here? Used to resynchronize after an error. */
  const startsStatement = (): boolean => {
    const t = peek();
    if (t.kind !== "ident") return false;
    const n1 = peek(1);
    // A keyword followed by a symbol other than `{` is a stray token of the statement being skipped (`bind caption ->`), not a new statement.
    if (RESERVED.has(t.text)) return n1.kind !== "sym" || n1.text === "{" || n1.text === ":";
    return isSym(n1, ":") || (isSym(n1, ".") && peek(2).kind === "ident" && isSym(peek(3), "-["));
  };
  const recover = (start: number, inBlock: boolean) => {
    let depth = 0;
    while (peek().kind !== "eof") {
      const t = peek();
      if (isSym(t, "{")) depth++;
      else if (isSym(t, "}")) {
        if (depth === 0 && inBlock) return;
        if (depth > 0) depth--;
      } else if (depth === 0 && pos > start && startsStatement()) return;
      pos++;
    }
  };
  /** Skips a `{ ... }` block without parsing it. */
  const skipBlock = () => {
    let depth = 0;
    while (peek().kind !== "eof") {
      const t = next();
      if (isSym(t, "{")) depth++;
      else if (isSym(t, "}") && --depth === 0) return;
    }
    reportEof();
  };

  /** `{ item* }`, at the open brace. */
  const block = (ctx: Ctx): Item[] | null => {
    const open = expectSym("{");
    if (ctx.blocks >= MAX_BLOCK_DEPTH) {
      report("E_MAX_DEPTH", "Blocks are nested too deeply.", rangeOf(open));
      pos--;
      skipBlock();
      return null;
    }
    return items(ctx, true).filter((it): it is Item => it.node !== "type");
  };
  const items = (ctx: Ctx, inBlock: boolean): (TypeAst | Item)[] => {
    const out: (TypeAst | Item)[] = [];
    for (;;) {
      const t = peek();
      if (inBlock && isSym(t, "}")) {
        next();
        break;
      }
      if (t.kind === "eof") {
        if (inBlock) reportEof();
        break;
      }
      const start = pos;
      try {
        const item = statement(ctx);
        if (item) out.push(item);
      } catch (e) {
        if (!(e instanceof ParseError)) throw e;
        diagnostics.push(e.diag);
        const first = tokens[start];
        if (first.kind === "ident" && isSym(tokens[start + 1], ":")) {
          out.push({ node: "poison", name: { text: first.text, range: rangeOf(first) } });
        }
        recover(start, inBlock);
      }
    }
    return out;
  };
  const optBlock = (ctx: Ctx): Item[] | null => (isSym(peek(), "{") ? block({ ...ctx, top: false, blocks: ctx.blocks + 1 }) : null);

  const typeDecl = (ctx: Ctx): TypeAst => {
    const kw = next();
    const name = declName("a type name");
    const lbl = label();
    const body = optBlock({ ...ctx, typeBody: true });
    return {
      node: "type",
      kind: kw.text === "component" ? "component" : "connector",
      name,
      label: lbl,
      body,
      head: rangeOf(kw),
      range: { start: kw.start, end: endOfLast() },
    };
  };

  const instance = (ctx: Ctx): Item | null => {
    const first = peek();
    const name = declName("a name");
    expectSym(":");
    const t = peek();
    if (t.kind !== "ident") fail(t, "a type name");
    next();
    const type: InstanceAst["type"] =
      t.text === "component"
        ? { kind: "component" }
        : t.text === "connector"
          ? { kind: "connector" }
          : { kind: "named", name: { text: t.text, range: rangeOf(t) } };
    const lbl = label();
    if (ctx.instances >= MAX_INSTANCE_DEPTH && type.kind !== "connector" && !(type.kind === "named" && connectorTypes.has(type.name.text))) {
      report("E_MAX_DEPTH", `Components are nested more than ${MAX_INSTANCE_DEPTH} levels deep.`, name.range);
      if (isSym(peek(), "{")) skipBlock();
      return null;
    }
    const body = optBlock({ ...ctx, typeBody: false, instances: ctx.instances + 1 });
    return { node: "instance", name, type, label: lbl, body, head: rangeOf(first), range: { start: first.start, end: endOfLast() } };
  };

  const propType = (): PropTypeAst => {
    const t = peek();
    if (isWord(t, "string") || isWord(t, "number")) {
      next();
      return { kind: t.text as "string" | "number", range: rangeOf(t) };
    }
    if (!isWord(t, "enum")) return fail(t, "'string', 'number' or 'enum'");
    next();
    expectSym("(");
    const members: Literal[] = [];
    if (!isSym(peek(), ")")) {
      members.push(literal());
      while (isSym(peek(), ",")) {
        next();
        members.push(literal());
      }
    }
    expectSym(")");
    return { kind: "enum", range: { start: t.start, end: endOfLast() }, members };
  };
  const prop = (): PropAst => {
    const kw = next();
    const kt = peek();
    let key: Name;
    if (kt.kind === "string") {
      next();
      key = { text: String(kt.value), range: rangeOf(kt) };
    } else key = declName("a property name");
    let type: PropTypeAst | null = null;
    let value: Literal | null = null;
    if (isSym(peek(), ":")) {
      next();
      type = propType();
      if (isSym(peek(), "=")) {
        next();
        value = literal();
      }
    } else if (isSym(peek(), "=")) {
      next();
      value = literal();
    } else fail(peek(), "':' or '='");
    return { node: "prop", key, type, value, head: rangeOf(kw), range: { start: kw.start, end: endOfLast() } };
  };

  const styles = (): StylesAst => {
    const kw = next();
    expectSym("{");
    const entries: StylesAst["entries"] = [];
    for (;;) {
      const t = peek();
      if (isSym(t, "}")) {
        next();
        break;
      }
      if (t.kind === "eof") {
        reportEof();
        break;
      }
      const start = pos;
      try {
        if (t.kind !== "ident") fail(t, "a style name");
        next();
        expectSym(":");
        const v = peek();
        if (v.kind === "ident") {
          next();
          entries.push({ key: { text: t.text, range: rangeOf(t) }, value: { kind: "string", value: v.text, range: rangeOf(v) } });
        } else entries.push({ key: { text: t.text, range: rangeOf(t) }, value: literal() });
      } catch (e) {
        if (!(e instanceof ParseError)) throw e;
        diagnostics.push(e.diag);
        // Resume at the next `name :` entry or the closing brace.
        while (peek().kind !== "eof" && !isSym(peek(), "}") && (pos === start || !(peek().kind === "ident" && isSym(peek(1), ":")))) pos++;
      }
    }
    return { node: "styles", entries, head: rangeOf(kw), range: { start: kw.start, end: endOfLast() } };
  };

  const mult = (): MultAst => {
    const open = expectSym("[");
    const int = (): number => {
      const t = peek();
      if (t.kind !== "number" || !/^[0-9]+$/.test(t.text)) fail(t, "a non-negative integer");
      next();
      return Number(t.value);
    };
    let min = 0;
    let max: number | null = null;
    if (isSym(peek(), "*")) next();
    else {
      min = int();
      max = min;
      if (isSym(peek(), "..")) {
        next();
        if (isSym(peek(), "*")) {
          next();
          max = null;
        } else max = int();
      }
    }
    expectSym("]");
    return { min, max, range: { start: open.start, end: endOfLast() } };
  };

  const anchorDecl = (ctx: Ctx, isRole: boolean): Item => {
    const kw = next();
    const name = declName(isRole ? "a role name" : "a port name");
    let direction: DirectionAst | null = null;
    let m: MultAst | null = null;
    if (isRole) {
      const d = peek();
      if (isWord(d, "initiator") || isWord(d, "responder")) {
        next();
        direction = { value: d.text as "initiator" | "responder", range: rangeOf(d) };
      }
      if (isSym(peek(), "[")) m = mult();
    }
    const lbl = label();
    const body = optBlock({ ...ctx, typeBody: false });
    const common = { name, label: lbl, body, head: rangeOf(kw), range: { start: kw.start, end: endOfLast() } };
    if (!isRole) return { node: "port", ...common };
    if (!direction && ctx.typeBody) report("E_ROLE_DIR_MISSING", `Role '${name.text}' needs a direction (initiator or responder).`, name.range);
    return { node: "role", direction, mult: m, ...common };
  };

  const attach = (): Item => {
    const kw = next();
    const ports = [anchorRef()];
    while (isSym(peek(), ",")) {
      next();
      ports.push(anchorRef());
    }
    expectSym("--");
    const role = anchorRef();
    return { node: "attach", ports, role, head: rangeOf(kw), range: { start: kw.start, end: endOfLast() } };
  };

  const bind = (): Item => {
    const kw = next();
    const port = refName();
    expectSym("->");
    const target = anchorRef();
    return { node: "bind", port, target, head: rangeOf(kw), range: { start: kw.start, end: endOfLast() } };
  };

  const inline = (ctx: Ctx): Item => {
    const first = peek();
    const from = anchorRef();
    expectSym("-[");
    const name = declName("a connector name");
    let type: Name | null = null;
    if (isSym(peek(), ":")) {
      next();
      type = refName();
    }
    const lbl = label();
    let roles: [Name, Name] | null = null;
    if (isSym(peek(), "(")) {
      next();
      const r1 = declName("a role name");
      expectSym(",");
      const r2 = declName("a role name");
      expectSym(")");
      roles = [r1, r2];
    }
    expectSym("]->");
    const to = anchorRef();
    const body = optBlock({ ...ctx, typeBody: false });
    return { node: "inline", from, name, type, label: lbl, roles, to, body, head: rangeOf(first), range: { start: first.start, end: endOfLast() } };
  };

  /** A type declaration where none is allowed: report it and step over it. */
  const nestedType = (): null => {
    const kw = next();
    report("E_NESTED_TYPE", `'${kw.text}' declarations are only allowed at the top level.`, rangeOf(kw));
    if (peek().kind === "ident") next();
    if (peek().kind === "string") next();
    if (isSym(peek(), "{")) skipBlock();
    return null;
  };

  const statement = (ctx: Ctx): TypeAst | Item | null => {
    const t = peek();
    if (t.kind === "ident") {
      const n1 = peek(1);
      if (isSym(n1, ":")) return instance(ctx);
      if (RESERVED.has(t.text)) {
        if (t.text === "component" || t.text === "connector") return ctx.top ? typeDecl(ctx) : nestedType();
        if (t.text === "attach") return attach();
        if (!ctx.top) {
          const kw = t.text;
          if (kw === "desc") {
            next();
            const v = peek();
            if (v.kind !== "string" && v.kind !== "triple") fail(v, "a string");
            next();
            return { node: "desc", text: String(v.value), head: rangeOf(t), range: { start: t.start, end: v.end } };
          }
          if (kw === "caption") {
            next();
            const v = peek();
            if (v.kind !== "string") fail(v, "a one-line string");
            next();
            return {
              node: "caption",
              text: { value: String(v.value), range: rangeOf(v) },
              head: rangeOf(t),
              range: { start: t.start, end: v.end },
            };
          }
          if (kw === "styles") return styles();
          if (kw === "prop") return prop();
          if (kw === "port") return anchorDecl(ctx, false);
          if (kw === "role") return anchorDecl(ctx, true);
          if (kw === "bind") return bind();
        }
        return fail(t, ctx.top ? "a type or instance declaration" : "a statement");
      }
      if (isSym(n1, ".")) return inline(ctx);
      return fail(t, "a statement");
    }
    return fail(t, ctx.top ? "a declaration" : "a statement");
  };

  const file: FileAst = { items: items({ top: true, typeBody: false, instances: 0, blocks: 0 }, false) };
  return { file, diagnostics };
}
