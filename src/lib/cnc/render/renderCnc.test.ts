import type { ELK } from "elkjs/lib/elk-api";
import { expect, test, vi } from "vitest";
import { pngSize } from "../../export";
import { parseCnc } from "../index";
import { EXAMPLE } from "../testSupport";
import { loadElk } from "./elkLoader";
import { FAILURE_PREFIX, renderCncWith, type CncRenderDeps } from "./renderCnc";
import { fonts, measure } from "./testSupport";

const real: CncRenderDeps = { measure, fonts, loadElk };

// AC-1
test("a source with errors returns the parser's diagnostics and never loads ELK", async () => {
  const source = "A : Missing";
  const expected = parseCnc(source).diagnostics;
  expect(expected.some((d) => d.severity === "error")).toBe(true);
  const load = vi.fn(loadElk);
  expect(await renderCncWith(source, "light", { ...real, loadElk: load })).toEqual({ ok: false, diagnostics: expected });
  expect(load).not.toHaveBeenCalled();
});

test("a source with only warnings renders and carries the warnings", async () => {
  const source = "connector K { role a initiator [1..*]  role b responder }\ncomponent T\nA : T { port p }\nK1 : K\nattach A.p -- K1.b";
  const out = await renderCncWith(source, "light", real);
  if (!out.ok) throw new Error(`expected success: ${JSON.stringify(out.diagnostics)}`);
  expect(out.diagnostics.map((d) => [d.severity, d.code])).toEqual([["warning", "W_MULT_MIN"]]);
  expect(out.svg).toContain("<svg");
  expect(out.ms).toBeGreaterThanOrEqual(0);
});

test("the example renders without diagnostics", async () => {
  const out = await renderCncWith(EXAMPLE, "light", real);
  expect(out).toMatchObject({ ok: true, diagnostics: [] });
});

test("an ELK failure is one error without a position, and its cause is logged", async () => {
  const cause = new Error("elk exploded");
  const elk: ELK = {
    layout: () => Promise.reject(cause),
    knownLayoutAlgorithms: async () => [],
    knownLayoutOptions: async () => [],
    knownLayoutCategories: async () => [],
    terminateWorker: () => {},
  };
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const out = await renderCncWith(EXAMPLE, "light", { ...real, loadElk: async () => elk });
  expect(out).toEqual({ ok: false, diagnostics: [{ severity: "error", message: `${FAILURE_PREFIX}elk exploded` }] });
  expect(log).toHaveBeenCalledWith(expect.any(String), cause);
});

// AC-4
test("labels stay text: no markup, a viewBox, no outside references", async () => {
  const source = String.raw`A : component "<script>alert(1)</script> & \"q\"" { port p "<img src=x onerror=y>" }`;
  const out = await renderCncWith(source, "light", real);
  if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
  const doc = new DOMParser().parseFromString(out.svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelector("script, img, foreignObject")).toBeNull();
  expect(doc.querySelector('g[data-id="A"] text')?.textContent).toBe('<script>alert(1)</script> & "q"');
  expect(doc.querySelector('g[data-id="A.p"] text')?.textContent).toBe("<img src=x onerror=y>");
  expect(doc.documentElement.getAttribute("viewBox")).toMatch(/^0 0 \d+ \d+$/);
  expect(pngSize(out.svg)).not.toBeNull();
  expect(out.svg).not.toMatch(/href|url\(|@font-face/i);
});

test("characters XML 1.0 forbids do not reach the SVG", async () => {
  const out = await renderCncWith(String.raw`A : component "a\b\fb" { desc "x\bx" }`, "light", real);
  if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
  const doc = new DOMParser().parseFromString(out.svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelector('g[data-id="A"] text')?.textContent).toBe("ab");
  // eslint-disable-next-line no-control-regex
  expect(out.svg).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
});

// SPEC-3 / AC-1: the scheme changes the colors and nothing else; the outcome says which scheme it drew.
test("a dark render has the dark colors, the same geometry as light, and says it is dark", async () => {
  const light = await renderCncWith(EXAMPLE, "light", real);
  const dark = await renderCncWith(EXAMPLE, "dark", real);
  if (!light.ok || !dark.ok) throw new Error("expected both to render");
  expect([light.scheme, dark.scheme]).toEqual(["light", "dark"]);
  const doc = new DOMParser().parseFromString(dark.svg, "image/svg+xml");
  // The paper is drawn first, in the dark paper color.
  expect(doc.documentElement.firstElementChild?.getAttribute("fill")).toBe("#18181B");
  expect(dark.svg).not.toContain("#FFFFFF");
  expect(dark.svg).not.toContain("#f3f4f6");
  // Layout does not depend on the scheme: the SVGs differ in colors only.
  const colorless = (svg: string) => svg.replace(/#[0-9a-fA-F]{6}/g, "#");
  expect(colorless(dark.svg)).toBe(colorless(light.svg));
});
