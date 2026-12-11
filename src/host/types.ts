import type { SaveAs } from "../lib/exportActions";
import type { Typography } from "../lib/typography";

export type { Typography };

/** The session's debounce; the host sends (and checks) an edit this long after the last change. */
export const DEBOUNCE_MS = 250;

/**
 * Something the editor must tell the person about.
 * - `conflict`: an edit in flight met an outside change; Orca kept the outside document (Orca's default, no merge).
 * - `blocked`: Orca refused edits (`too_large`, `not_permitted`); the editor goes read-only.
 * - `failed`: any other refusal of an edit.
 */
export type HostNotice = { kind: "conflict" } | { kind: "blocked"; code: string } | { kind: "failed"; code: string };

/** Everything the editor needs from Orca. Only `orcaHost.ts` touches `window.orca`; `devHost.ts` is an in-memory stand-in. */
export interface EditorHost {
  /** The file text when the editor opened. */
  readonly initial: string;
  /** Orca opened the file read-only (an agent transcript, for example). */
  readonly readOnly: boolean;
  /** Schedules the whole new file text; the host debounces and sends it. No-op when read-only. */
  change(text: string): void;
  /** Sends pending changes now. Refusals are reported through `onNotice`, never thrown. */
  flush(): Promise<void>;
  /** The file changed outside the editor (agent, git, Source view), or Orca dropped a conflicting edit. Returns an unsubscribe. */
  onReplace(handler: (text: string) => void): () => void;
  onNotice(handler: (notice: HostNotice) => void): () => void;
  /** Orca's save dialog; call it only from a click handler, before any await. */
  saveAs: SaveAs;
  /** The plugin's stored settings (declared ones with their defaults). Rejects on failure. */
  readSettings(): Promise<Record<string, unknown>>;
  writeSetting(key: string, value: string | number | boolean): Promise<void>;
  /** Null when this Orca cannot tell. Rejects on failure. */
  readTypography(): Promise<Typography | null>;
  onTypography(handler: (typography: Typography) => void): () => void;
}

const KNOWN_CODES = new Set([
  "invalid_request",
  "invalid_params",
  "unknown_method",
  "capability_denied",
  "consent_required",
  "not_permitted",
  "rate_limited",
  "unavailable",
  "action_failed",
  "cancelled",
  "timeout",
  "conflict",
  "too_large",
]);

/** The Orca error code of a host refusal; anything unknown counts as `action_failed`. */
export function hostErrorCode(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  return typeof code === "string" && KNOWN_CODES.has(code) ? code : "action_failed";
}
