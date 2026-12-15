import type { Diagnostic } from "../syntax";

/**
 * The resolved C&C model: the seam between the language front end (parse, name resolution, checks)
 * and the layout and SVG renderer. Everything here is already decided: display names, stereotypes,
 * substituted captions, merged styles, inherited ports and roles. The renderer reads these values
 * as they are and never re-applies a DSL rule. All fields are readonly; arrays keep source order.
 *
 * Path IDs name a structural element for the whole model: an instance is its ancestors' names joined
 * by "/" (`OrderSvc/OrderCore`, `OrderSvc/C9`); a port or role is its owner's path ID, ".", and its
 * name (`OrderSvc/OrderCore.db`, `C6.publisher`). Every path ID in the model is unique.
 */

/** A prop value keeps its literal kind, so a tooltip can show `key = "text"` apart from `key = 3`. */
export type CncValue = string | number;

/** One resolved prop. Unset props are left out, so every entry has a value. */
export type CncProp = {
  readonly key: string;
  readonly value: CncValue;
};

/** The type's merged `styles`, validated; an unset attribute is absent (`dash` then means "solid"). An instance without a type has `{}`. */
export type CncStyle = {
  /** Box background, a CSS color string. */
  readonly fill?: string;
  /** Box border (for a connector, also its attachment lines), a CSS color string. */
  readonly stroke?: string;
  /** Border and attachment line width, passed through as written (DSL 5.7 says only "a number"); the renderer clamps a negative to 0. */
  readonly strokeWidth?: number;
  readonly dash?: "solid" | "dashed" | "dotted";
};

export type CncDirection = "initiator" | "responder";

/** How many ports may attach to a role. `max` null means unbounded; an omitted multiplicity is `[0..1]`, `[*]` is `[0..*]`. */
export type CncMultiplicity = {
  readonly min: number;
  readonly max: number | null;
};

/** A component's interface. A port has no direction; the roles attached to it decide which way it flows. */
export type CncPort = {
  /** Path ID, e.g. `OrderSvc.api`. */
  readonly id: string;
  /** Path ID of the owning component. */
  readonly ownerId: string;
  /** Bare name, as written in `attach` and `bind`. */
  readonly name: string;
  /** Display name: the label, else the name. */
  readonly title: string;
  /** Tooltip text (`<title>`): its `desc` statements joined by newlines; null when there is none. */
  readonly desc: string | null;
  /** Resolved props: the type's declared ones (schema order) with the instance's values, then ad-hoc ones. */
  readonly props: readonly CncProp[];
};

/** A connector's interface. */
export type CncRole = {
  /** Path ID, e.g. `C6.publisher`. */
  readonly id: string;
  /** Path ID of the owning connector. */
  readonly ownerId: string;
  readonly name: string;
  /** Display name: the label, else the name. */
  readonly title: string;
  readonly desc: string | null;
  readonly props: readonly CncProp[];
  readonly direction: CncDirection;
  readonly multiplicity: CncMultiplicity;
  /** Number of distinct attachments on this role (duplicates already merged). The renderer shows `×N` when N >= 2. */
  readonly attachmentCount: number;
};

/** One port attached to one role. Lives in the scope that holds both owners; a port-role pair appears once. */
export type CncAttachment = {
  /** Path ID of the port. */
  readonly port: string;
  /** Path ID of the role. */
  readonly role: string;
};

/** A composite's port delegating to one port of a direct child component. A pair appears once. */
export type CncBinding = {
  /** Path ID of the composite's own port. */
  readonly outer: string;
  /** Path ID of the child's port. */
  readonly inner: string;
};

export type CncComponent = {
  readonly kind: "component";
  /** Path ID, e.g. `OrderSvc/OrderCore`. */
  readonly id: string;
  /** Bare name. */
  readonly name: string;
  /** Box title: the label, else the name. */
  readonly title: string;
  /** Name of the component type, or null when the instance has none. */
  readonly typeName: string | null;
  /**
   * Text of the stereotype line: the type's label, else the type name; an untyped composite
   * (one with children) reads "composite"; any other untyped component has none (null).
   */
  readonly stereotype: string | null;
  /** Tooltip text: the instance's `desc` statements joined by newlines, else the type's `desc`; null when neither exists. */
  readonly desc: string | null;
  /** The `caption` with `{key}` already substituted (`{{` and `}}` unescaped); null when no caption exists. */
  readonly caption: string | null;
  /** Resolved props: the type's schema order first, then ad-hoc ones in first-set order. */
  readonly props: readonly CncProp[];
  /** The type's styles; `{}` when untyped. */
  readonly style: CncStyle;
  /** Type ports (including overridden ones) first, then the instance's own, in declaration order. */
  readonly ports: readonly CncPort[];
  /** Direct children, components and connectors alike, in source order. Empty unless composite. */
  readonly children: readonly CncNode[];
  /** Attachments between this component's direct children. */
  readonly attachments: readonly CncAttachment[];
  /** Delegations from this component's ports to its children's ports. */
  readonly bindings: readonly CncBinding[];
};

export type CncConnector = {
  readonly kind: "connector";
  /** Path ID, e.g. `C6` or `OrderSvc/C9`. */
  readonly id: string;
  readonly name: string;
  /** The instance label, else the name: the left half of the header. */
  readonly title: string;
  readonly typeName: string | null;
  /** The type's label, else the type name; null when untyped. */
  readonly typeLabel: string | null;
  /** The header line: `{title} · {typeLabel}`, or just `{title}` when untyped. */
  readonly header: string;
  /** Tooltip text; see `CncComponent.desc`. */
  readonly desc: string | null;
  /** The `caption` with `{key}` already substituted; null when no caption exists. */
  readonly caption: string | null;
  readonly props: readonly CncProp[];
  /** The type's styles (also apply to this connector's attachment lines); `{}` when untyped. */
  readonly style: CncStyle;
  /** Type roles (including overridden ones) first, then the instance's own, in declaration order. */
  readonly roles: readonly CncRole[];
  /** True for an inline `-[name ...]->` connector. It has exactly two roles: the initiator one is attached on the left. */
  readonly inline: boolean;
};

/** A direct child of a scope. */
export type CncNode = CncComponent | CncConnector;

/** The top-level scope, shaped like a composite without ports. */
export type CncModel = {
  readonly children: readonly CncNode[];
  readonly attachments: readonly CncAttachment[];
};

/** `model` is null when any error exists; with warnings only it is built. Diagnostics are in source order. */
export type CncParseResult = {
  readonly model: CncModel | null;
  readonly diagnostics: readonly Diagnostic[];
};
