import { expect, test } from "vitest";
import type { DiagramScheme } from "../../diagramTheme";
import { BIND_PREFIX } from "./graph";
import { renderCncWith } from "./renderCnc";
import { deps } from "./testSupport";
import { BIND_DASH, cncColors } from "./theme";

// A composite with a stereotype, ports, a role, a connector pill, a binding and one box with the author's own colors.
const SOURCE = `
component Svc "service"
component Own { styles { fill: "#E8F0FE"  stroke: "#1A73E8" } }
connector Link "link" { role a initiator  role b responder }
Box : Svc { port bp "in"  Inner : Svc { port ip }  bind bp -> Inner.ip }
O : Own { port op }
K : Link
attach Box.bp -- K.a
attach O.op -- K.b
`;

const AUTHOR_COLORS = ["#E8F0FE", "#1A73E8"];

async function draw(scheme: DiagramScheme): Promise<Document> {
  const out = await renderCncWith(SOURCE, scheme, deps);
  if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
  expect(out.scheme).toBe(scheme);
  return new DOMParser().parseFromString(out.svg, "image/svg+xml");
}

const group = (doc: Document, id: string): Element => {
  const g = doc.querySelector(`g[data-id="${id}"]`);
  if (!g) throw new Error(`no group ${id}`);
  return g;
};
const colorsOf = (el: Element | null): (string | null)[] => ["fill", "stroke"].map((name) => el?.getAttribute(name) ?? null);

test.each(["light", "dark"] as const)("every default color of a %s render comes from that scheme's colors", async (scheme) => {
  const doc = await draw(scheme);
  const allowed = new Set<string>([...Object.values(cncColors(scheme)), ...AUTHOR_COLORS]);
  const used = new Set<string>();
  for (const el of doc.querySelectorAll("[fill], [stroke]")) {
    for (const name of ["fill", "stroke"]) {
      const value = el.getAttribute(name);
      if (value !== null && value !== "none") used.add(value);
    }
  }
  expect([...used].filter((value) => !allowed.has(value))).toEqual([]);
  // Nothing of the other scheme leaks into it. A value both schemes use (light's composite is dark's ink) proves nothing, so it is left out.
  const own = Object.values(cncColors(scheme));
  const other = Object.values(cncColors(scheme === "dark" ? "light" : "dark")).filter((value) => !own.includes(value));
  expect([...used].filter((value) => other.includes(value))).toEqual([]);
});

test("a dark render gives each role its dark color", async () => {
  const doc = await draw("dark");
  const c = cncColors("dark");
  // The paper is the first element and covers the whole viewBox.
  expect(doc.documentElement.firstElementChild?.getAttribute("fill")).toBe(c.paper);
  // Composite background, plain component, connector pill.
  expect(group(doc, "Box").querySelector("rect")?.getAttribute("fill")).toBe(c.composite);
  expect(colorsOf(group(doc, "Box/Inner").querySelector("rect"))).toEqual([c.paper, c.border]);
  expect(colorsOf(group(doc, "K").querySelector("rect"))).toEqual([c.connector, c.muted]);
  // Titles are ink, stereotypes muted, connector header and port names the secondary text color.
  expect(group(doc, "Box/Inner").querySelector("text")?.getAttribute("fill")).toBe(c.ink);
  expect(group(doc, "K").querySelector("text")?.getAttribute("fill")).toBe(c.text);
  expect(group(doc, "Box.bp").querySelector("text")?.getAttribute("fill")).toBe(c.text);
  // Port square, role circle, binding line and attachment line.
  expect(group(doc, "Box.bp").querySelector("rect")?.getAttribute("fill")).toBe(c.border);
  expect(colorsOf(group(doc, "K.a").querySelector("circle"))).toEqual([c.paper, c.muted]);
  const bind = doc.querySelector(`path[data-id="${BIND_PREFIX}Box.bp--Box/Inner.ip"]`);
  expect([bind?.getAttribute("stroke"), bind?.getAttribute("stroke-dasharray")]).toEqual([c.accent, BIND_DASH]);
  expect(doc.querySelector('path[data-id="Box.bp--K.a"]')?.getAttribute("stroke")).toBe(c.muted);
});

test("the author's own colors survive a dark render", async () => {
  const doc = await draw("dark");
  expect(colorsOf(group(doc, "O").querySelector("rect"))).toEqual(AUTHOR_COLORS);
});
