import type { CSSProperties } from "react";

/** The code font Orca's own file editor uses now (`editor.readTypography`), editor zoom included. */
export type Typography = {
  cssFontFamily: string;
  fontSize: number;
  fontWeight: string;
  lineHeight: number;
  fontLigatures: boolean;
};

/**
 * CSS variables the code editor theme reads. Without Orca's values (an older Orca, or a failed read)
 * the editor uses --orca-font-mono at the Workbench size. A line height below 8 is a multiplier, as in
 * Monaco; 0 means automatic.
 */
export function codeFontVars(typography: Typography | null): CSSProperties {
  if (!typography) {
    return {
      "--dp-code-font": "var(--orca-font-mono)",
      "--dp-code-size": "var(--dp-code-size-default)",
      "--dp-code-weight": "400",
      "--dp-code-line-height": "var(--dp-code-line-height-default)",
      "--dp-code-ligatures": "none",
    } as CSSProperties;
  }
  const { cssFontFamily, fontSize, fontWeight, lineHeight, fontLigatures } = typography;
  const height = lineHeight <= 0 ? "normal" : lineHeight < 8 ? String(lineHeight) : `${lineHeight}px`;
  return {
    "--dp-code-font": `${cssFontFamily}, var(--orca-font-mono)`,
    "--dp-code-size": `${fontSize}px`,
    "--dp-code-weight": fontWeight,
    "--dp-code-line-height": height,
    "--dp-code-ligatures": fontLigatures ? "normal" : "none",
  } as CSSProperties;
}
