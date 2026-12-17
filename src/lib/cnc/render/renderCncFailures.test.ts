import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { renderCnc as exported } from "../index";
import { loadElk } from "./elkLoader";
import { FAILURE_PREFIX, renderCnc, renderCncWith, type CncRenderDeps } from "./renderCnc";
import { deps, expectExportable } from "./testSupport";

const SOURCE = "component T\nA : T { port p }\nB : T { port q }";
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function elkWith(layout: (graph: ElkNode) => Promise<ElkNode>): ELK {
  // The real signature is generic in the graph's type; these stubs only ever see the renderer's ElkNode.
  return { layout: layout as ELK["layout"], knownLayoutAlgorithms: async () => [], knownLayoutOptions: async () => [], knownLayoutCategories: async () => [], terminateWorker: () => {} };
}
const withElk = (elk: ELK): CncRenderDeps => ({ ...deps, loadElk: async () => elk });

/** The one diagnostic of a failed render: an error with a message and no position at all, starting with the stable prefix. */
async function failure(d: CncRenderDeps): Promise<string> {
  const out = await renderCncWith(SOURCE, "light", d);
  if (out.ok) throw new Error("expected a failure");
  expect(out.diagnostics).toHaveLength(1);
  const [only] = out.diagnostics;
  expect(only.severity).toBe("error");
  expect(only).toStrictEqual({ severity: "error", message: only.message });
  expect(only.message.startsWith(FAILURE_PREFIX)).toBe(true);
  return only.message.slice(FAILURE_PREFIX.length);
}

describe("layout failures", () => {
  test("a layout that throws synchronously is the same single error", async () => {
    const cause = new Error("sync boom");
    expect(await failure(withElk(elkWith(() => { throw cause; })))).toBe("sync boom");
    expect(log).toHaveBeenCalledWith(expect.any(String), cause);
  });

  test("something thrown that is not an Error becomes its text", async () => {
    expect(await failure(withElk(elkWith(() => Promise.reject("just text"))))).toBe("just text");
    expect(log).toHaveBeenCalledWith(expect.any(String), "just text");
  });

  test("a layout that returns the graph unplaced is reported, not drawn as NaN", async () => {
    await failure(withElk(elkWith(async (graph) => graph)));
    expect(log).toHaveBeenCalledTimes(1);
  });

  test("a layout that places the nodes but routes no edge is reported", async () => {
    const source = "connector K { role a initiator  role b responder }\ncomponent T\nA : T { port p }\nK1 : K\nattach A.p -- K1.a";
    const real = await loadElk();
    const out = await renderCncWith(source, "light", withElk(elkWith(async (graph) => {
      const placed = await real.layout(graph);
      for (const edge of placed.edges ?? []) delete edge.sections;
      return placed;
    })));
    expect(out).toMatchObject({ ok: false, diagnostics: [{ severity: "error", message: expect.stringMatching(`^${FAILURE_PREFIX}`) }] });
    expect(log).toHaveBeenCalledTimes(1);
  });

  test("the parser's warnings stay in front of the layout error", async () => {
    const source = "connector K { role a initiator [1..*]  role b responder }\ncomponent T\nA : T { port p }\nK1 : K\nattach A.p -- K1.b";
    const out = await renderCncWith(source, "light", withElk(elkWith(() => Promise.reject(new Error("boom")))));
    if (out.ok) throw new Error("expected a failure");
    expect(out.diagnostics.map((d) => [d.severity, d.code])).toEqual([["warning", "W_MULT_MIN"], ["error", undefined]]);
    expect(out.diagnostics[1].message).toBe(`${FAILURE_PREFIX}boom`);
  });

  test("a source with parse errors returns its diagnostics without waiting for fonts", async () => {
    const loadFonts = vi.fn(async () => {});
    const out = await renderCncWith("A : Missing", "light", { ...deps, loadFonts });
    expect(out.ok).toBe(false);
    expect(loadFonts).not.toHaveBeenCalled();
  });

  test("the fonts are awaited before measuring, and the time they take counts in ms", async () => {
    const order: string[] = [];
    const measured = vi.fn((...args: Parameters<typeof deps.measure>) => (order.push("measure"), deps.measure(...args)));
    const out = await renderCncWith(SOURCE, "light", {
      ...deps,
      measure: measured,
      loadFonts: async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        order.push("fonts");
      },
    });
    if (!out.ok) throw new Error("expected a render");
    expect(order[0]).toBe("fonts");
    expect(out.ms).toBeGreaterThanOrEqual(25);
  });

  test("a font loader that rejects is an error of the render, not a rejection", async () => {
    await failure({ ...deps, loadFonts: () => Promise.reject(new Error("fonts")) });
  });

  test("the loader is not asked again for a source that fails to parse, and a parse error is not logged", async () => {
    const load = vi.fn(deps.loadElk);
    const out = await renderCncWith("A : Missing", "light", { ...deps, loadElk: load });
    expect(out.ok).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("loader failures", () => {
  test("a loader that rejects once gives one error, and the next render of the same source succeeds", async () => {
    let attempts = 0;
    const flaky: CncRenderDeps = {
      ...deps,
      loadElk: () => (++attempts === 1 ? Promise.reject(new Error("chunk failed")) : loadElk()),
    };
    expect(await failure(flaky)).toBe("chunk failed");
    expect(log).toHaveBeenCalledTimes(1);
    const second = await renderCncWith(SOURCE, "light", flaky);
    expect(second).toMatchObject({ ok: true, diagnostics: [] });
    if (second.ok) expectExportable(second.svg);
    expect(attempts).toBe(2);
  });

  test("a loader that throws synchronously is caught too", async () => {
    expect(await failure({ ...deps, loadElk: () => { throw new Error("no import"); } })).toBe("no import");
  });
});

describe("measurer failures", () => {
  test("a measurer that throws (no canvas) is one positionless error, before ELK is loaded", async () => {
    const load = vi.fn(deps.loadElk);
    const cause = new Error("Canvas 2D context is unavailable, so text cannot be measured");
    const message = await failure({
      ...deps,
      loadElk: load,
      measure: () => {
        throw cause;
      },
    });
    expect(message).toBe(cause.message);
    expect(load).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.any(String), cause);
  });

  test("a model with nothing to measure never touches the measurer", async () => {
    const measure = vi.fn(deps.measure);
    await renderCncWith("", "light", { ...deps, measure });
    expect(measure).not.toHaveBeenCalled();
  });
});

describe("renderCnc in the browser configuration", () => {
  test("is the function the cnc entry exports", () => {
    expect(exported).toBe(renderCnc);
  });

  test("without a canvas 2D context (jsdom) it reports one error and does not fall back to guessed sizes", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const out = await renderCnc(SOURCE, "light");
    expect(out).toStrictEqual({ ok: false, diagnostics: [{ severity: "error", message: expect.stringContaining("Canvas 2D context is unavailable") }] });
    expect(log).toHaveBeenCalledTimes(1);
  });

  test("with a canvas it measures in the frame's fonts and draws with real elkjs", async () => {
    document.documentElement.style.setProperty("--orca-font-mono", '"Frame Mono", monospace');
    try {
      const fontsSeen: string[] = [];
      const context = {
        set font(value: string) {
          fontsSeen.push(value);
        },
        measureText: (text: string) => ({ width: text.length * 6 }),
      };
      vi.stubGlobal("OffscreenCanvas", undefined);
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
      const out = await renderCnc(SOURCE, "light");
      if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
      expectExportable(out.svg);
      expect(out.diagnostics).toEqual([]);
      expect(fontsSeen.some((f) => f.includes("Frame Mono"))).toBe(true);
      expect(out.svg).toContain("&quot;Frame Mono&quot;");
      expect(out.svg).not.toMatch(/Test Sans/);
      expect(log).not.toHaveBeenCalled();
    } finally {
      document.documentElement.style.removeProperty("--orca-font-mono");
    }
  });
});
