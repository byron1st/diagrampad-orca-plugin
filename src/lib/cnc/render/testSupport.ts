import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import { expect } from "vitest";
import { pngSize, prepareSvg } from "../../export";
import type { RenderOutcome } from "../../syntax";
import { parseCnc } from "../parse";
import type { CncModel } from "../model";
import { EXAMPLE } from "../testSupport";
import { loadElk } from "./elkLoader";
import { buildElkGraph, isBindEdge } from "./graph";
import type { Measure } from "./measure";
import { renderCncWith, type CncRenderDeps } from "./renderCnc";
import type { Fonts } from "./theme";

/** Test support only. jsdom has no canvas 2D, so text is measured with a fixed advance per character (mono wider). */
export const measure: Measure = (text, style) => text.length * style.size * (style.font === "mono" ? 0.6 : 0.55);
export const fonts: Fonts = { sans: "Test Sans, sans-serif", mono: "Test Mono, monospace" };

export function modelOf(source: string): CncModel {
  const { model } = parseCnc(source);
  if (!model) throw new Error("expected a model");
  return model;
}

/** The DSL chapter 2 example, parsed, and laid out by the real elkjs (it runs in jsdom and node). */
export async function laidOutExample(): Promise<{ model: CncModel; layout: ElkNode }> {
  const model = modelOf(EXAMPLE);
  // elkjs fills the graph it is given in place, so tests that read the input graph build their own.
  return { model, layout: await (await loadElk()).layout(buildElkGraph(model, measure)) };
}

export const deps: CncRenderDeps = { measure, fonts, loadElk };

/** Graph helpers shared by the graph tests. */
export const allNodes = (node: ElkNode): ElkNode[] => [node, ...(node.children ?? []).flatMap(allNodes)];
export function findNode(graph: ElkNode, id: string): ElkNode {
  const found = allNodes(graph).find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}
export const flow = (e: ElkExtendedEdge): string => `${e.sources[0]} -> ${e.targets[0]}`;
export const flows = (edges: ElkExtendedEdge[] | undefined): string[] => (edges ?? []).map(flow);
/** The directions of the bind edges in a composite's own edge list. */
export const bindFlows = (graph: ElkNode, id: string): string[] => flows(findNode(graph, id).edges?.filter(isBindEdge));

/** Renders with the real elkjs and the fixed-width measurer; fails the test with the diagnostics when the render is not ok. */
export async function renderOk(source: string): Promise<{ svg: string; doc: Document; outcome: Extract<RenderOutcome, { ok: true }> }> {
  const outcome = await renderCncWith(source, "light", deps);
  if (!outcome.ok) throw new Error(`expected a render: ${JSON.stringify(outcome.diagnostics)}`);
  return { svg: outcome.svg, doc: new DOMParser().parseFromString(outcome.svg, "image/svg+xml"), outcome };
}

/** What every SVG of the renderer must satisfy: well-formed XML, a finite positive viewBox, accepted by the exporters, no outside references. */
export function expectExportable(svg: string): void {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror"), "parsererror").toBeNull();
  expect(doc.documentElement.localName).toBe("svg");
  const viewBox = doc.documentElement.getAttribute("viewBox")?.split(" ").map(Number) ?? [];
  expect(viewBox, "viewBox").toHaveLength(4);
  expect(viewBox.every(Number.isFinite), `viewBox ${viewBox.join(" ")}`).toBe(true);
  expect(viewBox[2]).toBeGreaterThan(0);
  expect(viewBox[3]).toBeGreaterThan(0);
  expect(pngSize(svg)).toEqual({ width: Math.ceil(viewBox[2] * 2), height: Math.ceil(viewBox[3] * 2) });
  expect(() => prepareSvg(svg)).not.toThrow();
  // Only attribute values: a label may legitimately say "undefined".
  for (const el of doc.querySelectorAll("*")) for (const attr of el.attributes) expect(attr.value, `${el.localName}@${attr.name}`).not.toMatch(/NaN|Infinity|undefined/);
  expect(svg).not.toMatch(/<script|<foreignObject|href=|url\(|@font-face/i);
}
