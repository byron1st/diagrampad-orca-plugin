// Colors are the Workbench design system's dg-* tokens (see diagramTheme.test.ts).
// DiagramPad diagram look & feel — Mermaid v12 config (verified on mermaid@12.2.0 and 12.3.0).
import type { MermaidConfig } from 'mermaid';
// Public API only: theme/look + themeVariables + per-diagram-type config. No themeCSS.
// Users can still override per diagram with front matter / %%{init}%% (which win over initialize()).

// The default face; the plugin swaps in Orca's UI font when Mermaid initializes (withFontFamily).
const font = 'ui-sans-serif, system-ui, sans-serif';

// Categorical palette: stroke (text-safe on white) + tint (fill)
export const palette = [
  { name: 'blue', stroke: '#3355D8', tint: '#E8EDFF', ink: '#1E2F7A' },
  { name: 'teal', stroke: '#0F766E', tint: '#DFF3F0', ink: '#134E4A' },
  { name: 'amber', stroke: '#B45309', tint: '#FDF0D5', ink: '#78350F' },
  { name: 'violet', stroke: '#6D28D9', tint: '#EFE9FD', ink: '#4C1D95' },
  { name: 'rose', stroke: '#BE123C', tint: '#FDE7EC', ink: '#881337' },
  { name: 'green', stroke: '#15803D', tint: '#E3F4E8', ink: '#14532D' },
  { name: 'sky', stroke: '#0369A1', tint: '#E0F0FA', ink: '#0C4A6E' },
  { name: 'slate', stroke: '#475569', tint: '#F4F4F5', ink: '#1E293B' }
];

const scale: Record<string, string> = {};
palette.forEach((p, i) => {
  scale['cScale' + i] = p.tint;
  scale['cScaleLabel' + i] = p.ink;
  scale['cScalePeer' + i] = p.stroke;
  scale['cScaleInv' + i] = p.stroke;
  scale['pie' + (i + 1)] = p.stroke;
  scale['fillType' + i] = p.tint;
  scale['git' + i] = p.stroke;
  scale['gitBranchLabel' + i] = '#FFFFFF';
  scale['gitInv' + i] = p.tint;
});
// cScale has 12 slots: repeat the palette
for (let i = 8; i < 12; i++) {
  const p = palette[i - 8];
  scale['cScale' + i] = p.tint;
  scale['cScaleLabel' + i] = p.ink;
  scale['cScalePeer' + i] = p.stroke;
  scale['cScaleInv' + i] = p.stroke;
  scale['pie' + (i + 1)] = p.stroke;
}
// mindmap root / git main branch: ink with white label
scale.git0 = '#09090B';
scale.cScaleLabel0 = '#FFFFFF';

export const themeVariables = {
  darkMode: false,
  background: '#FFFFFF',
  fontFamily: font,
  fontSize: '14px',
  fontWeight: 'normal',

  // core
  primaryColor: '#FFFFFF',
  primaryTextColor: '#09090B',
  primaryBorderColor: '#3F3F46',
  secondaryColor: '#EEF2FF',
  secondaryTextColor: '#09090B',
  secondaryBorderColor: '#3355D8',
  tertiaryColor: '#F4F4F5',
  tertiaryTextColor: '#3F3F46',
  tertiaryBorderColor: '#D4D4D8',
  lineColor: '#6B6B74',
  arrowheadColor: '#6B6B74',
  textColor: '#09090B',
  mainBkg: '#FFFFFF',
  nodeBkg: '#FFFFFF',
  nodeBorder: '#3F3F46',
  nodeTextColor: '#09090B',

  // neo look geometry
  useGradient: false,
  radius: 6, // used by rounded shapes: A(text); plain A[text] stays square by design
  strokeWidth: 1.5,
  dropShadow: 'drop-shadow(0px 1px 2px rgba(0,0,0,0.10))',

  // flowchart
  clusterBkg: '#FAFAFA',
  clusterBorder: '#D4D4D8',
  titleColor: '#3F3F46',
  edgeLabelBackground: '#F4F4F5',
  defaultLinkColor: '#6B6B74',

  // notes
  noteBkgColor: '#FEF9E7',
  noteTextColor: '#09090B',
  noteBorderColor: '#E8C869',

  // sequence
  actorBkg: '#FFFFFF',
  actorBorder: '#3F3F46',
  actorTextColor: '#09090B',
  actorLineColor: '#B4BAC4',
  signalColor: '#3F3F46',
  signalTextColor: '#09090B',
  labelBoxBkgColor: '#F4F4F5',
  labelBoxBorderColor: '#D4D4D8',
  labelTextColor: '#3F3F46',
  loopTextColor: '#3F3F46',
  activationBkgColor: '#EEF2FF',
  activationBorderColor: '#3355D8',
  sequenceNumberColor: '#FFFFFF',

  // state / class / ER
  stateBkg: '#FFFFFF',
  stateLabelColor: '#09090B',
  transitionColor: '#6B6B74',
  transitionLabelColor: '#3F3F46',
  specialStateColor: '#3F3F46',
  compositeBackground: '#FAFAFA',
  compositeTitleBackground: '#F4F4F5',
  compositeBorder: '#D4D4D8',
  altBackground: '#F4F4F5',
  labelBackgroundColor: '#F4F4F5',
  classText: '#09090B',
  rowOdd: '#FFFFFF',
  rowEven: '#FAFAFA',

  // gantt
  sectionBkgColor: '#FAFAFA',
  sectionBkgColor2: '#FAFAFA',
  altSectionBkgColor: '#FFFFFF',
  excludeBkgColor: '#F4F4F5',
  gridColor: '#E4E4E7',
  taskBkgColor: '#E8EDFF',
  taskBorderColor: '#3355D8',
  taskTextColor: '#09090B',
  taskTextDarkColor: '#09090B',
  taskTextLightColor: '#FFFFFF',
  taskTextOutsideColor: '#09090B',
  taskTextClickableColor: '#3355D8',
  activeTaskBkgColor: '#C7D3FF',
  activeTaskBorderColor: '#3355D8',
  doneTaskBkgColor: '#E4E4E7',
  doneTaskBorderColor: '#B4BAC4',
  critBkgColor: '#FDE7EC',
  critBorderColor: '#BE123C',
  todayLineColor: '#BE123C',
  vertLineColor: '#3F3F46',

  // pie
  pieTitleTextSize: '16px',
  pieTitleTextColor: '#09090B',
  pieSectionTextSize: '13px',
  pieSectionTextColor: '#FFFFFF',
  pieLegendTextSize: '13px',
  pieLegendTextColor: '#3F3F46',
  pieStrokeColor: '#FFFFFF',
  pieStrokeWidth: '2px',
  pieOuterStrokeColor: '#FFFFFF',
  pieOuterStrokeWidth: '0px',
  pieOpacity: '1',

  // git
  commitLabelColor: '#3F3F46',
  commitLabelBackground: '#F4F4F5',
  tagLabelColor: '#09090B',
  tagLabelBackground: '#FEF9E7',
  tagLabelBorder: '#E8C869',

  // errors
  errorBkgColor: '#FEF2F2',
  errorTextColor: '#991B1B',

  ...scale
};

export const diagramPadConfig: MermaidConfig = {
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true, // the app shows its own error banner + last valid render
  theme: 'base',
  look: 'neo',
  fontFamily: font,
  fontSize: 14,
  themeVariables,
  flowchart: { curve: 'rounded', nodeSpacing: 48, rankSpacing: 56, diagramPadding: 24, wrappingWidth: 200, padding: 12 },
  sequence: { mirrorActors: false, actorMargin: 64, boxMargin: 8, noteMargin: 12, messageMargin: 40 },
  gantt: { barHeight: 24, barGap: 6, topPadding: 48, fontSize: 12, sectionFontSize: 12, leftPadding: 96 },
  pie: { textPosition: 0.72 }
};

// Hand-drawn switch: same theme, different look.
export const diagramPadHandDrawnConfig: MermaidConfig = { ...diagramPadConfig, look: 'handDrawn', handDrawnSeed: 7 };

// Decisions (v1):
// - No layout key: flowchart follows Mermaid 12's default (ELK); mindmap keeps its own layout.
// - Front matter / %%{init}%% overrides are allowed; this config is a default, not a lock.
// - Node colors are the author's classDef; no built-in classes.
// - Font: Orca's UI font, set through withFontFamily; exports name it and nothing is embedded.

/** `config` with its diagram font (top-level and theme variable) set to `fontFamily`. */
export function withFontFamily(config: MermaidConfig, fontFamily: string): MermaidConfig {
  return { ...config, fontFamily, themeVariables: { ...config.themeVariables, fontFamily } };
}
