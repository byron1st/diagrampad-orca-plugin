import { describe, expect, test } from "vitest";
import { renderCncWith } from "./renderCnc";
import { BIND_PREFIX } from "./graph";
import { deps, expectExportable, renderOk } from "./testSupport";
import { SIZES } from "./theme";

const K = `connector K { role a initiator  role b responder }\ncomponent T\n`;
const texts = (el: ParentNode): string[] => [...el.querySelectorAll("text")].map((t) => t.textContent ?? "");
const group = (doc: Document, id: string): Element => {
  const g = doc.querySelector(`g[data-id="${id}"]`);
  if (!g) throw new Error(`no group ${id}`);
  return g;
};

describe("small models", () => {
  test("a single component without ports: one box, no symbols, no lines", async () => {
    const { svg, doc } = await renderOk("component T\nA : T");
    expectExportable(svg);
    expect(doc.querySelectorAll("g.cnc-component")).toHaveLength(1);
    expect(texts(group(doc, "A"))).toEqual(["A", "«T»"]);
    expect(doc.querySelectorAll("g.cnc-port, g.cnc-role, g.cnc-connector, g.cnc-composite, path, g.cnc-edges > *")).toHaveLength(0);
  });

  test("an untyped component has no stereotype line", async () => {
    const { svg, doc } = await renderOk("A : component");
    expectExportable(svg);
    expect(texts(group(doc, "A"))).toEqual(["A"]);
    expect(group(doc, "A").querySelector("rect")?.getAttribute("height")).toBe("64");
  });

  test("an untyped composite reads «composite» in its header and holds its children inside", async () => {
    const { svg, doc } = await renderOk("P : component { port p  C : component { port q }  bind p -> C.q }");
    expectExportable(svg);
    const p = group(doc, "P");
    expect(p.getAttribute("class")).toBe("cnc-composite");
    expect(texts(p)).toEqual([]);
    expect([...doc.querySelectorAll("g.cnc-composite-title")].map(texts)).toEqual([["P«composite»"]]);
    expect(group(doc, "P/C").getAttribute("class")).toBe("cnc-component");
    expect(doc.querySelectorAll(`path[data-id^="${BIND_PREFIX}"]`)).toHaveLength(1);
  });

  test("a connector without attachments draws its pill and role symbols and no line", async () => {
    const { svg, doc } = await renderOk(`${K}K1 : K`);
    expectExportable(svg);
    expect(texts(group(doc, "K1"))).toEqual(["K1 · K"]);
    expect(group(doc, "K1.a").querySelector("circle")).not.toBeNull();
    expect(texts(group(doc, "K1.b"))).toEqual(["b"]);
    expect(doc.querySelectorAll("path, g.cnc-edges > *")).toHaveLength(0);
  });

  test("an untyped connector with one role", async () => {
    const { svg, doc } = await renderOk("k : connector { role a initiator }");
    expectExportable(svg);
    expect(texts(group(doc, "k"))).toEqual(["k"]);
  });

  test("an unattached port beside an attached one", async () => {
    const { svg, doc } = await renderOk(`${K}A : T { port used  port idle }\nB : T { port q }\nK1 : K\nattach A.used -- K1.a\nattach B.q -- K1.b`);
    expectExportable(svg);
    expect(doc.querySelectorAll("path")).toHaveLength(2);
    expect(group(doc, "A.idle").querySelector("rect")).not.toBeNull();
  });
});

describe("inline connectors", () => {
  test("an inline connector inside a composite is a child of it, directed left to right", async () => {
    const { svg, doc } = await renderOk(`${K}P : T { A : T { port o }  B : T { port i }  A.o -[x]-> B.i }`);
    expectExportable(svg);
    expect(group(doc, "P/x").getAttribute("class")).toBe("cnc-connector");
    expect(texts(group(doc, "P/x"))).toEqual(["x"]);
    expect([...doc.querySelectorAll("path")].map((p) => p.getAttribute("data-id")).sort()).toEqual(["P/A.o--P/x.a", "P/B.i--P/x.b"]);
    // The composite is a box around all three.
    const box = (id: string) => {
      const r = group(doc, id).querySelector("rect");
      return { x: Number(r?.getAttribute("x")), y: Number(r?.getAttribute("y")), w: Number(r?.getAttribute("width")), h: Number(r?.getAttribute("height")) };
    };
    const outer = box("P");
    for (const id of ["P/A", "P/B", "P/x"]) {
      const inner = box(id);
      expect(inner.x, id).toBeGreaterThanOrEqual(outer.x);
      expect(inner.y, id).toBeGreaterThanOrEqual(outer.y);
      expect(inner.x + inner.w, id).toBeLessThanOrEqual(outer.x + outer.w);
      expect(inner.y + inner.h, id).toBeLessThanOrEqual(outer.y + outer.h);
    }
  });

  test("a typed inline connector with a label, caption and props keeps them in its header and tooltip", async () => {
    const { svg, doc } = await renderOk(`${K}A : T { port o }\nB : T { port i }\nA.o -[c : K "Link"]-> B.i { caption "hello {n}"  prop n = 3 }`);
    expectExportable(svg);
    expect(texts(group(doc, "c"))).toEqual(["Link · K"]);
    expect(group(doc, "c").querySelector(":scope > title")?.textContent).toBe("Link · K\nhello 3\nn = 3");
  });
});

describe("multiplicity", () => {
  const many = (n: number) => {
    const ports = Array.from({ length: n }, (_, i) => `C${i} : T { port p }`).join("\n");
    const attaches = Array.from({ length: n }, (_, i) => `attach C${i}.p -- K1.pub`).join("\n");
    return `connector Bus { role pub initiator [*]  role sub responder [*] }\ncomponent T\n${ports}\nK1 : Bus\n${attaches}`;
  };

  test.each([
    [1, "pub"],
    [2, "pub ×2"],
    [3, "pub ×3"],
    [12, "pub ×12"],
  ])("an unbounded role with %i attachments is labelled %j", async (n, label) => {
    const { svg, doc } = await renderOk(many(n));
    expectExportable(svg);
    expect(texts(group(doc, "K1.pub"))).toEqual([label]);
    // An unattached role has no ×N.
    expect(texts(group(doc, "K1.sub"))).toEqual(["sub"]);
  });

  test("attachments that meet on one role are merged by junction dots", async () => {
    const { doc } = await renderOk(many(12));
    expect(doc.querySelectorAll("path")).toHaveLength(12);
    expect(doc.querySelectorAll("g.cnc-edges > circle").length).toBeGreaterThanOrEqual(1);
  });

  test("a duplicated attach counts once", async () => {
    const { doc, outcome } = await renderOk(`${K}A : T { port p }\nB : T { port q }\nK1 : K\nattach A.p -- K1.a\nattach A.p -- K1.a\nattach B.q -- K1.b`);
    expect(outcome.diagnostics.map((d) => d.code)).toEqual(["W_DUP_ATTACH"]);
    expect(texts(group(doc, "K1.a"))).toEqual(["a"]);
    expect(doc.querySelectorAll("path")).toHaveLength(2);
  });
});

describe("deep nesting", () => {
  /** L0 { L1 { ... L9 { A -> B inline } } }, each level binding its port to the next level's. */
  const levels = 10;

  test("10 levels render with the children inside their parents and a bind per level", async () => {
    // Build by path: L0/L1/.../L9, with the leaf pair in L9.
    let inner = `A : T { port o }  B : T { port i }  A.o -[leafLink]-> B.i`;
    for (let i = levels - 1; i >= 0; i--) inner = `L${i} : T { port p  ${inner}  ${i === levels - 1 ? "" : `bind p -> L${i + 1}.p`} }`;
    const { svg, doc } = await renderOk(`${K}${inner}`);
    expectExportable(svg);
    let path = "L0";
    let parentRect = group(doc, path).querySelector("rect");
    expect(group(doc, path).getAttribute("class")).toBe("cnc-composite");
    for (let i = 1; i < levels; i++) {
      path += `/L${i}`;
      const rect = group(doc, path).querySelector("rect");
      const [px, py, pw, ph] = ["x", "y", "width", "height"].map((a) => Number(parentRect?.getAttribute(a)));
      const [x, y, w, h] = ["x", "y", "width", "height"].map((a) => Number(rect?.getAttribute(a)));
      expect(x, path).toBeGreaterThan(px);
      expect(y, path).toBeGreaterThan(py);
      expect(x + w, path).toBeLessThan(px + pw);
      expect(y + h, path).toBeLessThan(py + ph);
      parentRect = rect;
    }
    expect(doc.querySelectorAll(`path[data-id^="${BIND_PREFIX}"]`)).toHaveLength(levels - 1);
    expect(group(doc, `${path}/leafLink`).getAttribute("class")).toBe("cnc-connector");
    expect(doc.querySelectorAll("g.cnc-composite")).toHaveLength(levels);
  }, 30_000);
});

describe("determinism", () => {
  const sources = {
    one: `${K}A : T { port o }\nB : T { port i }\nK1 : K\nattach A.o -- K1.a\nattach B.i -- K1.b`,
    two: `P : component { port p  C : component { port q }  bind p -> C.q }`,
  };

  test("the same source gives the same SVG, also after other renders and in parallel", async () => {
    const first = { one: (await renderOk(sources.one)).svg, two: (await renderOk(sources.two)).svg };
    expect(first.one).not.toBe(first.two);
    expect((await renderOk(sources.one)).svg).toBe(first.one);
    const [a, b, c] = await Promise.all([renderOk(sources.one), renderOk(sources.two), renderOk(sources.one)]);
    expect([a.svg, b.svg, c.svg]).toEqual([first.one, first.two, first.one]);
  });

  test("the SVG does not depend on time: only ms differs", async () => {
    const a = await renderCncWith(sources.one, "light", deps);
    const b = await renderCncWith(sources.one, "light", deps);
    if (!a.ok || !b.ok) throw new Error("expected renders");
    expect(a.svg).toBe(b.svg);
    expect(Number.isInteger(a.ms)).toBe(true);
    expect(a.ms).toBeGreaterThanOrEqual(0);
  });
});

describe("warnings only", () => {
  test("every warning comes back with its code and position, and the SVG is still drawn", async () => {
    const source = `${K}A : T { port p }\nB : T { port q }\nK1 : K { caption "{missing}" }\nattach A.p -- K1.a\nattach A.p -- K1.a\nattach B.q -- K1.b`;
    const { svg, outcome } = await renderOk(source);
    expectExportable(svg);
    expect(outcome.diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ["warning", "W_CAPTION_PROP"],
      ["warning", "W_DUP_ATTACH"],
    ]);
    for (const d of outcome.diagnostics) {
      expect(d.from?.line).toBeGreaterThan(0);
      expect(d.to?.line).toBeGreaterThan(0);
    }
  });
});

test("a connector grown for many roles keeps the default corner radius, so it stays a rounded box", async () => {
  const roles = ["a", "b", "c", "d", "e", "f"];
  const source = `connector M { ${roles.map((r, i) => `role ${r} ${i % 2 ? "responder" : "initiator"}`).join("  ")} }\nM1 : M\n${roles
    .map((r, i) => `L${i} : component { port x }\nattach L${i}.x -- M1.${r}`)
    .join("\n")}\n`;
  const { svg, doc } = await renderOk(source);
  expectExportable(svg);
  const pill = group(doc, "M1").querySelector("rect");
  expect(Number(pill?.getAttribute("height"))).toBeGreaterThan(SIZES.connectorHeight);
  expect(pill?.getAttribute("rx")).toBe(String(SIZES.connectorHeight / 2));
});
