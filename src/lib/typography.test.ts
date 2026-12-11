import { expect, test } from "vitest";
import { codeFontVars } from "./typography";

test("maps Orca's editor typography to the code font variables", () => {
  expect(codeFontVars({ cssFontFamily: '"JetBrains Mono"', fontSize: 14, fontWeight: "500", lineHeight: 21, fontLigatures: true })).toEqual({
    "--dp-code-font": '"JetBrains Mono", var(--orca-font-mono)',
    "--dp-code-size": "14px",
    "--dp-code-weight": "500",
    "--dp-code-line-height": "21px",
    "--dp-code-ligatures": "normal",
  });
});

test("reads a small line height as a multiplier and 0 as automatic", () => {
  const base = { cssFontFamily: "Menlo", fontSize: 12, fontWeight: "400", fontLigatures: false };
  expect(codeFontVars({ ...base, lineHeight: 1.5 })["--dp-code-line-height" as never]).toBe("1.5");
  expect(codeFontVars({ ...base, lineHeight: 0 })["--dp-code-line-height" as never]).toBe("normal");
});

test("falls back to Orca's mono font without typography", () => {
  expect(codeFontVars(null)).toMatchObject({ "--dp-code-font": "var(--orca-font-mono)", "--dp-code-ligatures": "none" });
});
