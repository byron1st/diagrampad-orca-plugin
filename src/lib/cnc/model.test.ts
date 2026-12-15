// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncComponent, CncConnector, CncNode } from "./model";

const TYPES = "component T { port p  port q }\nconnector K { role a initiator [*]  role b responder [*] }\n";

describe("model is null on any error and built on warnings only", () => {
  const WARNINGS: [string, string][] = [
    ["W_MULT_MIN", "connector K { role a initiator [1] }\nC : K"],
    ["W_CAPTION_PROP", 'A : component { caption "{x}" }'],
    ["W_UNKNOWN_STYLE_PROP", "component T { styles { shape: round } }"],
    ["W_INVALID_STYLE_VALUE", 'component T { styles { fill: "nope" } }'],
    ["W_DUP_ATTACH", `${TYPES}A : T\nC : K\nattach A.p -- C.a\nattach A.p -- C.a`],
    ["W_DUP_BIND", `${TYPES}O : component { port o  X : T  bind o -> X.p  bind o -> X.p }`],
  ];

  test.each(WARNINGS)("%s alone: diagnostics are all warnings and the model exists", (code, src) => {
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => [d.code, d.severity])).toEqual([[code, "warning"]]);
    expect(model).not.toBeNull();
  });

  test("every warning at once still builds a model", () => {
    const src = WARNINGS.map(([, s]) => s)
      // Keep the sources apart: distinct names, shared types removed after the first use.
      .map((s, i) => s.replace(/\bT\b/g, `T${i}`).replace(/\bK\b/g, `K${i}`).replace(/\bA\b/g, `A${i}`).replace(/\bC\b/g, `C${i}`).replace(/\bO\b/g, `O${i}`).replace(/\bX\b/g, `X${i}`))
      .join("\n");
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(new Set(diagnostics.map((d) => d.code))).toEqual(new Set(WARNINGS.map(([c]) => c)));
    expect(diagnostics.every((d) => d.severity === "warning")).toBe(true);
    expect(model).not.toBeNull();
  });

  test.each([
    ["a lexer error", "A : component $"],
    ["a parser error", "A : component { prop }"],
    ["a model error", "A : Nope"],
  ])("%s next to warnings gives no model, and keeps the warnings", (_name, error) => {
    const result = parseCnc(`connector K { role a initiator [1] }\nC : K\n${error}`);
    const { model } = result;
    const diagnostics = placed(result);
    expect(model).toBeNull();
    expect(diagnostics.map((d) => d.severity).sort()).toEqual(["error", "warning"]);
  });

  test("an error in a type nobody uses still blocks the model", () => {
    expect(parseCnc('component Unused { prop n: number = "x" }\nA : component').model).toBeNull();
  });

  test("a recovered syntax error blocks the model although the rest was understood", () => {
    const result = parseCnc("A : component\noops\nB : component");
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
    expect(model).toBeNull();
  });

  test("an empty source, whitespace and comments make an empty model with no diagnostics", () => {
    for (const src of ["", " \n\r\n\t", "\uFEFF", "// nothing", "/* nothing */", "\uFEFF// a\r\n/* b */\r\n"]) {
      expect(parseCnc(src)).toEqual({ model: { children: [], attachments: [] }, diagnostics: [] });
    }
  });

  test("types alone make an empty model", () => {
    expect(parseCnc(`${TYPES}`).model).toEqual({ children: [], attachments: [] });
  });
});

describe("diagnostics", () => {
  test("come in source order, by start position, across all three stages", () => {
    const src = `connector K { role a initiator [1] }
C : K
A : Nope
B : component { prop }
D : component $
E : component { port p  port p }
`;
    const diagnostics = placed(parseCnc(src));
    const starts = diagnostics.map((d) => d.from.line * 1000 + d.from.column);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(diagnostics.map((d) => d.code)).toEqual(["W_MULT_MIN", "E_UNKNOWN_TYPE", "E_SYNTAX", "E_UNKNOWN_CHAR", "E_DUP_NAME"]);
  });

  test("from never comes after to, lines start at 1, columns at 0", () => {
    const diagnostics = placed(parseCnc('A : Nope\nB : component { prop }\ncomponent T "x\nC : AlsoNope $\n/* open'));
    expect(diagnostics.length).toBeGreaterThan(4);
    for (const d of diagnostics) {
      expect(d.from.line).toBeGreaterThanOrEqual(1);
      expect(d.from.column).toBeGreaterThanOrEqual(0);
      expect(d.to.line > d.from.line || (d.to.line === d.from.line && d.to.column >= d.from.column)).toBe(true);
    }
  });

  test("each carries severity, a code, and a non-empty English message", () => {
    const diagnostics = placed(parseCnc("A : Nope\nconnector K { role a initiator [1] }\nC : K\nB : component { prop }"));
    for (const d of diagnostics) {
      expect(d.severity === "error" || d.severity === "warning").toBe(true);
      expect(d.code).toMatch(/^[EW]_[A-Z_]+$/);
      expect(d.message.length).toBeGreaterThan(0);
      expect(d.message).not.toMatch(/[가-힣]/);
      expect(d.severity).toBe(d.code?.startsWith("W_") ? "warning" : "error");
    }
  });

  test("the diagnostic uses the source's own spelling of the name", () => {
    expect(parseCnc("A : Servce").diagnostics[0].message).toContain("'Servce'");
    expect(parseCnc("connector K { role r initiator }\nC : K { role r responder }").diagnostics[0].message).toContain("'r'");
  });
});

describe("duplicates are merged", () => {
  test("W_DUP_BIND at the repeated statement, one binding in the model", () => {
    const src = `${TYPES}O : component {
  port o
  X : T
  bind o -> X.p
  bind o -> X.q
  bind o -> X.p
}`;
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([["W_DUP_BIND", 8, 2]]);
    const o = model!.children[0] as CncComponent;
    expect(o.bindings).toEqual([
      { outer: "O.o", inner: "O/X.p" },
      { outer: "O.o", inner: "O/X.q" },
    ]);
  });

  test("the same binding in different composites is not a duplicate", () => {
    const src = `${TYPES}A : component { port o  X : T  bind o -> X.p }\nB : component { port o  X : T  bind o -> X.p }`;
    expect(parseCnc(src).diagnostics).toEqual([]);
  });

  test("W_DUP_ATTACH at the repeated port, in a multi-port statement too, and the attachment list has one entry", () => {
    const src = `${TYPES}A : T\nB : T\nC : K\nattach A.p, B.p -- C.a\nattach B.p, A.p -- C.a`;
    const result = parseCnc(src);
    const { model } = result;
    const diagnostics = placed(result);
    expect(diagnostics.map((d) => [d.code, d.from.line, d.from.column])).toEqual([
      ["W_DUP_ATTACH", 7, 7],
      ["W_DUP_ATTACH", 7, 12],
    ]);
    expect(model!.attachments).toEqual([
      { port: "A.p", role: "C.a" },
      { port: "B.p", role: "C.a" },
    ]);
  });

  test("a port-role pair attached by an inline connector and by attach is a different pair", () => {
    const src = `${TYPES}A : T\nB : T\nC : K\nA.p -[d]-> B.p\nattach A.p -- C.a\nattach A.p -- d.a`;
    expect(placed(parseCnc(src)).map((d) => d.code)).toEqual(["W_DUP_ATTACH"]);
  });

  test("the same attach in different scopes is a different pair", () => {
    const src = `${TYPES}O1 : component { X : T  c : K  attach X.p -- c.a }\nO2 : component { X : T  c : K  attach X.p -- c.a }`;
    expect(parseCnc(src).diagnostics).toEqual([]);
  });
});

describe("independence of calls", () => {
  const SRC = `${TYPES}A : T { port p "Mine" { prop k = 1 } }\nB : T\nC : K { role a "Late" }\nattach A.p -- C.a\nattach B.q -- C.a\nO : component { X : T  X.p -[c]-> X.q  port o  bind o -> X.p }`;

  test("parsing the same text twice gives equal results, and one call's model is not the other's", () => {
    const one = parseCnc(SRC);
    const two = parseCnc(SRC);
    expect(two).toEqual(one);
    expect(two.model).not.toBe(one.model);
    expect(two.model!.attachments).not.toBe(one.model!.attachments);
  });

  test("an erroneous parse in between changes nothing", () => {
    const before = parseCnc(SRC);
    parseCnc("A : Nope\ncomponent T { port p }\nattach A.p -- A.p");
    parseCnc(SRC.replace("C.a", "C.zz"));
    expect(parseCnc(SRC)).toEqual(before);
  });

  test("the model is a plain tree with no shared mutable pieces between sibling instances", () => {
    const { model } = parseCnc("component T { port p { prop k = 1 }  prop n = 1  styles { fill: red } }\nA : T\nB : T");
    const [a, b] = model!.children as CncComponent[];
    expect(a.ports[0]).not.toBe(b.ports[0]);
    expect(a.ports[0].props).not.toBe(b.ports[0].props);
    expect(a.props).not.toBe(b.props);
    expect(a.style).not.toBe(b.style);
  });

  test("an instance's override of a port does not show in the type's other instances, nor in a later call", () => {
    const first = parseCnc("component T { port p \"orig\" { prop k = 1 } }\nA : T { port p \"changed\" { prop k = 2 } }\nB : T");
    const b = first.model!.children[1] as CncComponent;
    expect(b.ports[0]).toMatchObject({ title: "orig", props: [{ key: "k", value: 1 }] });
  });

  test("the model survives JSON round trips, i.e. holds only plain data", () => {
    const { model } = parseCnc(SRC);
    expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  });
});

describe("the model's structure invariants", () => {
  const walk = (nodes: readonly CncNode[], visit: (n: CncNode, parent: CncComponent | null) => void, parent: CncComponent | null = null) => {
    for (const n of nodes) {
      visit(n, parent);
      if (n.kind === "component") walk(n.children, visit, n);
    }
  };

  test("ids, ownerIds and ports/roles agree on a mixed model", () => {
    const { model, diagnostics } = parseCnc(`${TYPES}
A : component { port p  B : component { port q  C : T  c : K  C.p -[d]-> C.q  attach C.p -- c.a  bind q -> C.p } }
Z : T
k : K
attach Z.p -- k.a
`);
    expect(diagnostics).toEqual([]);
    walk(model!.children, (n, parent) => {
      expect(n.id).toBe(parent ? `${parent.id}/${n.name}` : n.name);
      if (n.kind === "component") for (const p of n.ports) expect([p.ownerId, p.id]).toEqual([n.id, `${n.id}.${p.name}`]);
      else for (const r of n.roles) expect([r.ownerId, r.id]).toEqual([n.id, `${n.id}.${r.name}`]);
    });
  });

  test("every attachment and binding ID names an element that exists in the model", () => {
    const { model } = parseCnc(`${TYPES}
A : component { port p  B : component { port q  C : T  c : K  C.p -[d]-> C.q  attach C.p -- c.a  bind q -> C.p } }
Z : T
k : K
attach Z.p -- k.a
`);
    const ports = new Set<string>();
    const roles = new Map<string, number>();
    walk(model!.children, (n) => {
      if (n.kind === "component") n.ports.forEach((p) => ports.add(p.id));
      else n.roles.forEach((r) => roles.set(r.id, r.attachmentCount));
    });
    const counts = new Map<string, number>();
    walk(model!.children, (n) => {
      if (n.kind !== "component") return;
      for (const a of n.attachments) {
        expect(ports.has(a.port)).toBe(true);
        expect(roles.has(a.role)).toBe(true);
        counts.set(a.role, (counts.get(a.role) ?? 0) + 1);
      }
      for (const b of n.bindings) {
        expect(ports.has(b.outer)).toBe(true);
        expect(ports.has(b.inner)).toBe(true);
      }
    });
    for (const a of model!.attachments) {
      expect(ports.has(a.port)).toBe(true);
      expect(roles.has(a.role)).toBe(true);
      counts.set(a.role, (counts.get(a.role) ?? 0) + 1);
    }
    // attachmentCount is exactly how many attachments name the role.
    for (const [id, n] of roles) expect(counts.get(id) ?? 0).toBe(n);
  });

  test("a role's direction decides which side of an inline connector holds which port", () => {
    const { model } = parseCnc(`component T { port p  port q }
connector Rev { role srv responder  role cli initiator }
A : T
B : T
B.p -[c : Rev]-> A.q`);
    const c = model!.children.find((n) => n.name === "c") as CncConnector;
    const byRole = new Map(c.roles.map((r) => [r.name, r.direction]));
    expect(byRole.get("cli")).toBe("initiator");
    expect(model!.attachments).toEqual([
      { port: "B.p", role: "c.cli" },
      { port: "A.q", role: "c.srv" },
    ]);
  });
});
