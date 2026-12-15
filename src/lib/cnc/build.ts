import type {
  AttachAst,
  BindAst,
  FileAst,
  InlineAst,
  InstanceAst,
  Item,
  Literal,
  MultAst,
  Name,
  PortAst,
  PropAst,
  PropTypeAst,
  Range,
  RawDiagnostic,
  Ref,
  RoleAst,
  StylesAst,
  TypeAst,
} from "./ast";
import type {
  CncAttachment,
  CncBinding,
  CncComponent,
  CncConnector,
  CncDirection,
  CncModel,
  CncMultiplicity,
  CncNode,
  CncPort,
  CncProp,
  CncRole,
  CncStyle,
  CncValue,
} from "./model";

type PropType =
  | { kind: "string" }
  | { kind: "number" }
  | { kind: "enum"; members: CncValue[] }
  /** A declaration that was already reported as invalid; it accepts any value so one mistake is reported once. */
  | { kind: "open" };

type MutableStyle = { -readonly [K in keyof CncStyle]: CncStyle[K] };

const DEFAULT_MULT: CncMultiplicity = { min: 0, max: 1 };
const OPEN: PropType = { kind: "open" };

const COLOR_NAMES = new Set(
  (
    "transparent currentcolor aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown " +
    "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray " +
    "darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue " +
    "darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite " +
    "forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory " +
    "khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen " +
    "lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime " +
    "limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue " +
    "mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive " +
    "olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum " +
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue " +
    "slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke " +
    "yellow yellowgreen"
  ).split(" "),
);
// Unambiguous alternatives (`1`, `1.`, `1.5`, `.5`): `\d+\.?\d*` backtracks quadratically on a long digit run.
const NUM = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
const NUM_OR_PCT = `${NUM}%?`;
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// Comma form only. Components are not range-checked: CSS clamps them.
const RGB_COLOR = new RegExp(`^rgba?\\(\\s*${NUM_OR_PCT}\\s*,\\s*${NUM_OR_PCT}\\s*,\\s*${NUM_OR_PCT}\\s*(?:,\\s*${NUM_OR_PCT}\\s*)?\\)$`, "i");
const HSL_COLOR = new RegExp(`^hsla?\\(\\s*${NUM}(?:deg)?\\s*,\\s*${NUM}%\\s*,\\s*${NUM}%\\s*(?:,\\s*${NUM_OR_PCT}\\s*)?\\)$`, "i");

function isCssColor(text: string): boolean {
  const s = text.trim();
  return HEX_COLOR.test(s) || RGB_COLOR.test(s) || HSL_COLOR.test(s) || COLOR_NAMES.has(s.toLowerCase());
}

/** Replaces `{key}` with the prop value, `{{` and `}}` with literal braces; keys without a value stay as written and are added to `missing`. */
function substitute(template: string, values: ReadonlyMap<string, CncValue>, missing: Set<string>): string {
  let out = "";
  // Next `}` and `{` after the current position, searched again only once passed, so the whole scan is linear (-1: none left).
  let close = 0;
  let open = 0;
  for (let i = 0; i < template.length; i++) {
    const c = template[i];
    if ((c === "{" || c === "}") && template[i + 1] === c) {
      out += c;
      i++;
      continue;
    }
    if (c === "{") {
      if (close !== -1 && close <= i) close = template.indexOf("}", i + 1);
      if (open !== -1 && open <= i) open = template.indexOf("{", i + 1);
      if (close > i + 1 && (open === -1 || open > close)) {
        const key = template.slice(i + 1, close);
        const v = values.get(key);
        if (v === undefined) {
          missing.add(key);
          out += `{${key}}`;
        } else out += String(v);
        i = close;
        continue;
      }
    }
    out += c;
  }
  return out;
}

class PropTable {
  readonly specs = new Map<string, PropType>();
  readonly values = new Map<string, CncValue>();

  clone(): PropTable {
    const copy = new PropTable();
    for (const [k, v] of this.specs) copy.specs.set(k, v);
    for (const [k, v] of this.values) copy.values.set(k, v);
    return copy;
  }

  /** Type side: `prop` declares the schema (and the default). */
  declare(b: Builder, ast: PropAst): void {
    const key = ast.key.text;
    if (this.specs.has(key)) {
      b.error("E_DUP_NAME", `Prop '${key}' is already declared.`, ast.key.range);
      return;
    }
    let type: PropType;
    if (!ast.type) type = { kind: ast.value?.kind === "number" ? "number" : "string" };
    else if (ast.type.kind === "enum") type = b.enumType(ast.type);
    else type = { kind: ast.type.kind };
    this.specs.set(key, type);
    if (ast.value && b.checkValue(type, ast.value)) this.values.set(key, ast.value.value);
  }

  /** Instance side: `prop key = value` sets a declared prop or adds an ad-hoc one. */
  set(b: Builder, ast: PropAst): void {
    if (ast.type) {
      b.error("E_PROP_DECL_IN_INSTANCE", `Prop '${ast.key.text}' cannot be declared with a type here; assign a value instead.`, ast.key.range);
      return;
    }
    const value = ast.value;
    if (!value) return;
    const spec = this.specs.get(ast.key.text);
    if (spec && !b.checkValue(spec, value)) return;
    this.values.set(ast.key.text, value.value);
  }

  /** Declared props first (schema order), then ad-hoc ones; props without a value are left out. */
  resolved(): CncProp[] {
    const out: CncProp[] = [];
    for (const key of this.specs.keys()) {
      const value = this.values.get(key);
      if (value !== undefined) out.push({ key, value });
    }
    for (const [key, value] of this.values) if (!this.specs.has(key)) out.push({ key, value });
    return out;
  }
}

type Anchor = {
  name: string;
  label: string | null;
  desc: string | null;
  props: PropTable;
  /** Roles only. Null on a port, and on a type role whose direction was missing (already reported). */
  direction: CncDirection | null;
  mult: CncMultiplicity;
  /** Came from the type and has not been redeclared by the instance. */
  inherited: boolean;
  count: number;
};

type TypeEntity = {
  kind: "component" | "connector";
  name: string;
  label: string | null;
  desc: string | null;
  caption: string | null;
  styles: MutableStyle;
  props: PropTable;
  anchors: Map<string, Anchor>;
};

type Work =
  | { node: "attach"; ast: AttachAst }
  | { node: "bind"; ast: BindAst }
  | { node: "inline"; ast: InlineAst; conn: Inst };

type Scope = {
  owner: Inst | null;
  byName: Map<string, Inst>;
  /** Children that go into the model, in source order. */
  order: Inst[];
  work: Work[];
  attachments: CncAttachment[];
  bindings: CncBinding[];
};

type Inst = {
  kind: "component" | "connector";
  id: string;
  name: string;
  nameRange: Range;
  label: string | null;
  type: TypeEntity | null;
  inline: boolean;
  /** Its declaration was broken (already reported); references to it stay quiet. */
  poisoned: boolean;
  desc: string | null;
  caption: string | null;
  props: PropTable;
  anchors: Map<string, Anchor>;
  scope: Scope;
  /** Inline connectors: the roles the left and right ports attach to. */
  left: Anchor | null;
  right: Anchor | null;
};

type Resolved = { inst: Inst; anchor: Anchor };

const newScope = (owner: Inst | null): Scope => ({ owner, byName: new Map(), order: [], work: [], attachments: [], bindings: [] });
const newAnchor = (name: string, over: Partial<Anchor> = {}): Anchor => ({
  name,
  label: null,
  desc: null,
  props: new PropTable(),
  direction: null,
  mult: DEFAULT_MULT,
  inherited: false,
  count: 0,
  ...over,
});
const sameMult = (a: CncMultiplicity, b: CncMultiplicity) => a.min === b.min && a.max === b.max;
const joinRange = (a: Range, b: Range): Range => ({ start: a.start, end: b.end });

/** Name registration, type and reference resolution, and every model-level check of DSL 5, 6 and 8. */
class Builder {
  readonly diagnostics: RawDiagnostic[] = [];
  private readonly types = new Map<string, TypeEntity>();
  /** Every instance name anywhere, to tell "wrong scope" from "unknown". */
  private readonly allNames = new Set<string>();
  /** Attachment and binding keys seen, to merge duplicates. */
  private readonly links = new Set<string>();
  private readonly root = newScope(null);

  error(code: string, message: string, range: Range): void {
    this.diagnostics.push({ severity: "error", code, message, start: range.start, end: range.end });
  }
  private warn(code: string, message: string, range: Range): void {
    this.diagnostics.push({ severity: "warning", code, message, start: range.start, end: range.end });
  }
  private notAllowed(item: Item & { head: Range }, where: string): void {
    this.error("E_ELEMENT_KIND", `'${item.node}' is not allowed ${where}.`, item.head);
  }

  build(file: FileAst): CncModel {
    for (const it of file.items) if (it.node === "type") this.collectType(it);
    for (const it of file.items) {
      if (it.node === "type") continue;
      this.declareStatement(this.root, it, "at the top level");
    }
    this.resolveScope(this.root);
    return { children: this.root.order.map(toNode), attachments: this.root.attachments };
  }

  // ---- values -------------------------------------------------------------

  enumType(ast: Extract<PropTypeAst, { kind: "enum" }>): PropType {
    const members = ast.members;
    if (members.length === 0) {
      this.error("E_ENUM_INVALID", "An enum needs at least one member.", ast.range);
      return OPEN;
    }
    const seen = new Set<CncValue>();
    for (const m of members) {
      let problem: string | null = null;
      if (m.kind !== members[0].kind) problem = "Enum members must be all strings or all integers.";
      else if (m.kind === "number" && !Number.isInteger(m.value)) problem = `Enum member ${m.value} is not an integer.`;
      else if (seen.has(m.value)) problem = `Enum member ${JSON.stringify(m.value)} is listed twice.`;
      if (problem) {
        this.error("E_ENUM_INVALID", problem, m.range);
        return OPEN;
      }
      seen.add(m.value);
    }
    return { kind: "enum", members: members.map((m) => m.value) };
  }

  checkValue(type: PropType, lit: Literal): boolean {
    if (type.kind === "open") return true;
    if (type.kind === "enum") {
      if (type.members.includes(lit.value)) return true;
      this.error("E_ENUM_VALUE", `${JSON.stringify(lit.value)} is not one of ${type.members.map((m) => JSON.stringify(m)).join(", ")}.`, lit.range);
      return false;
    }
    if (lit.kind === type.kind) return true;
    this.error("E_PROP_TYPE", `Expected a ${type.kind} value.`, lit.range);
    return false;
  }

  private applyStyles(into: MutableStyle, ast: StylesAst): void {
    for (const { key, value } of ast.entries) {
      const bad = () => this.warn("W_INVALID_STYLE_VALUE", `Invalid value for style '${key.text}'; it is ignored.`, value.range);
      if (key.text === "fill" || key.text === "stroke") {
        if (value.kind === "string" && isCssColor(value.value)) into[key.text] = value.value.trim();
        else bad();
      } else if (key.text === "strokeWidth") {
        if (value.kind === "number") into.strokeWidth = value.value;
        else bad();
      } else if (key.text === "dash") {
        if (value.kind === "string" && (value.value === "solid" || value.value === "dashed" || value.value === "dotted")) into.dash = value.value;
        else bad();
      } else this.warn("W_UNKNOWN_STYLE_PROP", `Unknown style '${key.text}'; it is ignored.`, key.range);
    }
  }

  private mult(m: MultAst | null): CncMultiplicity {
    if (!m) return DEFAULT_MULT;
    if (m.max === 0 || (m.max !== null && m.min > m.max)) {
      this.error("E_MULT_INVALID", "A multiplicity needs a lower bound not above its upper bound, and an upper bound above 0.", m.range);
      return { min: 0, max: null };
    }
    return { min: m.min, max: m.max };
  }

  // ---- types --------------------------------------------------------------

  private collectType(ast: TypeAst): void {
    if (this.types.has(ast.name.text)) {
      this.error("E_DUP_NAME", `Type '${ast.name.text}' is already declared.`, ast.name.range);
      return;
    }
    const t: TypeEntity = {
      kind: ast.kind,
      name: ast.name.text,
      label: ast.label?.value ?? null,
      desc: null,
      caption: null,
      styles: {},
      props: new PropTable(),
      anchors: new Map(),
    };
    this.types.set(t.name, t);
    const where = `in a ${t.kind} type`;
    const descs: string[] = [];
    for (const it of ast.body ?? []) {
      if (it.node === "desc") descs.push(it.text);
      else if (it.node === "caption") t.caption = it.text.value;
      else if (it.node === "styles") this.applyStyles(t.styles, it);
      else if (it.node === "prop") t.props.declare(this, it);
      else if (it.node === "port" && t.kind === "component") this.declareTypeAnchor(t, it);
      else if (it.node === "role" && t.kind === "connector") this.declareTypeAnchor(t, it);
      else if (it.node !== "poison") this.notAllowed(it, where);
    }
    if (descs.length) t.desc = descs.join("\n");
  }

  private declareTypeAnchor(t: TypeEntity, ast: PortAst | RoleAst): void {
    if (t.anchors.has(ast.name.text)) {
      this.error("E_DUP_NAME", `${ast.node === "port" ? "Port" : "Role"} '${ast.name.text}' is already declared in '${t.name}'.`, ast.name.range);
      return;
    }
    const a = newAnchor(ast.name.text, { label: ast.label?.value ?? null, inherited: true });
    if (ast.node === "role") {
      a.direction = ast.direction?.value ?? null;
      a.mult = this.mult(ast.mult);
    }
    a.desc = this.anchorBody(ast.body, a, true, `in a ${ast.node} of a type`);
    t.anchors.set(a.name, a);
  }

  /** Reads a port or role body (`desc` and `prop`); returns the joined `desc`, or null when there is none. */
  private anchorBody(body: Item[] | null, a: Anchor, declare: boolean, where: string): string | null {
    const descs: string[] = [];
    for (const it of body ?? []) {
      if (it.node === "desc") descs.push(it.text);
      else if (it.node === "prop" && declare) a.props.declare(this, it);
      else if (it.node === "prop") a.props.set(this, it);
      else if (it.node !== "poison") this.notAllowed(it, where);
    }
    return descs.length ? descs.join("\n") : null;
  }

  // ---- instances ----------------------------------------------------------

  private newInst(scope: Scope, name: Name, kind: Inst["kind"], type: TypeEntity | null, label: string | null, inline: boolean): Inst {
    const inst: Inst = {
      kind,
      id: scope.owner ? `${scope.owner.id}/${name.text}` : name.text,
      name: name.text,
      nameRange: name.range,
      label,
      type,
      inline,
      poisoned: false,
      desc: null,
      caption: null,
      props: type ? type.props.clone() : new PropTable(),
      anchors: new Map(),
      scope: newScope(null),
      left: null,
      right: null,
    };
    inst.scope.owner = inst;
    for (const [k, a] of type?.anchors ?? []) inst.anchors.set(k, { ...a, props: a.props.clone(), inherited: true, count: 0 });
    return inst;
  }

  /** Adds the name to the scope; false (and an error) when the scope already has it. */
  private register(scope: Scope, inst: Inst): boolean {
    if (scope.byName.has(inst.name)) {
      this.error("E_DUP_NAME", `'${inst.name}' is already declared in this scope.`, inst.nameRange);
      return false;
    }
    scope.byName.set(inst.name, inst);
    this.allNames.add(inst.name);
    return true;
  }

  private declareStatement(scope: Scope, it: Item, where: string): void {
    if (it.node === "instance") this.declareInstance(scope, it);
    else if (it.node === "inline") this.declareInline(scope, it);
    else if (it.node === "attach") scope.work.push({ node: "attach", ast: it });
    else if (it.node === "bind") scope.work.push({ node: "bind", ast: it });
    else if (it.node === "poison") {
      const ghost = this.newInst(scope, it.name, "component", null, null, false);
      ghost.poisoned = true;
      this.register(scope, ghost);
    } else this.notAllowed(it, where);
  }

  private declareInstance(scope: Scope, ast: InstanceAst): void {
    let type: TypeEntity | null = null;
    let kind: Inst["kind"] | null;
    if (ast.type.kind === "named") {
      type = this.types.get(ast.type.name.text) ?? null;
      if (!type) this.error("E_UNKNOWN_TYPE", `Unknown type '${ast.type.name.text}'.`, ast.type.name.range);
      kind = type?.kind ?? null;
    } else kind = ast.type.kind;
    const inst = this.newInst(scope, ast.name, kind ?? "component", type, ast.label?.value ?? null, false);
    if (!this.register(scope, inst)) return;
    if (!kind) {
      inst.poisoned = true;
      return;
    }
    scope.order.push(inst);
    const comp = kind === "component";
    const where = `in a ${kind} instance`;
    const descs: string[] = [];
    let caption: { text: string; range: Range } | null = null;
    for (const it of ast.body ?? []) {
      if (it.node === "desc") descs.push(it.text);
      else if (it.node === "caption") caption = { text: it.text.value, range: it.text.range };
      else if (it.node === "prop") inst.props.set(this, it);
      else if (it.node === "port" && comp) this.declareInstanceAnchor(inst, it);
      else if (it.node === "role" && !comp) this.declareInstanceAnchor(inst, it);
      else if (comp && (it.node === "instance" || it.node === "inline" || it.node === "attach" || it.node === "bind" || it.node === "poison")) {
        this.declareStatement(inst.scope, it, where);
      } else if (it.node !== "poison") this.notAllowed(it, where);
    }
    inst.desc = descs.length ? descs.join("\n") : (type?.desc ?? null);
    this.finishCaption(inst, caption);
  }

  /** Substitutes the caption once the props are final; the warning sits at the instance's own caption, or at its name when inherited. */
  private finishCaption(inst: Inst, own: { text: string; range: Range } | null): void {
    const template = own?.text ?? inst.type?.caption ?? null;
    if (template === null) return;
    const missing = new Set<string>();
    inst.caption = substitute(template, inst.props.values, missing);
    for (const key of missing) {
      this.warn("W_CAPTION_PROP", `Caption refers to '{${key}}', which has no value.`, own ? own.range : inst.nameRange);
    }
  }

  private declareInstanceAnchor(inst: Inst, ast: PortAst | RoleAst): void {
    const isRole = ast.node === "role";
    const kindName = isRole ? "Role" : "Port";
    const old = inst.anchors.get(ast.name.text);
    if (old && !old.inherited) {
      this.error("E_DUP_NAME", `${kindName} '${ast.name.text}' is already declared in '${inst.name}'.`, ast.name.range);
      return;
    }
    const mult = ast.node === "role" ? (ast.mult ? this.mult(ast.mult) : null) : null;
    const where = `in a ${ast.node} of an instance`;
    if (old) {
      // Override: label and desc are replaced when given, props merge, direction and multiplicity must agree with the type.
      old.inherited = false;
      if (ast.label) old.label = ast.label.value;
      old.desc = this.anchorBody(ast.body, old, false, where) ?? old.desc;
      if (ast.node === "role") {
        const dirClash = ast.direction !== null && old.direction !== null && ast.direction.value !== old.direction;
        const multClash = ast.mult !== null && mult !== null && !sameMult(mult, old.mult);
        if (dirClash || multClash) {
          this.error("E_ROLE_OVERRIDE", `Role '${ast.name.text}' changes the ${dirClash ? "direction" : "multiplicity"} that its type fixes.`, inst.nameRange);
        }
      }
      return;
    }
    const a = newAnchor(ast.name.text, { label: ast.label?.value ?? null });
    if (ast.node === "role") {
      if (!ast.direction) this.error("E_ROLE_DIR_MISSING", `Role '${ast.name.text}' needs a direction (initiator or responder).`, ast.name.range);
      a.direction = ast.direction?.value ?? null;
      a.mult = mult ?? DEFAULT_MULT;
    }
    a.desc = this.anchorBody(ast.body, a, false, where);
    inst.anchors.set(a.name, a);
  }

  private declareInline(scope: Scope, ast: InlineAst): void {
    let type: TypeEntity | null = null;
    let broken = false;
    if (ast.type) {
      type = this.types.get(ast.type.text) ?? null;
      if (!type) {
        this.error("E_UNKNOWN_TYPE", `Unknown type '${ast.type.text}'.`, ast.type.range);
        broken = true;
      } else if (type.kind !== "connector") {
        this.error("E_ELEMENT_KIND", `'${type.name}' is a component type; an inline connector needs a connector type.`, ast.type.range);
        type = null;
        broken = true;
      }
    }
    const inst = this.newInst(scope, ast.name, "connector", type, ast.label?.value ?? null, true);
    if (!this.register(scope, inst)) return;
    if (!broken && type && ast.type) broken = !this.pairRoles(inst, type, ast, ast.type.range);
    else if (!broken && !type) {
      const [n1, n2] = ast.roles ? [ast.roles[0].text, ast.roles[1].text] : ["a", "b"];
      if (n1 === n2) {
        this.error("E_DUP_NAME", `Role '${n2}' is declared twice.`, ast.roles![1].range);
        broken = true;
      } else {
        inst.left = newAnchor(n1, { direction: "initiator" });
        inst.right = newAnchor(n2, { direction: "responder" });
        inst.anchors.set(n1, inst.left);
        inst.anchors.set(n2, inst.right);
      }
    }
    const descs: string[] = [];
    let caption: { text: string; range: Range } | null = null;
    for (const it of ast.body ?? []) {
      if (it.node === "desc") descs.push(it.text);
      else if (it.node === "caption") caption = { text: it.text.value, range: it.text.range };
      else if (it.node === "prop") inst.props.set(this, it);
      else if (it.node !== "poison") this.notAllowed(it, "in an inline connector block");
    }
    inst.desc = descs.length ? descs.join("\n") : (type?.desc ?? null);
    this.finishCaption(inst, caption);
    if (broken) {
      inst.poisoned = true;
      return;
    }
    scope.order.push(inst);
    scope.work.push({ node: "inline", ast, conn: inst });
  }

  /** A typed inline connector: the type must have one initiator and one responder role, and a role list must name them in that order. */
  private pairRoles(inst: Inst, type: TypeEntity, ast: InlineAst, typeRange: Range): boolean {
    const roles = [...inst.anchors.values()];
    if (roles.length !== 2) {
      this.error("E_INLINE_ARITY", `Type '${type.name}' has ${roles.length} roles; an inline connector needs exactly 2.`, typeRange);
      return false;
    }
    // A role without a direction was reported where it is declared; do not repeat it for every user of the type.
    if (roles.some((r) => r.direction === null)) return false;
    const left = roles.find((r) => r.direction === "initiator");
    const right = roles.find((r) => r.direction === "responder");
    if (!left || !right) {
      this.error("E_INLINE_ROLES", `Type '${type.name}' needs one initiator and one responder role to be used inline.`, typeRange);
      return false;
    }
    if (ast.roles) {
      const [r1, r2] = ast.roles;
      if (r1.text === r2.text) {
        this.error("E_DUP_NAME", `Role '${r2.text}' is listed twice.`, r2.range);
        return false;
      }
      const unknown = ast.roles.find((r) => !inst.anchors.has(r.text));
      if (unknown) {
        this.error("E_INLINE_ROLES", `'${unknown.text}' is not a role of type '${type.name}'.`, unknown.range);
        return false;
      }
      if (inst.anchors.get(r1.text) !== left || inst.anchors.get(r2.text) !== right) {
        this.error("E_INLINE_ROLES", "Roles must be listed as (initiator, responder).", joinRange(r1.range, r2.range));
        return false;
      }
    }
    inst.left = left;
    inst.right = right;
    return true;
  }

  // ---- references ---------------------------------------------------------

  private resolveRef(scope: Scope, ref: Ref, expect: Inst["kind"]): Resolved | null {
    const owner = scope.byName.get(ref.owner.text);
    if (!owner) {
      if (this.allNames.has(ref.owner.text)) {
        this.error("E_SCOPE", `'${ref.owner.text}' is not a direct child of this scope.`, ref.owner.range);
      } else this.error("E_UNRESOLVED_REF", `Unknown name '${ref.owner.text}'.`, ref.owner.range);
      return null;
    }
    if (owner.poisoned) return null;
    if (owner.kind !== expect) {
      this.error("E_UNRESOLVED_REF", `'${owner.name}' is a ${owner.kind}, but a ${expect} is expected here.`, ref.owner.range);
      return null;
    }
    const anchor = owner.anchors.get(ref.anchor.text);
    if (!anchor) {
      this.error("E_UNRESOLVED_REF", `'${owner.name}' has no ${expect === "component" ? "port" : "role"} '${ref.anchor.text}'.`, ref.anchor.range);
      return null;
    }
    return { inst: owner, anchor };
  }

  private attach(scope: Scope, port: Resolved, role: Resolved, at: Range): void {
    const portId = `${port.inst.id}.${port.anchor.name}`;
    const roleId = `${role.inst.id}.${role.anchor.name}`;
    const key = `attach ${portId} ${roleId}`;
    if (this.links.has(key)) {
      this.warn("W_DUP_ATTACH", `'${portId}' is already attached to '${roleId}'.`, at);
      return;
    }
    this.links.add(key);
    role.anchor.count++;
    const max = role.anchor.mult.max;
    if (max !== null && role.anchor.count > max) {
      this.error("E_MULT_MAX", `Role '${roleId}' takes at most ${max} attachment${max === 1 ? "" : "s"}.`, at);
    }
    scope.attachments.push({ port: portId, role: roleId });
  }

  private resolveScope(scope: Scope): void {
    for (const w of scope.work) {
      if (w.node === "attach") {
        const role = this.resolveRef(scope, w.ast.role, "connector");
        for (const ref of w.ast.ports) {
          const port = this.resolveRef(scope, ref, "component");
          if (port && role) this.attach(scope, port, role, ref.range);
        }
      } else if (w.node === "inline") {
        const from = this.resolveRef(scope, w.ast.from, "component");
        const to = this.resolveRef(scope, w.ast.to, "component");
        if (from && w.conn.left) this.attach(scope, from, { inst: w.conn, anchor: w.conn.left }, w.ast.from.range);
        if (to && w.conn.right) this.attach(scope, to, { inst: w.conn, anchor: w.conn.right }, w.ast.to.range);
      } else this.resolveBind(scope, w.ast);
    }
    for (const child of scope.order) {
      if (child.kind === "connector") {
        for (const role of child.anchors.values()) {
          if (role.count < role.mult.min) {
            this.warn("W_MULT_MIN", `Role '${child.id}.${role.name}' has ${role.count} attachment${role.count === 1 ? "" : "s"}; at least ${role.mult.min} expected.`, child.nameRange);
          }
        }
      } else this.resolveScope(child.scope);
    }
  }

  private resolveBind(scope: Scope, ast: BindAst): void {
    const owner = scope.owner;
    if (!owner) return;
    const outer = owner.anchors.get(ast.port.text);
    if (!outer) this.error("E_UNRESOLVED_REF", `'${owner.name}' has no port '${ast.port.text}'.`, ast.port.range);
    const inner = this.resolveRef(scope, ast.target, "component");
    if (!outer || !inner) return;
    const binding = { outer: `${owner.id}.${outer.name}`, inner: `${inner.inst.id}.${inner.anchor.name}` };
    const key = `bind ${binding.outer} ${binding.inner}`;
    if (this.links.has(key)) {
      this.warn("W_DUP_BIND", `'${binding.outer}' is already bound to '${binding.inner}'.`, ast.head);
      return;
    }
    this.links.add(key);
    scope.bindings.push(binding);
  }
}

// ---- model --------------------------------------------------------------

function toPort(inst: Inst, a: Anchor): CncPort {
  return { id: `${inst.id}.${a.name}`, ownerId: inst.id, name: a.name, title: a.label ?? a.name, desc: a.desc, props: a.props.resolved() };
}
function toRole(inst: Inst, a: Anchor): CncRole {
  return {
    id: `${inst.id}.${a.name}`,
    ownerId: inst.id,
    name: a.name,
    title: a.label ?? a.name,
    desc: a.desc,
    props: a.props.resolved(),
    direction: a.direction ?? "initiator",
    multiplicity: a.mult,
    attachmentCount: a.count,
  };
}

function toNode(inst: Inst): CncNode {
  const title = inst.label ?? inst.name;
  const style = { ...inst.type?.styles };
  if (inst.kind === "component") {
    const composite = inst.scope.order.length > 0;
    const component: CncComponent = {
      kind: "component",
      id: inst.id,
      name: inst.name,
      title,
      typeName: inst.type?.name ?? null,
      stereotype: inst.type ? (inst.type.label ?? inst.type.name) : composite ? "composite" : null,
      desc: inst.desc,
      caption: inst.caption,
      props: inst.props.resolved(),
      style,
      ports: [...inst.anchors.values()].map((a) => toPort(inst, a)),
      children: inst.scope.order.map(toNode),
      attachments: inst.scope.attachments,
      bindings: inst.scope.bindings,
    };
    return component;
  }
  const typeLabel = inst.type ? (inst.type.label ?? inst.type.name) : null;
  const connector: CncConnector = {
    kind: "connector",
    id: inst.id,
    name: inst.name,
    title,
    typeName: inst.type?.name ?? null,
    typeLabel,
    header: typeLabel === null ? title : `${title} · ${typeLabel}`,
    desc: inst.desc,
    caption: inst.caption,
    props: inst.props.resolved(),
    style,
    roles: [...inst.anchors.values()].map((a) => toRole(inst, a)),
    inline: inst.inline,
  };
  return connector;
}

export function build(file: FileAst): { model: CncModel; diagnostics: RawDiagnostic[] } {
  const builder = new Builder();
  const model = builder.build(file);
  return { model, diagnostics: builder.diagnostics };
}
