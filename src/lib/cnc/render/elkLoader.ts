import type { ELK } from "elkjs/lib/elk-api";

/** Gives the layout engine; injected in tests (`renderCncWith`). */
export type ElkLoader = () => Promise<ELK>;

let elk: Promise<ELK> | null = null;

/**
 * Loads elkjs once, on first layout, so sessions that only show Mermaid or PlantUML never fetch or evaluate it. The one
 * instance is reused (main thread: the probe showed ~60-200 ms for the example, so no Web Worker). A failed load is
 * dropped so the next render tries again.
 */
export function loadElk(): Promise<ELK> {
  elk ??= import("elkjs/lib/elk.bundled.js").then(
    (module) => new module.default(),
    (error: unknown) => {
      elk = null;
      throw error;
    },
  );
  return elk;
}
