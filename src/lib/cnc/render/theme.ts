/**
 * Sizes, colors and fonts of the "current" C&C notation. Diagrams always render in the light DiagramPad theme on a
 * white paper (like `diagramTheme.ts`), so these are fixed values, not `--orca-*` variables.
 */
import { diagramFontFamily, loadDiagramFont } from "../../diagramFont";
import { themeVariables as theme } from "../../diagramTheme";

/** The Workbench zinc palette of Mermaid and PlantUML, so a C&C diagram sits beside them; only the pill fill comes from the notation reference. */
export const COLORS = {
  /** Titles. */
  ink: theme.textColor,
  /** Box borders and the filled port squares. */
  border: theme.nodeBorder,
  /** Port names and connector headers. */
  text: theme.labelTextColor,
  /** Stereotypes, role names and symbols, attachment lines, the pill border. */
  muted: theme.lineColor,
  paper: theme.background,
  composite: theme.compositeBackground,
  /** Binding lines. */
  accent: theme.secondaryBorderColor,
  /** The connector pill fill: the notation reference's light gray, which the DiagramPad theme has no variable for. */
  connector: "#f3f4f6",
} as const;

/** Where the baseline of a composite's title sits below the composite's top edge. */
const COMPOSITE_TITLE_BASELINE = 22;
/** Room kept between that baseline and the first child. */
const COMPOSITE_HEADER_CLEARANCE = 16;

export const SIZES = {
  /** Default component box; it grows to fit its title, and its ports (see `graph.ts`). */
  componentWidth: 150,
  componentHeight: 64,
  /** Default connector pill; its corner radius is half the default height, so a connector grown for many roles stays a rounded box. */
  connectorWidth: 110,
  connectorHeight: 40,
  /** Ports and roles are square 8x8 boxes outside the owner's border, touching it. */
  port: 8,
  /** Free space between two ports of one side, beyond their labels. */
  portGap: 4,
  stroke: 1.5,
  junction: 8,
  /** Space around the graph in the SVG. */
  margin: 24,
  /** Space between a box's edge and its title on each side. */
  boxPadding: 16,
  radius: { component: 2, composite: 4 },
  /**
   * Room a composite keeps above and around its children. The top part holds the header line, so it is built from
   * where the title's baseline sits (`COMPOSITE_TITLE_BASELINE`): change one and the other follows.
   */
  compositePadding: { top: COMPOSITE_TITLE_BASELINE + COMPOSITE_HEADER_CLEARANCE, side: 24, bottom: 24 },
  compositeTitleBaseline: COMPOSITE_TITLE_BASELINE,
  /** Space between a composite's title and its stereotype on the header line. */
  headerGap: 6,
} as const;

/** Baselines of a component's two text lines, relative to the box center (a lone title is centered by `baselineShift`). */
export const TWO_LINE_BASELINES = { title: -3, stereotype: 12 } as const;

export const DASHES = { solid: undefined, dashed: "6 4", dotted: "1 4" } as const;
export const BIND_DASH = "2 4";

export type FontSlot = "sans" | "mono";
export type TextStyle = { font: FontSlot; size: number; weight: number; italic: boolean };

export const TEXT = {
  title: { font: "sans", size: 13, weight: 600, italic: false },
  stereotype: { font: "sans", size: 10, weight: 400, italic: false },
  header: { font: "mono", size: 11, weight: 600, italic: false },
  port: { font: "mono", size: 10, weight: 400, italic: false },
  role: { font: "mono", size: 10, weight: 400, italic: true },
} as const satisfies Record<string, TextStyle>;

/** Height of the label box a port or role name asks ELK for: the text plus a little leading. */
export function labelHeight(style: TextStyle): number {
  return style.size + 2;
}

/** How far below the middle of a line's box the baseline sits: letters are about 0.35 em tall above and below it. */
export function baselineShift(style: TextStyle): number {
  return style.size * 0.35;
}

export type Fonts = Record<FontSlot, string>;

const FALLBACK_MONO = "ui-monospace, monospace";

/** The diagram fonts as the frame sees them now: Orca's UI font and Orca's mono font (`--orca-font-mono`), by name only. */
export function cncFonts(): Fonts {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--orca-font-mono");
  // Same clean-up as diagramFontFamily: characters that could end a declaration are dropped.
  const mono = value.replace(/[;{}<>\r\n]/g, "").trim() || FALLBACK_MONO;
  return { sans: diagramFontFamily(), mono };
}

/**
 * Waits for the sans family (as `loadDiagramFont` does) and the mono one, so the canvas measures the fonts the SVG will be
 * painted with. A failed load is logged, not thrown; it only costs exact sizing.
 */
export async function loadCncFonts(fonts: Fonts, code: string): Promise<void> {
  const mono = async (): Promise<void> => {
    if (!("fonts" in document)) return;
    try {
      await document.fonts.load(`14px ${fonts.mono}`, code);
    } catch (error: unknown) {
      console.error("Failed to load the diagram mono font", error);
    }
  };
  await Promise.all([loadDiagramFont(code), mono()]);
}

/** The CSS `font` shorthand for a text style, as canvas `measureText` and SVG text both read it. */
export function fontShorthand(style: TextStyle, fonts: Fonts): string {
  return `${style.italic ? "italic " : ""}${style.weight} ${style.size}px ${fonts[style.font]}`;
}
