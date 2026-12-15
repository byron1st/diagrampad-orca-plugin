import { expect, test } from "vitest";
import { BIND_PREFIX } from "./graph";
import { expectExportable, renderOk } from "./testSupport";
import { BIND_DASH, DASHES, SIZES, cncColors } from "./theme";

const COLORS = cncColors("light");

const STROKE = String(SIZES.stroke);

const SOURCE = `
component Plain { styles { fill: "#ff0000"  stroke: "#00aa00"  strokeWidth: 4  dash: dotted } }
component Neg { styles { strokeWidth: -3 } }
component Dash { styles { dash: dashed } }
component Frame { styles { stroke: "#cc00cc"  dash: dashed } }
connector Fancy { styles { fill: "#abcdef"  stroke: "#cc0000"  strokeWidth: 3  dash: dotted }
  role a initiator [*]  role b responder [*] }
connector NegK { styles { strokeWidth: -5 }  role a initiator  role b responder }
connector WidthOnly { styles { strokeWidth: 2 }  role a initiator  role b responder }
connector Plainer { role a initiator  role b responder }

A : Plain { port p }
B : Plain { port p }
N : Neg { port p  port q }
D : Dash { port p  port q }
Box : Frame { port bp  Inner : Plain { port ip }  bind bp -> Inner.ip }
F1 : Fancy
F2 : NegK
F3 : WidthOnly
F4 : Plainer
attach A.p, B.p -- F1.a
attach D.p -- F1.b
attach N.p -- F2.a
attach D.q -- F2.b
attach N.q -- F3.a
attach Box.bp -- F3.b
attach A.p -- F4.a
`;
const { svg, doc } = await renderOk(SOURCE);

const group = (id: string): Element => {
  const g = doc.querySelector(`g[data-id="${id}"]`);
  if (!g) throw new Error(`no group ${id}`);
  return g;
};
const attrs = (el: Element | null, names: string[]): (string | null)[] => names.map((n) => el?.getAttribute(n) ?? null);
const BORDER = ["fill", "stroke", "stroke-width", "stroke-dasharray"];
const line = (id: string): Element => {
  const path = doc.querySelector(`path[data-id="${id}"]`);
  if (!path) throw new Error(`no line ${id}`);
  return path;
};

test("the SVG is exportable", () => {
  expectExportable(svg);
});

test("a component type's fill, stroke, strokeWidth and dash override the box", () => {
  expect(attrs(group("A").querySelector("rect"), BORDER)).toEqual(["#ff0000", "#00aa00", "4", DASHES.dotted]);
  expect(attrs(group("D").querySelector("rect"), BORDER)).toEqual([COLORS.paper, COLORS.border, STROKE, DASHES.dashed]);
});

test("a negative strokeWidth is clamped to 0 on a component box and on a connector pill", () => {
  expect(group("N").querySelector("rect")?.getAttribute("stroke-width")).toBe("0");
  expect(group("F2").querySelector("rect")?.getAttribute("stroke-width")).toBe("0");
});

test("a composite takes its type's stroke and dash and keeps the composite background", () => {
  expect(attrs(group("Box").querySelector("rect"), BORDER)).toEqual([COLORS.composite, "#cc00cc", STROKE, DASHES.dashed]);
});

test("a connector type's stroke, width and dash apply to the pill and to every attachment line, whichever way it runs", () => {
  expect(attrs(group("F1").querySelector("rect"), BORDER)).toEqual(["#abcdef", "#cc0000", "3", DASHES.dotted]);
  // port to role (initiator) and role to port (responder)
  for (const id of ["A.p--F1.a", "B.p--F1.a", "D.p--F1.b"]) expect(attrs(line(id), ["stroke", "stroke-width", "stroke-dasharray"]), id).toEqual(["#cc0000", "3", DASHES.dotted]);
});

test("a negative connector strokeWidth is clamped on its attachment lines too", () => {
  for (const id of ["N.p--F2.a", "D.q--F2.b"]) expect(line(id).getAttribute("stroke-width"), id).toBe("0");
});

test("a connector type with only a width keeps the default grey and solid line", () => {
  for (const id of ["N.q--F3.a", "Box.bp--F3.b"]) expect(attrs(line(id), ["stroke", "stroke-width", "stroke-dasharray"]), id).toEqual([COLORS.muted, "2", null]);
});

test("a connector without styles draws default lines, and one connector's style does not leak into another's", () => {
  expect(attrs(line("A.p--F4.a"), ["stroke", "stroke-width", "stroke-dasharray"])).toEqual([COLORS.muted, STROKE, null]);
  expect(attrs(group("F4").querySelector("rect"), BORDER)).toEqual([COLORS.connector, COLORS.muted, STROKE, null]);
});

test("a junction dot has the colour of the line it sits on", () => {
  const dots = [...doc.querySelectorAll("g.cnc-edges > circle")];
  expect(dots.length).toBeGreaterThan(0);
  for (const dot of dots) {
    let owner = dot.previousElementSibling;
    while (owner && owner.localName === "circle") owner = owner.previousElementSibling;
    expect(dot.getAttribute("fill")).toBe(owner?.getAttribute("stroke"));
  }
});

test("port and role symbols keep the notation's colours whatever the type says", () => {
  for (const id of ["A.p", "Box/Inner.ip", "Box.bp"]) expect(attrs(group(id).querySelector("rect"), ["fill", "stroke", "stroke-dasharray"]), id).toEqual([COLORS.border, null, null]);
  for (const id of ["F1.a", "F1.b", "F2.a"]) expect(attrs(group(id).querySelector("circle"), ["fill", "stroke", "stroke-width", "stroke-dasharray"]), id).toEqual([COLORS.paper, COLORS.muted, STROKE, null]);
});

test("binding lines stay blue and dotted whatever the composite's style says", () => {
  const bind = doc.querySelector(`path[data-id="${BIND_PREFIX}Box.bp--Box/Inner.ip"]`);
  expect(attrs(bind, ["stroke", "stroke-width", "stroke-dasharray"])).toEqual([COLORS.accent, STROKE, BIND_DASH]);
});

test("text colours do not follow the style: titles stay ink on a red box", () => {
  expect(group("A").querySelector("text")?.getAttribute("fill")).toBe(COLORS.ink);
});
