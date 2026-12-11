import { expect, test } from "vitest";
import { clampStoredRatio, DEFAULT_SETTINGS, parseSettings } from "./settings";

test("missing settings use the defaults", () => {
  expect(parseSettings({})).toEqual(DEFAULT_SETTINGS);
});

test("valid stored values are kept", () => {
  const stored = { layout: "rows", columnsRatio: 0.3, rowsRatio: 0.8, singlePane: "preview", wordWrap: true };
  expect(parseSettings(stored)).toEqual(stored);
});

test("out-of-range or mistyped values fall back one by one", () => {
  expect(parseSettings({ layout: "grid", columnsRatio: 0.9, rowsRatio: "0.5", singlePane: 1, wordWrap: "yes" })).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings({ columnsRatio: Number.NaN, rowsRatio: 0.19 })).toEqual(DEFAULT_SETTINGS);
});

test("split ratios are clamped to 0.2–0.8", () => {
  expect(clampStoredRatio(0.1)).toBe(0.2);
  expect(clampStoredRatio(0.95)).toBe(0.8);
  expect(clampStoredRatio(0.5)).toBe(0.5);
});
