import { afterEach, expect, test, vi } from "vitest";
import { FALLBACK_DIAGRAM_FONT } from "../../diagramFont";
import { cncColors, cncFonts, fontShorthand, loadCncFonts, TEXT } from "./theme";

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "fonts");
  document.documentElement.style.removeProperty("--orca-font-mono");
  document.documentElement.style.removeProperty("--orca-font-sans");
});

test("without Orca variables the fonts fall back to names only", () => {
  expect(cncFonts()).toEqual({ sans: FALLBACK_DIAGRAM_FONT, mono: "ui-monospace, monospace" });
});

test("the mono font comes from --orca-font-mono, cleaned of characters that could end a declaration", () => {
  document.documentElement.style.setProperty("--orca-font-mono", '"JetBrains Mono", ui-monospace');
  expect(cncFonts().mono).toBe('"JetBrains Mono", ui-monospace');
  document.documentElement.style.setProperty("--orca-font-mono", "Menlo; } <b>x</b> {");
  expect(cncFonts().mono).toBe("Menlo  bx/b");
});

test("a mono variable that is empty after cleaning uses the fallback", () => {
  document.documentElement.style.setProperty("--orca-font-mono", " ;{}<> ");
  expect(cncFonts().mono).toBe("ui-monospace, monospace");
});

test("fontShorthand puts italic first, then weight, size and family", () => {
  const fonts = { sans: "S", mono: "M" };
  expect(fontShorthand(TEXT.title, fonts)).toBe("600 13px S");
  expect(fontShorthand(TEXT.role, fonts)).toBe("italic 400 10px M");
});

test("loadCncFonts waits for the sans and the mono family, and a failed load is logged, not thrown", async () => {
  document.documentElement.style.setProperty("--orca-font-sans", "Sans X");
  const load = vi.fn((family: string, text?: string) => (family.includes("Mono") ? Promise.reject(new Error(`no mono for ${text}`)) : Promise.resolve([])));
  Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await loadCncFonts({ sans: "Sans X", mono: "Mono X" }, "text");
  expect(load.mock.calls.map(([spec, text]) => [spec, text])).toEqual([["14px Sans X", "text"], ["14px Mono X", "text"]]);
  expect(log).toHaveBeenCalledWith("Failed to load the diagram mono font", expect.any(Error));
});

// The light colors before the palette existed (SPEC-2); the dark ones are the Workbench dark tokens.
test("the C&C colors per scheme", () => {
  expect(cncColors("light")).toEqual({ ink: "#09090B", border: "#3F3F46", text: "#3F3F46", muted: "#6B6B74", paper: "#FFFFFF", composite: "#FAFAFA", accent: "#3355D8", connector: "#f3f4f6" });
  expect(cncColors("dark")).toEqual({ ink: "#FAFAFA", border: "#D4D4D8", text: "#D4D4D8", muted: "#A1A1AA", paper: "#18181B", composite: "#141416", accent: "#8FA2FF", connector: "#2E2E33" });
});
