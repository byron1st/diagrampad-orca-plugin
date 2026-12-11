export type Layout = "columns" | "rows" | "single";
export type Pane = "source" | "preview";

/** The plugin's settings (manifest `contributes.settings`); plugin-wide, read once when an editor opens. */
export type Settings = {
  layout: Layout;
  /** Editor share of the width in the columns layout. */
  columnsRatio: number;
  /** Editor share of the height in the rows layout. */
  rowsRatio: number;
  singlePane: Pane;
  wordWrap: boolean;
};

export const MIN_RATIO = 0.2;
export const MAX_RATIO = 0.8;

export const DEFAULT_SETTINGS: Settings = {
  layout: "columns",
  columnsRatio: 0.444,
  rowsRatio: 0.444,
  singlePane: "source",
  wordWrap: false,
};

const LAYOUTS: readonly Layout[] = ["columns", "rows", "single"];
const PANES: readonly Pane[] = ["source", "preview"];

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return values.find((v) => v === value) ?? fallback;
}

function ratio(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= MIN_RATIO && value <= MAX_RATIO ? value : fallback;
}

/** Stored values as settings; a missing, mistyped or out-of-range value falls back to its default. */
export function parseSettings(stored: Record<string, unknown>): Settings {
  return {
    layout: oneOf(LAYOUTS, stored.layout, DEFAULT_SETTINGS.layout),
    columnsRatio: ratio(stored.columnsRatio, DEFAULT_SETTINGS.columnsRatio),
    rowsRatio: ratio(stored.rowsRatio, DEFAULT_SETTINGS.rowsRatio),
    singlePane: oneOf(PANES, stored.singlePane, DEFAULT_SETTINGS.singlePane),
    wordWrap: typeof stored.wordWrap === "boolean" ? stored.wordWrap : DEFAULT_SETTINGS.wordWrap,
  };
}

export function clampStoredRatio(value: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, value));
}
