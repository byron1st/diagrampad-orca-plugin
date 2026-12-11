import type { RenderOptions } from "@plantuml/core";

type RenderToString = (lines: string[], options?: RenderOptions) => Promise<string>;

// The engine asks this for every script it wants to load. themes.js and openiconic.js are imported with the engine,
// so they are already registered; anything else (the stdlib: C4, AWS, …) is refused so it never reaches the network.
const BUNDLED = new Set(["themes.js", "openiconic.js"]);

function stdlibLoader(url: string, ok: () => void, fail: (message: string) => void): boolean {
  if (BUNDLED.has(url)) ok();
  else fail(`${url} is not available (emoji and the PlantUML standard library are not bundled)`);
  return true;
}

let engine: Promise<RenderToString> | null = null;

async function load(): Promise<RenderToString> {
  Object.assign(globalThis, { PLANTUML_STDLIB_LOADER: stdlibLoader });
  // Fetched in parallel; the engine only needs Viz.js by its first render.
  const [viz, , , { renderToString }] = await Promise.all([
    import("@plantuml/core/viz-global.js"),
    import("@plantuml/core/themes.js"),
    import("@plantuml/core/openiconic.js"),
    import("@plantuml/core"),
  ]);
  // Viz.js (Graphviz) is a UMD; bundled, it lands on the module's exports, which the engine reads from PLANTUML_VIZ.
  Object.assign(globalThis, { PLANTUML_VIZ: viz });
  return (lines, options) => new Promise((resolve, reject) => renderToString(lines, resolve, (message) => reject(new Error(message)), options));
}

/**
 * Loads the PlantUML engine once, on first use, so Mermaid-only sessions never fetch or evaluate it while browsing
 * (in production the service worker still precaches its files on the first visit, for offline use). A failed load stays failed:
 * the browser caches a failed module import, so only a reload can retry it (the error message says so).
 */
export function plantumlEngine(): Promise<RenderToString> {
  engine ??= load();
  return engine;
}
