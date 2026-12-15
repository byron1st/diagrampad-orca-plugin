// Colors are the Workbench design system's dg-* tokens (see diagramTheme.test.ts).
// DiagramPad diagram look & feel — Mermaid v12 config (verified on mermaid@12.2.0 and 12.3.0).
import type { MermaidConfig } from 'mermaid';
// Public API only: theme/look + themeVariables + per-diagram-type config. No themeCSS.
// Users can still override per diagram with front matter / %%{init}%% (which win over initialize()).

/** The two looks a diagram can be drawn in; the file text is never changed for either. */
export type DiagramScheme = 'light' | 'dark';

/** A fill with its matching border and text color (the Workbench accent/success/warning/danger/muted presets). */
export type Tone = { fill: string; stroke: string; ink: string };

/** One categorical hue (dg-series-N): stroke is text-safe on paper, tint is the fill, ink is the text on the tint. */
export type Series = Tone & { name: string };

/**
 * Every color a diagram engine is given, by role. Mermaid, PlantUML and C&C are all built from this, so one scheme
 * is one palette. The light palette holds the values the diagrams always had; the dark one holds the Workbench dark
 * dg-* values plus the roles the Workbench does not define (the last group).
 */
export type DiagramPalette = {
  scheme: DiagramScheme;
  /** The diagram's own background and node fill (dg-node-fill). */
  paper: string;
  /** Node, actor and box borders. */
  stroke: string;
  text: string;
  /** Secondary text: titles, loop and edge-label text, port names. */
  subtleText: string;
  edge: string;
  /** Edge-label, label-box and header backgrounds. */
  labelBg: string;
  groupBg: string;
  groupLine: string;
  noteBg: string;
  noteLine: string;
  /** Text on a strong (series stroke) fill: pie slice values, git branch labels, the mindmap root. */
  onStrong: string;
  /** The node drop shadow's color. */
  shadow: string;
  accent: Tone;
  success: Tone;
  warning: Tone;
  danger: Tone;
  muted: Tone;
  /** dg-series-1..8, in chart order. */
  series: readonly Series[];
  // Roles the Workbench does not define:
  /** Sequence lifelines and a finished gantt task's border. */
  lifeline: string;
  gridLine: string;
  /** Gantt: excluded days, finished tasks, and the running task's fill. */
  excludeBg: string;
  doneFill: string;
  activeFill: string;
  /** The C&C connector pill. */
  pill: string;
  error: { fill: string; text: string };
};

const lightSeries: readonly Series[] = [
  { name: 'blue', stroke: '#3355D8', fill: '#E8EDFF', ink: '#1E2F7A' },
  { name: 'teal', stroke: '#0F766E', fill: '#DFF3F0', ink: '#134E4A' },
  { name: 'amber', stroke: '#B45309', fill: '#FDF0D5', ink: '#78350F' },
  { name: 'violet', stroke: '#6D28D9', fill: '#EFE9FD', ink: '#4C1D95' },
  { name: 'rose', stroke: '#BE123C', fill: '#FDE7EC', ink: '#881337' },
  { name: 'green', stroke: '#15803D', fill: '#E3F4E8', ink: '#14532D' },
  { name: 'sky', stroke: '#0369A1', fill: '#E0F0FA', ink: '#0C4A6E' },
  { name: 'slate', stroke: '#475569', fill: '#F4F4F5', ink: '#1E293B' }
];

const darkSeries: readonly Series[] = [
  { name: 'blue', stroke: '#8FA2FF', fill: '#1C2150', ink: '#C7D2FE' },
  { name: 'teal', stroke: '#2DD4BF', fill: '#0B2B28', ink: '#99F6E4' },
  { name: 'amber', stroke: '#D97706', fill: '#2B1F08', ink: '#FCD34D' },
  { name: 'violet', stroke: '#A78BFA', fill: '#221A3D', ink: '#DDD6FE' },
  { name: 'rose', stroke: '#F43F5E', fill: '#2D1218', ink: '#FDA4AF' },
  { name: 'green', stroke: '#22C55E', fill: '#0F2A1A', ink: '#86EFAC' },
  { name: 'sky', stroke: '#38BDF8', fill: '#0B2536', ink: '#BAE6FD' },
  { name: 'slate', stroke: '#94A3B8', fill: '#2E2E33', ink: '#E2E8F0' }
];

export const PALETTES: Record<DiagramScheme, DiagramPalette> = {
  light: {
    scheme: 'light',
    paper: '#FFFFFF',
    stroke: '#3F3F46',
    text: '#09090B',
    subtleText: '#3F3F46',
    edge: '#6B6B74',
    labelBg: '#F4F4F5',
    groupBg: '#FAFAFA',
    groupLine: '#D4D4D8',
    noteBg: '#FEF9E7',
    noteLine: '#E8C869',
    onStrong: '#FFFFFF',
    shadow: 'rgba(0,0,0,0.10)',
    accent: { fill: '#EEF2FF', stroke: '#3355D8', ink: '#1E2F7A' },
    success: { fill: '#E3F4E8', stroke: '#15803D', ink: '#14532D' },
    warning: { fill: '#FDF0D5', stroke: '#B45309', ink: '#78350F' },
    danger: { fill: '#FDE7EC', stroke: '#BE123C', ink: '#881337' },
    muted: { fill: '#FAFAFA', stroke: '#A1A1AA', ink: '#52525B' },
    series: lightSeries,
    lifeline: '#B4BAC4',
    gridLine: '#E4E4E7',
    excludeBg: '#F4F4F5',
    doneFill: '#E4E4E7',
    activeFill: '#C7D3FF',
    pill: '#f3f4f6',
    error: { fill: '#FEF2F2', text: '#991B1B' }
  },
  dark: {
    scheme: 'dark',
    paper: '#18181B',
    stroke: '#D4D4D8',
    text: '#FAFAFA',
    subtleText: '#D4D4D8',
    edge: '#A1A1AA',
    labelBg: '#09090B',
    groupBg: '#141416',
    groupLine: '#3F3F46',
    noteBg: '#2A2410',
    noteLine: '#8A6D1F',
    onStrong: '#09090B',
    shadow: 'rgba(0,0,0,0.40)',
    accent: { fill: '#1C2150', stroke: '#8FA2FF', ink: '#C7D2FE' },
    success: { fill: '#0F2A1A', stroke: '#22C55E', ink: '#86EFAC' },
    warning: { fill: '#2B1F08', stroke: '#D97706', ink: '#FCD34D' },
    danger: { fill: '#2D1218', stroke: '#F43F5E', ink: '#FDA4AF' },
    muted: { fill: '#09090B', stroke: '#52525B', ink: '#A1A1AA' },
    series: darkSeries,
    lifeline: '#52525B',
    gridLine: '#2E2E33',
    excludeBg: '#2E2E33',
    doneFill: '#3F3F46',
    activeFill: '#2B3A8C',
    pill: '#2E2E33',
    error: { fill: '#2B1214', text: '#F87171' }
  }
};

/** Corner radius of rounded shapes, in every engine. */
export const RADIUS = 6;

// The default face; the plugin swaps in Orca's UI font when Mermaid initializes (withFontFamily).
const font = 'ui-sans-serif, system-ui, sans-serif';

/** Mermaid's variables for `p`. Every color is spelled out: Mermaid derives the ones left out, and its derivations assume a light paper. */
function themeVariables(p: DiagramPalette): Record<string, string | number | boolean> {
  // Categorical scales: stroke (text-safe on paper) + tint (fill).
  const scale: Record<string, string> = {};
  p.series.forEach((s, i) => {
    scale['cScale' + i] = s.fill;
    scale['cScaleLabel' + i] = s.ink;
    scale['cScalePeer' + i] = s.stroke;
    scale['cScaleInv' + i] = s.stroke;
    scale['pie' + (i + 1)] = s.stroke;
    scale['fillType' + i] = s.fill;
    scale['git' + i] = s.stroke;
    scale['gitBranchLabel' + i] = p.onStrong;
    scale['gitInv' + i] = s.fill;
  });
  // cScale has 12 slots: repeat the series
  for (let i = 8; i < 12; i++) {
    const s = p.series[i - 8];
    scale['cScale' + i] = s.fill;
    scale['cScaleLabel' + i] = s.ink;
    scale['cScalePeer' + i] = s.stroke;
    scale['cScaleInv' + i] = s.stroke;
    scale['pie' + (i + 1)] = s.stroke;
  }
  // mindmap root / git main branch: text color with an onStrong label
  scale.git0 = p.text;
  scale.cScaleLabel0 = p.onStrong;

  const [blue] = p.series;
  return {
    darkMode: p.scheme === 'dark',
    background: p.paper,
    fontFamily: font,
    fontSize: '14px',
    fontWeight: 'normal',

    // core
    primaryColor: p.paper,
    primaryTextColor: p.text,
    primaryBorderColor: p.stroke,
    secondaryColor: p.accent.fill,
    secondaryTextColor: p.text,
    secondaryBorderColor: p.accent.stroke,
    tertiaryColor: p.labelBg,
    tertiaryTextColor: p.subtleText,
    tertiaryBorderColor: p.groupLine,
    lineColor: p.edge,
    arrowheadColor: p.edge,
    textColor: p.text,
    mainBkg: p.paper,
    nodeBkg: p.paper,
    nodeBorder: p.stroke,
    nodeTextColor: p.text,

    // neo look geometry
    useGradient: false,
    radius: RADIUS, // used by rounded shapes: A(text); plain A[text] stays square by design
    strokeWidth: 1.5,
    dropShadow: `drop-shadow(0px 1px 2px ${p.shadow})`,

    // flowchart
    clusterBkg: p.groupBg,
    clusterBorder: p.groupLine,
    titleColor: p.subtleText,
    edgeLabelBackground: p.labelBg,
    defaultLinkColor: p.edge,

    // notes
    noteBkgColor: p.noteBg,
    noteTextColor: p.text,
    noteBorderColor: p.noteLine,

    // sequence
    actorBkg: p.paper,
    actorBorder: p.stroke,
    actorTextColor: p.text,
    actorLineColor: p.lifeline,
    signalColor: p.stroke,
    signalTextColor: p.text,
    labelBoxBkgColor: p.labelBg,
    labelBoxBorderColor: p.groupLine,
    labelTextColor: p.subtleText,
    loopTextColor: p.subtleText,
    activationBkgColor: p.accent.fill,
    activationBorderColor: p.accent.stroke,
    sequenceNumberColor: p.onStrong,

    // state / class / ER
    stateBkg: p.paper,
    stateLabelColor: p.text,
    transitionColor: p.edge,
    transitionLabelColor: p.subtleText,
    specialStateColor: p.stroke,
    compositeBackground: p.groupBg,
    compositeTitleBackground: p.labelBg,
    compositeBorder: p.groupLine,
    altBackground: p.labelBg,
    labelBackgroundColor: p.labelBg,
    classText: p.text,
    rowOdd: p.paper,
    rowEven: p.groupBg,

    // gantt
    sectionBkgColor: p.groupBg,
    sectionBkgColor2: p.groupBg,
    altSectionBkgColor: p.paper,
    excludeBkgColor: p.excludeBg,
    gridColor: p.gridLine,
    taskBkgColor: blue.fill,
    taskBorderColor: blue.stroke,
    taskTextColor: p.text,
    taskTextDarkColor: p.text,
    taskTextLightColor: p.onStrong,
    taskTextOutsideColor: p.text,
    taskTextClickableColor: blue.stroke,
    activeTaskBkgColor: p.activeFill,
    activeTaskBorderColor: blue.stroke,
    doneTaskBkgColor: p.doneFill,
    doneTaskBorderColor: p.lifeline,
    critBkgColor: p.danger.fill,
    critBorderColor: p.danger.stroke,
    todayLineColor: p.danger.stroke,
    vertLineColor: p.stroke,

    // pie
    pieTitleTextSize: '16px',
    pieTitleTextColor: p.text,
    pieSectionTextSize: '13px',
    pieSectionTextColor: p.onStrong,
    pieLegendTextSize: '13px',
    pieLegendTextColor: p.subtleText,
    pieStrokeColor: p.paper,
    pieStrokeWidth: '2px',
    pieOuterStrokeColor: p.paper,
    pieOuterStrokeWidth: '0px',
    pieOpacity: '1',

    // git
    commitLabelColor: p.subtleText,
    commitLabelBackground: p.labelBg,
    tagLabelColor: p.text,
    tagLabelBackground: p.noteBg,
    tagLabelBorder: p.noteLine,

    // errors
    errorBkgColor: p.error.fill,
    errorTextColor: p.error.text,

    ...scale
  };
}

/** Mermaid's configuration for a scheme. */
export function diagramPadConfig(scheme: DiagramScheme): MermaidConfig {
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true, // the app shows its own error banner + last valid render
    theme: 'base',
    look: 'neo',
    fontFamily: font,
    fontSize: 14,
    themeVariables: themeVariables(PALETTES[scheme]),
    flowchart: { curve: 'rounded', nodeSpacing: 48, rankSpacing: 56, diagramPadding: 24, wrappingWidth: 200, padding: 12 },
    sequence: { mirrorActors: false, actorMargin: 64, boxMargin: 8, noteMargin: 12, messageMargin: 40 },
    gantt: { barHeight: 24, barGap: 6, topPadding: 48, fontSize: 12, sectionFontSize: 12, leftPadding: 96 },
    pie: { textPosition: 0.72 }
  };
}

// Hand-drawn switch: same theme, different look.
export const diagramPadHandDrawnConfig = (scheme: DiagramScheme): MermaidConfig => ({ ...diagramPadConfig(scheme), look: 'handDrawn', handDrawnSeed: 7 });

// Decisions (v1):
// - No layout key: flowchart follows Mermaid 12's default (ELK); mindmap keeps its own layout.
// - Front matter / %%{init}%% overrides are allowed; this config is a default, not a lock.
// - Node colors are the author's classDef, except five built-in classes (accent, success, warning, danger, muted) that
//   flowchart, classDiagram and stateDiagram nodes can use without a classDef: builtinClasses.ts adds a `classDef` per used
//   name, in the drawn scheme's tones, to the render input only (never the file). An author's classDef of the same name wins whole.
// - Font: Orca's UI font, set through withFontFamily; exports name it and nothing is embedded.

/** `config` with its diagram font (top-level and theme variable) set to `fontFamily`. */
export function withFontFamily(config: MermaidConfig, fontFamily: string): MermaidConfig {
  return { ...config, fontFamily, themeVariables: { ...config.themeVariables, fontFamily } };
}
