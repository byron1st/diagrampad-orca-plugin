import { expect, test } from "vitest";
import { prepareSvg } from "../../export";
import { sanitizeSvg } from "../../sanitizeSvg";
import { renderCncWith } from "./renderCnc";
import { deps, expectExportable, renderOk } from "./testSupport";

/** Everything that could turn a label into markup, plus what XML 1.0 forbids: C0 controls, a lone surrogate, a surrogate pair (kept). */
const NASTY = `<script>alert(1)</script> & &amp; <img src=x onerror=y> "q" 's' ]]> <![CDATA[x]]> <!-- c --> <?pi?> \b\f\u0000\u0001\ud800 😀 end`;
const FORBIDDEN = ["\b", "\f", "\u0000", "\u0001", "\ud800"];
const strip = (s: string): string => FORBIDDEN.reduce((acc, c) => acc.split(c).join(""), s);

/** The DSL string literal that parses back to `value`. */
const lit = (value: string): string =>
  `"${value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .split("\b").join("\\b")
    .split("\f").join("\\f")}"`;

const SOURCE = `
component CT ${lit(`type ${NASTY}`)} { caption ${lit(`cap ${NASTY}`)}  desc ${lit(`tdesc ${NASTY}`)} }
connector KT ${lit(`ktype ${NASTY}`)} {
  caption ${lit("kcap {k}")}
  prop k: string = ${lit(`kval ${NASTY}`)}
  role a initiator ${lit(`role ${NASTY}`)} { desc ${lit(`roledesc ${NASTY}`)}  prop ${lit(`p<q ${NASTY}`)} = ${lit(`v ${NASTY}`)} }
  role b responder
}
A : CT ${lit(`title ${NASTY}`)} {
  desc ${lit(`desc ${NASTY}`)}
  prop note = ${lit(`note ${NASTY}`)}
  port p ${lit(`port ${NASTY}`)} { desc ${lit(`portdesc ${NASTY}`)} }
}
Z : component { port z }
K1 : KT ${lit(`k1 ${NASTY}`)}
attach A.p -- K1.a
attach Z.z -- K1.b
`;
const { svg, doc } = await renderOk(SOURCE);
const html = new DOMParser().parseFromString(prepareSvg(svg).xml, "text/html");

/** Text and tooltip of a group in both parsers: the XML one (export, PNG) and the HTML one (Preview inserts the markup). */
function read(id: string): { text: string[]; tip: string }[] {
  return [doc, html].map((d) => {
    const g = d.querySelector(`g[data-id="${id}"]`);
    if (!g) throw new Error(`no group ${id}`);
    return { text: [...g.querySelectorAll("text")].map((t) => t.textContent ?? ""), tip: g.querySelector(":scope > title")?.textContent ?? "" };
  });
}

test("the SVG with every hostile label is exportable", () => {
  expectExportable(svg);
  expect(svg).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/); // eslint-disable-line no-control-regex
  expect(svg).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  expect(svg).not.toContain("<![CDATA[");
  expect(svg).not.toContain("<!--");
  expect(svg).not.toContain("<?pi");
});

test("nothing but drawing elements exists: no script, image, foreignObject, style or comment", () => {
  for (const d of [doc, html]) {
    expect(d.querySelector("script, img, foreignObject, style, image, use, a")).toBeNull();
    expect(d.querySelectorAll("svg")).toHaveLength(1);
  }
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_PROCESSING_INSTRUCTION | NodeFilter.SHOW_CDATA_SECTION);
  expect(walker.nextNode()).toBeNull();
  for (const el of doc.querySelectorAll("*")) for (const attr of el.attributes) expect(attr.name, `${el.localName}@${attr.name}`).not.toMatch(/^on/i);
});

test("a component title and stereotype are the label text, quotes and markup included, in both parsers", () => {
  for (const { text, tip } of read("A")) {
    expect(text).toEqual([strip(`title ${NASTY}`), strip(`«type ${NASTY}»`)]);
    expect(tip.split("\n")).toEqual([strip(`title ${NASTY}`), strip(`desc ${NASTY}`), strip(`cap ${NASTY}`), `note = ${JSON.stringify(strip(`note ${NASTY}`))}`]);
  }
});

test("a connector header and its tooltip (name, caption with the substituted prop, then props)", () => {
  for (const { text, tip } of read("K1")) {
    expect(text).toEqual([strip(`k1 ${NASTY} · ktype ${NASTY}`)]);
    expect(tip.split("\n")).toEqual([strip(`k1 ${NASTY} · ktype ${NASTY}`), strip(`kcap kval ${NASTY}`), `k = ${JSON.stringify(strip(`kval ${NASTY}`))}`]);
  }
});

test("port and role names and their tooltips", () => {
  for (const { text, tip } of read("A.p")) {
    expect(text).toEqual([strip(`port ${NASTY}`)]);
    expect(tip.split("\n")).toEqual([strip(`port ${NASTY}`), strip(`portdesc ${NASTY}`)]);
  }
  for (const { text, tip } of read("K1.a")) {
    expect(text).toEqual([strip(`role ${NASTY}`)]);
    expect(tip.split("\n")).toEqual([strip(`role ${NASTY}`), strip(`roledesc ${NASTY}`), `${strip(`p<q ${NASTY}`)} = ${JSON.stringify(strip(`v ${NASTY}`))}`]);
  }
});

test("a prop value loses forbidden characters like every other text, before it is quoted", () => {
  const tip = read("A")[0].tip;
  expect(tip).not.toMatch(/\\(b|f|u0000|u0001|ud800)/);
});

test("a font family with quotes and markup characters stays an attribute value", async () => {
  const hostile = { sans: `"Inter Var", 'Segoe UI', sans-serif`, mono: `Mono <b>&</b> "x"` };
  const out = await renderCncWith("A : component { port p }", "light", { ...deps, fonts: hostile });
  if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
  expectExportable(out.svg);
  const parsed = new DOMParser().parseFromString(out.svg, "image/svg+xml");
  expect(parsed.querySelector('g[data-id="A"] text')?.getAttribute("font-family")).toBe(hostile.sans);
  expect(parsed.querySelector('g[data-id="A.p"] text')?.getAttribute("font-family")).toBe(hostile.mono);
  expect(parsed.querySelector("b")).toBeNull();
});

test("the sanitizer leaves the renderer's output as it is (it removes nothing the renderer meant to draw)", () => {
  const reparsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(sanitizeSvg(reparsed)).toBe(svg);
});
