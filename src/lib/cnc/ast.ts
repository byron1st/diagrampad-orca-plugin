/** Offsets are UTF-16 code unit indexes into the source; `end` is exclusive. */
export type Range = { start: number; end: number };

/** A diagnostic before offsets become line and column. */
export type RawDiagnostic = {
  severity: "error" | "warning";
  code: string;
  message: string;
  start: number;
  end: number;
};

export type Name = { text: string; range: Range };
export type StrLit = { value: string; range: Range };
export type Literal =
  | { kind: "string"; value: string; range: Range }
  | { kind: "number"; value: number; range: Range };

/** `Owner.anchor` */
export type Ref = { owner: Name; anchor: Name; range: Range };

export type PropTypeAst =
  | { kind: "string" | "number"; range: Range }
  | { kind: "enum"; range: Range; members: Literal[] };

type Node = {
  /** The statement's first token, where "not allowed here" is reported. */
  head: Range;
  /** The whole statement. */
  range: Range;
};

export type DescAst = Node & { node: "desc"; text: string };
export type CaptionAst = Node & { node: "caption"; text: StrLit };
export type StylesAst = Node & { node: "styles"; entries: { key: Name; value: Literal }[] };
export type PropAst = Node & { node: "prop"; key: Name; type: PropTypeAst | null; value: Literal | null };
export type MultAst = { min: number; max: number | null; range: Range };
export type DirectionAst = { value: "initiator" | "responder"; range: Range };
export type PortAst = Node & { node: "port"; name: Name; label: StrLit | null; body: Item[] | null };
export type RoleAst = Node & {
  node: "role";
  name: Name;
  direction: DirectionAst | null;
  mult: MultAst | null;
  label: StrLit | null;
  body: Item[] | null;
};
export type BindAst = Node & { node: "bind"; port: Name; target: Ref };
export type AttachAst = Node & { node: "attach"; ports: Ref[]; role: Ref };
export type InstanceAst = Node & {
  node: "instance";
  name: Name;
  type: { kind: "named"; name: Name } | { kind: "component" | "connector" };
  label: StrLit | null;
  body: Item[] | null;
};
export type InlineAst = Node & {
  node: "inline";
  from: Ref;
  name: Name;
  type: Name | null;
  label: StrLit | null;
  roles: [Name, Name] | null;
  to: Ref;
  body: Item[] | null;
};
/** An instance whose statement failed to parse; its name is still declared so later references stay quiet. */
export type PoisonAst = { node: "poison"; name: Name };

export type Item =
  | DescAst
  | CaptionAst
  | StylesAst
  | PropAst
  | PortAst
  | RoleAst
  | BindAst
  | AttachAst
  | InstanceAst
  | InlineAst
  | PoisonAst;

export type TypeAst = Node & {
  node: "type";
  kind: "component" | "connector";
  name: Name;
  label: StrLit | null;
  body: Item[] | null;
};

export type FileAst = { items: (TypeAst | Item)[] };
