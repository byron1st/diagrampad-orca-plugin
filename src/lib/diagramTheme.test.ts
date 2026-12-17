import { describe, expect, test } from "vitest";
import { PALETTES, diagramPadConfig, diagramPadHandDrawnConfig, withFontFamily, type DiagramPalette } from "./diagramTheme";

// Mermaid's theme variables before the palette existed: the light scheme must keep drawing exactly these (SPEC-2).
const LIGHT_THEME_VARIABLES = {
  darkMode: false,
  background: "#FFFFFF",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: "14px",
  fontWeight: "normal",
  primaryColor: "#FFFFFF",
  primaryTextColor: "#09090B",
  primaryBorderColor: "#3F3F46",
  secondaryColor: "#EEF2FF",
  secondaryTextColor: "#09090B",
  secondaryBorderColor: "#3355D8",
  tertiaryColor: "#F4F4F5",
  tertiaryTextColor: "#3F3F46",
  tertiaryBorderColor: "#D4D4D8",
  lineColor: "#6B6B74",
  arrowheadColor: "#6B6B74",
  textColor: "#09090B",
  mainBkg: "#FFFFFF",
  nodeBkg: "#FFFFFF",
  nodeBorder: "#3F3F46",
  nodeTextColor: "#09090B",
  useGradient: false,
  radius: 6,
  strokeWidth: 1.5,
  dropShadow: "drop-shadow(0px 1px 2px rgba(0,0,0,0.10))",
  clusterBkg: "#FAFAFA",
  clusterBorder: "#D4D4D8",
  titleColor: "#3F3F46",
  edgeLabelBackground: "#F4F4F5",
  defaultLinkColor: "#6B6B74",
  noteBkgColor: "#FEF9E7",
  noteTextColor: "#09090B",
  noteBorderColor: "#E8C869",
  actorBkg: "#FFFFFF",
  actorBorder: "#3F3F46",
  actorTextColor: "#09090B",
  actorLineColor: "#B4BAC4",
  signalColor: "#3F3F46",
  signalTextColor: "#09090B",
  labelBoxBkgColor: "#F4F4F5",
  labelBoxBorderColor: "#D4D4D8",
  labelTextColor: "#3F3F46",
  loopTextColor: "#3F3F46",
  activationBkgColor: "#EEF2FF",
  activationBorderColor: "#3355D8",
  sequenceNumberColor: "#FFFFFF",
  stateBkg: "#FFFFFF",
  stateLabelColor: "#09090B",
  transitionColor: "#6B6B74",
  transitionLabelColor: "#3F3F46",
  specialStateColor: "#3F3F46",
  compositeBackground: "#FAFAFA",
  compositeTitleBackground: "#F4F4F5",
  compositeBorder: "#D4D4D8",
  altBackground: "#F4F4F5",
  labelBackgroundColor: "#F4F4F5",
  classText: "#09090B",
  rowOdd: "#FFFFFF",
  rowEven: "#FAFAFA",
  sectionBkgColor: "#FAFAFA",
  sectionBkgColor2: "#FAFAFA",
  altSectionBkgColor: "#FFFFFF",
  excludeBkgColor: "#F4F4F5",
  gridColor: "#E4E4E7",
  taskBkgColor: "#E8EDFF",
  taskBorderColor: "#3355D8",
  taskTextColor: "#09090B",
  taskTextDarkColor: "#09090B",
  taskTextLightColor: "#FFFFFF",
  taskTextOutsideColor: "#09090B",
  taskTextClickableColor: "#3355D8",
  activeTaskBkgColor: "#C7D3FF",
  activeTaskBorderColor: "#3355D8",
  doneTaskBkgColor: "#E4E4E7",
  doneTaskBorderColor: "#B4BAC4",
  critBkgColor: "#FDE7EC",
  critBorderColor: "#BE123C",
  todayLineColor: "#BE123C",
  vertLineColor: "#3F3F46",
  pieTitleTextSize: "16px",
  pieTitleTextColor: "#09090B",
  pieSectionTextSize: "13px",
  pieSectionTextColor: "#FFFFFF",
  pieLegendTextSize: "13px",
  pieLegendTextColor: "#3F3F46",
  pieStrokeColor: "#FFFFFF",
  pieStrokeWidth: "2px",
  pieOuterStrokeColor: "#FFFFFF",
  pieOuterStrokeWidth: "0px",
  pieOpacity: "1",
  commitLabelColor: "#3F3F46",
  commitLabelBackground: "#F4F4F5",
  tagLabelColor: "#09090B",
  tagLabelBackground: "#FEF9E7",
  tagLabelBorder: "#E8C869",
  errorBkgColor: "#FEF2F2",
  errorTextColor: "#991B1B",
  cScale0: "#E8EDFF",
  cScaleLabel0: "#FFFFFF",
  cScalePeer0: "#3355D8",
  cScaleInv0: "#3355D8",
  pie1: "#3355D8",
  fillType0: "#E8EDFF",
  git0: "#09090B",
  gitBranchLabel0: "#FFFFFF",
  gitInv0: "#E8EDFF",
  cScale1: "#DFF3F0",
  cScaleLabel1: "#134E4A",
  cScalePeer1: "#0F766E",
  cScaleInv1: "#0F766E",
  pie2: "#0F766E",
  fillType1: "#DFF3F0",
  git1: "#0F766E",
  gitBranchLabel1: "#FFFFFF",
  gitInv1: "#DFF3F0",
  cScale2: "#FDF0D5",
  cScaleLabel2: "#78350F",
  cScalePeer2: "#B45309",
  cScaleInv2: "#B45309",
  pie3: "#B45309",
  fillType2: "#FDF0D5",
  git2: "#B45309",
  gitBranchLabel2: "#FFFFFF",
  gitInv2: "#FDF0D5",
  cScale3: "#EFE9FD",
  cScaleLabel3: "#4C1D95",
  cScalePeer3: "#6D28D9",
  cScaleInv3: "#6D28D9",
  pie4: "#6D28D9",
  fillType3: "#EFE9FD",
  git3: "#6D28D9",
  gitBranchLabel3: "#FFFFFF",
  gitInv3: "#EFE9FD",
  cScale4: "#FDE7EC",
  cScaleLabel4: "#881337",
  cScalePeer4: "#BE123C",
  cScaleInv4: "#BE123C",
  pie5: "#BE123C",
  fillType4: "#FDE7EC",
  git4: "#BE123C",
  gitBranchLabel4: "#FFFFFF",
  gitInv4: "#FDE7EC",
  cScale5: "#E3F4E8",
  cScaleLabel5: "#14532D",
  cScalePeer5: "#15803D",
  cScaleInv5: "#15803D",
  pie6: "#15803D",
  fillType5: "#E3F4E8",
  git5: "#15803D",
  gitBranchLabel5: "#FFFFFF",
  gitInv5: "#E3F4E8",
  cScale6: "#E0F0FA",
  cScaleLabel6: "#0C4A6E",
  cScalePeer6: "#0369A1",
  cScaleInv6: "#0369A1",
  pie7: "#0369A1",
  fillType6: "#E0F0FA",
  git6: "#0369A1",
  gitBranchLabel6: "#FFFFFF",
  gitInv6: "#E0F0FA",
  cScale7: "#F4F4F5",
  cScaleLabel7: "#1E293B",
  cScalePeer7: "#475569",
  cScaleInv7: "#475569",
  pie8: "#475569",
  fillType7: "#F4F4F5",
  git7: "#475569",
  gitBranchLabel7: "#FFFFFF",
  gitInv7: "#F4F4F5",
  cScale8: "#E8EDFF",
  cScaleLabel8: "#1E2F7A",
  cScalePeer8: "#3355D8",
  cScaleInv8: "#3355D8",
  pie9: "#3355D8",
  cScale9: "#DFF3F0",
  cScaleLabel9: "#134E4A",
  cScalePeer9: "#0F766E",
  cScaleInv9: "#0F766E",
  pie10: "#0F766E",
  cScale10: "#FDF0D5",
  cScaleLabel10: "#78350F",
  cScalePeer10: "#B45309",
  cScaleInv10: "#B45309",
  pie11: "#B45309",
  cScale11: "#EFE9FD",
  cScaleLabel11: "#4C1D95",
  cScalePeer11: "#6D28D9",
  cScaleInv11: "#6D28D9",
  pie12: "#6D28D9",
};

const LIGHT_CONFIG_WITHOUT_THEME = {
  startOnLoad: false,
  securityLevel: "strict",
  suppressErrorRendering: true,
  theme: "base",
  look: "neo",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: 14,
  flowchart: { curve: "rounded", nodeSpacing: 48, rankSpacing: 56, diagramPadding: 24, wrappingWidth: 200, padding: 12 },
  sequence: { mirrorActors: false, actorMargin: 64, boxMargin: 8, noteMargin: 12, messageMargin: 40 },
  gantt: { barHeight: 24, barGap: 6, topPadding: 48, fontSize: 12, sectionFontSize: 12, leftPadding: 96 },
  pie: { textPosition: 0.72 },
};

const light = diagramPadConfig("light");
const dark = diagramPadConfig("dark");

// The Workbench design system's dg-* tokens, as the "Diagram look & feel" spec maps them to Mermaid.
test("the light config is what it was before the palette (AC-2)", () => {
  expect(light).toEqual({ ...LIGHT_CONFIG_WITHOUT_THEME, themeVariables: LIGHT_THEME_VARIABLES });
});

test("light and dark palettes have the same roles, and dark spells out every Mermaid variable light does", () => {
  const roles = (p: DiagramPalette) => Object.keys(p).sort();
  expect(roles(PALETTES.dark)).toEqual(roles(PALETTES.light));
  for (const name of ["accent", "success", "warning", "danger", "muted", "error"] as const) {
    expect(Object.keys(PALETTES.dark[name]).sort()).toEqual(Object.keys(PALETTES.light[name]).sort());
  }
  expect(PALETTES.light.series).toHaveLength(8);
  expect(PALETTES.dark.series.map((s) => s.name)).toEqual(PALETTES.light.series.map((s) => s.name));
  const darkKeys = Object.keys(dark.themeVariables ?? {});
  for (const key of Object.keys(light.themeVariables ?? {})) expect(darkKeys, key).toContain(key);
});

test("the dark config is the Workbench dark tokens on the same geometry", () => {
  expect(dark).toMatchObject({ ...LIGHT_CONFIG_WITHOUT_THEME });
  expect(dark.themeVariables).toMatchObject({
    darkMode: true,
    background: "#18181B",
    primaryColor: "#18181B",
    primaryTextColor: "#FAFAFA",
    nodeBorder: "#D4D4D8",
    lineColor: "#A1A1AA",
    edgeLabelBackground: "#09090B",
    clusterBkg: "#141416",
    clusterBorder: "#3F3F46",
    noteBkgColor: "#2A2410",
    noteBorderColor: "#8A6D1F",
    secondaryColor: "#1C2150",
    secondaryBorderColor: "#8FA2FF",
    dropShadow: "drop-shadow(0px 1px 2px rgba(0,0,0,0.40))",
    git0: "#FAFAFA",
    cScaleLabel0: "#09090B",
    pie1: "#8FA2FF",
    critBkgColor: "#2D1218",
    errorBkgColor: "#2B1214",
    errorTextColor: "#F87171",
  });
});

test("no pre-Workbench gray or Inter remains in the theme", () => {
  for (const config of [light, dark]) {
    const values = JSON.stringify(config.themeVariables);
    expect(values).not.toMatch(/#(14161A|3D434D|5F6672|F4F5F7|F7F8FA|D5D9E0|EEF1F6|E3E5E9)/i);
    expect(values).not.toMatch(/rgba\(20,22,26/);
    expect(values).not.toMatch(/Inter/);
  }
});

test("diagrams render in the default sans font with the fixed base theme and neo look", () => {
  expect(light.fontFamily).toBe("ui-sans-serif, system-ui, sans-serif");
  expect(light.themeVariables?.fontFamily).toBe(light.fontFamily);
  for (const config of [light, dark]) {
    expect(config).toMatchObject({ theme: "base", look: "neo", securityLevel: "strict", suppressErrorRendering: true, fontSize: 14 });
    expect(config).not.toHaveProperty("themeCSS");
    expect(config).not.toHaveProperty("layout");
  }
  expect(diagramPadHandDrawnConfig("dark")).toEqual({ ...dark, look: "handDrawn", handDrawnSeed: 7 });
});

test("withFontFamily swaps the font in the config and its theme variables only", () => {
  const config = withFontFamily(light, "Inter, sans-serif");
  expect(config.fontFamily).toBe("Inter, sans-serif");
  expect(config.themeVariables).toEqual({ ...light.themeVariables, fontFamily: "Inter, sans-serif" });
  expect({ ...config, fontFamily: undefined, themeVariables: undefined }).toEqual({ ...light, fontFamily: undefined, themeVariables: undefined });
  expect(light.fontFamily).toBe("ui-sans-serif, system-ui, sans-serif");
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

// The dark palette is the one that was chosen, not inherited, so its readability is pinned (AC-3); light keeps its old values (SPEC-2).
describe("dark palette contrast", () => {
  const p = PALETTES.dark;
  const tones = { accent: p.accent, success: p.success, warning: p.warning, danger: p.danger, muted: p.muted };
  const text: [string, string, string][] = [
    ["text/paper", p.text, p.paper],
    ["text/labelBg", p.text, p.labelBg],
    ["text/groupBg", p.text, p.groupBg],
    ["text/noteBg", p.text, p.noteBg],
    ["subtleText/paper", p.subtleText, p.paper],
    ["subtleText/labelBg", p.subtleText, p.labelBg],
    ["subtleText/pill (C&C pill text)", p.subtleText, p.pill],
    ["error text/bg", p.error.text, p.error.fill],
    ["onStrong/git0 (mindmap root)", p.onStrong, p.text],
    ["onStrong/stroke (sequence number marker)", p.onStrong, p.stroke],
    ...Object.entries(tones).map(([name, t]): [string, string, string] => [`${name} ink/fill`, t.ink, t.fill]),
    ...p.series.flatMap((s): [string, string, string][] => [
      [`${s.name} ink/fill`, s.ink, s.fill],
      [`onStrong/${s.name} stroke`, p.onStrong, s.stroke],
    ]),
  ];
  test.each(text)("%s is at least 4.5:1", (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  const lines: [string, string, string][] = [
    ["edge/paper", p.edge, p.paper],
    ["stroke/paper", p.stroke, p.paper],
    ["accent stroke/paper", p.accent.stroke, p.paper],
    ...p.series.map((s): [string, string, string] => [`${s.name} stroke/paper`, s.stroke, p.paper]),
  ];
  test.each(lines)("%s is at least 3:1", (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  // Decorative on purpose (the Workbench defines the first two; lifelines and grid lines are quiet in light too).
  test("the decorative lines are named, not forgotten", () => {
    const decorative = { "groupLine/paper": [p.groupLine, p.paper], "muted stroke/paper": [p.muted.stroke, p.paper], "lifeline/paper": [p.lifeline, p.paper], "gridLine/paper": [p.gridLine, p.paper] };
    for (const [name, [fg, bg]] of Object.entries(decorative)) expect(contrast(fg, bg), name).toBeLessThan(3);
  });
});
