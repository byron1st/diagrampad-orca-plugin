import { expect, test } from "vitest";
import { diagramPadConfig, diagramPadHandDrawnConfig, themeVariables, withFontFamily } from "./diagramTheme";

// The Workbench design system's dg-* tokens, as the "Diagram look & feel" spec maps them to Mermaid.
test("themeVariables use the Workbench diagram tokens", () => {
  expect(themeVariables).toMatchObject({
    // dg-node-fill, dg-node-stroke, dg-text
    primaryColor: "#FFFFFF",
    mainBkg: "#FFFFFF",
    nodeBorder: "#3F3F46",
    primaryBorderColor: "#3F3F46",
    primaryTextColor: "#09090B",
    textColor: "#09090B",
    nodeTextColor: "#09090B",
    // dg-edge
    lineColor: "#6B6B74",
    arrowheadColor: "#6B6B74",
    // dg-label-bg
    edgeLabelBackground: "#F4F4F5",
    // dg-group-bg, dg-group-line
    clusterBkg: "#FAFAFA",
    clusterBorder: "#D4D4D8",
    // dg-note-bg, dg-note-line
    noteBkgColor: "#FEF9E7",
    noteBorderColor: "#E8C869",
    // neo look geometry and node elevation (shadow-node)
    useGradient: false,
    strokeWidth: 1.5,
    radius: 6,
    dropShadow: "drop-shadow(0px 1px 2px rgba(0,0,0,0.10))",
    errorBkgColor: "#FEF2F2",
    errorTextColor: "#991B1B",
  });
});

test("no pre-Workbench gray or Inter remains in the theme", () => {
  const values = JSON.stringify(themeVariables);
  expect(values).not.toMatch(/#(14161A|3D434D|5F6672|F4F5F7|F7F8FA|D5D9E0|EEF1F6|E3E5E9)/i);
  expect(values).not.toMatch(/rgba\(20,22,26/);
  expect(values).not.toMatch(/Inter/);
});

test("diagrams render in the default sans font with the fixed base theme and neo look", () => {
  expect(diagramPadConfig).toMatchObject({ theme: "base", look: "neo", securityLevel: "strict", suppressErrorRendering: true, fontSize: 14 });
  expect(diagramPadConfig.fontFamily).toBe("ui-sans-serif, system-ui, sans-serif");
  expect(themeVariables.fontFamily).toBe(diagramPadConfig.fontFamily);
  expect(diagramPadConfig).not.toHaveProperty("themeCSS");
  expect(diagramPadConfig).not.toHaveProperty("layout");
  expect(diagramPadHandDrawnConfig).toMatchObject({ look: "handDrawn", themeVariables });
});

test("withFontFamily swaps the font in the config and its theme variables only", () => {
  const config = withFontFamily(diagramPadConfig, "Inter, sans-serif");
  expect(config.fontFamily).toBe("Inter, sans-serif");
  expect(config.themeVariables).toEqual({ ...themeVariables, fontFamily: "Inter, sans-serif" });
  expect({ ...config, fontFamily: undefined, themeVariables: undefined }).toEqual({ ...diagramPadConfig, fontFamily: undefined, themeVariables: undefined });
  expect(diagramPadConfig.fontFamily).toBe("ui-sans-serif, system-ui, sans-serif");
});
