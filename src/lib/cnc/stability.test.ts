// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";
import { placed } from "./testSupport";
import type { CncParseResult } from "./model";

/** A generous ceiling: the cases below take well under a second on a laptop; this only catches runaway growth. */
const BUDGET_MS = 10_000;
const TIMEOUT = 30_000;

/** Deterministic PRNG, so a failure can be replayed. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parses, asserts the result is well formed whatever the input, and returns it. The per-diagnostic checks are plain comparisons: a million `expect` calls would dwarf the parse. */
function parseChecked(source: string): CncParseResult {
  const t0 = performance.now();
  const result = parseCnc(source);
  expect(performance.now() - t0).toBeLessThan(BUDGET_MS);

  let lineCount = 1;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\r" && source[i + 1] === "\n") i++;
    if (c === "\n" || c === "\r") lineCount++;
  }
  let anyError = false;
  let malformed = 0;
  let outOfOrder = 0;
  let wrongSeverity = 0;
  let last = -1;
  for (const d of placed(result)) {
    if (d.severity === "error") anyError = true;
    if (d.severity !== (d.code?.startsWith("W_") ? "warning" : "error")) wrongSeverity++;
    const valid =
      d.from.line >= 1 &&
      d.from.line <= lineCount &&
      d.from.column >= 0 &&
      d.to.line >= d.from.line &&
      d.to.line <= lineCount &&
      (d.to.line !== d.from.line || d.to.column >= d.from.column);
    if (!valid) malformed++;
    // Source order: lines never go backwards.
    if (d.from.line < last) outOfOrder++;
    last = d.from.line;
  }
  expect({ malformed, outOfOrder, wrongSeverity }).toEqual({ malformed: 0, outOfOrder: 0, wrongSeverity: 0 });
  expect(result.model === null).toBe(anyError);
  return result;
}

describe("hostile nesting", () => {
  test("10k open braces", () => {
    const { diagnostics } = parseChecked("{".repeat(10_000));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("10k closing braces", () => {
    expect(parseChecked("}".repeat(10_000)).diagnostics.length).toBeGreaterThan(0);
  });

  test("10k open instance bodies end in E_MAX_DEPTH, once, and a missing-brace error", () => {
    const { diagnostics } = parseChecked("A : component { ".repeat(10_000));
    expect(diagnostics.filter((d) => d.code === "E_MAX_DEPTH")).toHaveLength(1);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_MAX_DEPTH", "E_SYNTAX"]);
  });

  test("10k balanced instance bodies", () => {
    const { diagnostics } = parseChecked("A : component { ".repeat(10_000) + "}".repeat(10_000));
    expect(diagnostics.map((d) => d.code)).toEqual(["E_MAX_DEPTH"]);
  });

  test("a type body, a port body and a role body nested 10k deep", () => {
    expect(parseChecked("component T { ".repeat(10_000)).diagnostics.length).toBeGreaterThan(0);
    expect(parseChecked("A : component { " + "port p { ".repeat(10_000)).diagnostics.map((d) => d.code)).toContain("E_MAX_DEPTH");
    expect(parseChecked("C : connector { " + "role r initiator { ".repeat(10_000)).diagnostics.map((d) => d.code)).toContain("E_MAX_DEPTH");
  });

  test("100k nested braces of every kind at once", () => {
    const unit = "A : component { port p { prop k = 1 } B : component { ";
    parseChecked(unit.repeat(2_000));
  });

  test("10k nested parentheses, brackets, strings and comments", () => {
    for (const unit of ["(", "[", '"""', "/*", '"', "-[", "enum(", "styles {", "prop k: enum("]) {
      parseChecked(unit.repeat(10_000));
      parseChecked(`A : component { ${unit.repeat(10_000)}`);
      parseChecked(`component T { prop k: enum(${"1,".repeat(10_000)} }`);
    }
  });

  test("the depth limit holds at the edge and the diagnostic is the only one", () => {
    const nest = (levels: number) => `${Array.from({ length: levels }, (_, i) => `n${i} : component {`).join("\n")}\n${"}".repeat(levels)}`;
    expect(parseChecked(nest(64)).diagnostics).toEqual([]);
    expect(parseChecked(nest(65)).diagnostics.map((d) => d.code)).toEqual(["E_MAX_DEPTH"]);
    expect(parseChecked(nest(20_000)).diagnostics.map((d) => d.code)).toEqual(["E_MAX_DEPTH"]);
  });

  test("deep nesting of balanced, valid-looking content does not recurse without bound", () => {
    const names = Array.from({ length: 5_000 }, (_, i) => `n${i}`);
    const src = names.map((n) => `${n} : component { port p  c${n} : connector { role r initiator }`).join("\n") + "}".repeat(5_000);
    parseChecked(src);
  });
});

describe("garbage", () => {
  test("random printable ASCII, 1 MB", () => {
    const rnd = mulberry32(1);
    let s = "";
    for (let i = 0; i < 1_000_000; i++) s += String.fromCharCode(32 + Math.floor(rnd() * 95));
    expect(parseChecked(s).model).toBeNull();
  }, TIMEOUT);

  test("random bytes 0-127 including controls, 1 MB", () => {
    const rnd = mulberry32(2);
    const chars: string[] = [];
    for (let i = 0; i < 1_000_000; i++) chars.push(String.fromCharCode(Math.floor(rnd() * 128)));
    parseChecked(chars.join(""));
  }, TIMEOUT);

  test("random UTF-16 code units, lone surrogates included", () => {
    const rnd = mulberry32(3);
    const chars: string[] = [];
    for (let i = 0; i < 400_000; i++) chars.push(String.fromCharCode(Math.floor(rnd() * 0x10000)));
    parseChecked(chars.join(""));
  }, TIMEOUT);

  test("random bytes decoded as UTF-8 the way an editor would see them", () => {
    const rnd = mulberry32(4);
    const bytes = new Uint8Array(500_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(rnd() * 256);
    parseChecked(new TextDecoder().decode(bytes));
  }, TIMEOUT);

  test("random DSL tokens glued into statements, 1 MB, many seeds", () => {
    const tokens = [
      "component", "connector", "port", "role", "attach", "bind", "styles", "desc", "prop", "caption", "initiator", "responder", "string", "number", "enum",
      "{", "}", ":", ".", "--", "->", "-[", "]->", "..", "[", "]", "*", "(", ")", ",", "=", "A", "B", "T", "K", "p", "q", "a", "b", "1", "-1", "2.5",
      '"s"', '"{k}"', '"""t"""', '"unterminated', "// c\n", "/* c */", "/*", "\n", "\r\n", "\r", "\uFEFF",
    ];
    for (let seed = 10; seed < 14; seed++) {
      const rnd = mulberry32(seed);
      const parts: string[] = [];
      let size = 0;
      while (size < 250_000) {
        const t = tokens[Math.floor(rnd() * tokens.length)];
        parts.push(t);
        size += t.length + 1;
      }
      parseChecked(parts.join(" "));
    }
  }, TIMEOUT);

  test("mutations of a valid file: every single-character deletion and replacement is handled", () => {
    const base = `component T "t" { port p "P" { prop v: number = 1 }  prop e: enum("a", "b") = "a"  caption "{e}" styles { fill: "#fff" } }
connector K { role a initiator [1..*]  role b responder [*] }
A : T { port p { prop v = 2 } }
B : T
C : K
attach A.p -- C.a
attach B.p -- C.b
O : component { port o  X : T  Y : T  X.p -[c : K]-> Y.p  bind o -> X.p }
`;
    for (let i = 0; i < base.length; i++) {
      parseChecked(base.slice(0, i) + base.slice(i + 1));
      parseChecked(base.slice(0, i) + "}" + base.slice(i + 1));
      parseChecked(base.slice(0, i) + '"' + base.slice(i + 1));
      parseChecked(base.slice(0, i));
    }
  }, TIMEOUT);

  test("100 KB of one repeated character, for each character that starts something", () => {
    for (const ch of ["{", "}", "(", ")", "[", "]", '"', "-", ".", ":", ",", "=", "*", "/", "\\", "\r", "\n", "\uFEFF", "a", "1", "$"]) {
      parseChecked(ch.repeat(100_000));
    }
  }, TIMEOUT);

  test("100 KB of a repeated statement fragment that is wrong", () => {
    for (const unit of ["attach ", "bind ", "A : ", "A.p -[", "port ", "prop ", "role ", "A . ", "-[c]-> ", "desc ", "styles { ", "component "]) {
      parseChecked(unit.repeat(Math.ceil(100_000 / unit.length)));
    }
  }, TIMEOUT);

  test("a long unterminated color function is not a regex blow-up (quadratic backtracking)", () => {
    for (const fn of ["rgb(", "rgba(", "hsl(", "rgb(1,", "rgb(.", "hsl(1,1%,1"]) {
      const { diagnostics } = parseChecked(`component T { styles { fill: "${fn}${"1".repeat(100_000)}" } }\nA : T`);
      expect(diagnostics.map((d) => d.code)).toEqual(["W_INVALID_STYLE_VALUE"]);
    }
  }, TIMEOUT);

  test("a 1 MB string, one-line and triple-quoted, closed and open", () => {
    const body = "x".repeat(1_000_000);
    parseChecked(`component T "${body}"`);
    parseChecked(`component T "${body}`);
    parseChecked(`component T { desc """${body}""" }`);
    parseChecked(`component T { desc """${body}`);
    parseChecked(`component T { desc """${body} }`);
  }, TIMEOUT);

  test("a 1 MB comment, closed and open, and 1 MB of comment starts", () => {
    parseChecked(`/* ${"x".repeat(1_000_000)} */ component T`);
    parseChecked(`/* ${"x".repeat(1_000_000)}`);
    parseChecked(`// ${"x".repeat(1_000_000)}`);
    parseChecked("/*".repeat(500_000));
    parseChecked("//\n".repeat(300_000));
  }, TIMEOUT);

  test("a 1 MB identifier and a 1 MB digit run", () => {
    parseChecked(`component ${"a".repeat(1_000_000)}`);
    parseChecked(`A : component { prop k = ${"9".repeat(1_000_000)} }`);
    parseChecked(`A : component { prop k = 1.${"9".repeat(1_000_000)} }`);
  }, TIMEOUT);
});

describe("large valid input", () => {
  test("a 600 KB file of components, connectors, attaches, inline connectors and binds is read without diagnostics", () => {
    const lines = [
      'component T "t" { port p  port q  prop n: number = 0 }',
      "connector K { role a initiator [*]  role b responder [*] }",
    ];
    const N = 8_000;
    for (let i = 0; i < N; i++) lines.push(`N${i} : T { prop n = ${i} }`);
    for (let i = 0; i < N - 1; i++) lines.push(`N${i}.p -[c${i} : K]-> N${i + 1}.q`);
    lines.push("hub : K");
    for (let i = 0; i < N; i += 2) lines.push(`attach N${i}.q -- hub.b`);
    const src = lines.join("\n");
    expect(src.length).toBeGreaterThan(300_000);
    const { model, diagnostics } = parseChecked(src);
    expect(diagnostics).toEqual([]);
    expect(model!.children).toHaveLength(N + (N - 1) + 1);
    expect(model!.attachments).toHaveLength(2 * (N - 1) + N / 2);
  }, TIMEOUT);

  test("one composite with many children and a wide bind fan-out", () => {
    const N = 10_000;
    const lines = ["component T { port p }", "O : component {", "  port o"];
    for (let i = 0; i < N; i++) lines.push(`  X${i} : T`, `  bind o -> X${i}.p`);
    lines.push("}");
    const { model, diagnostics } = parseChecked(lines.join("\n"));
    expect(diagnostics).toEqual([]);
    const o = model!.children[0];
    expect(o.kind === "component" && o.children.length).toBe(N);
    expect(o.kind === "component" && o.bindings.length).toBe(N);
  }, TIMEOUT);

  test("a type with many ports and a few hundred instances", () => {
    const P = 500;
    const ports = Array.from({ length: P }, (_, i) => `port p${i}`).join(" ");
    const lines = [`component T { ${ports} }`];
    for (let i = 0; i < 500; i++) lines.push(`A${i} : T`);
    const { model, diagnostics } = parseChecked(lines.join("\n"));
    expect(diagnostics).toEqual([]);
    const a = model!.children[499];
    expect(a.kind === "component" && a.ports.length).toBe(P);
  }, TIMEOUT);

  test("many warnings stay linear: 20k connectors each missing an attachment", () => {
    const lines = ["connector K { role a initiator [1] }"];
    for (let i = 0; i < 20_000; i++) lines.push(`c${i} : K`);
    const { model, diagnostics } = parseChecked(lines.join("\n"));
    expect(diagnostics).toHaveLength(20_000);
    expect(model).not.toBeNull();
  }, TIMEOUT);

  test("many errors stay linear: 100k unknown types", () => {
    const lines: string[] = [];
    for (let i = 0; i < 100_000; i++) lines.push(`c${i} : Nope`);
    expect(parseChecked(lines.join("\n")).diagnostics).toHaveLength(100_000);
  }, TIMEOUT);

  test("a long attach list", () => {
    const N = 20_000;
    const lines = ["component T { port p }", "connector K { role r initiator [*] }", "c : K"];
    for (let i = 0; i < N; i++) lines.push(`A${i} : T`);
    lines.push(`attach ${Array.from({ length: N }, (_, i) => `A${i}.p`).join(", ")} -- c.r`);
    const { model, diagnostics } = parseChecked(lines.join("\n"));
    expect(diagnostics).toEqual([]);
    expect(model!.attachments).toHaveLength(N);
  }, TIMEOUT);

  test("a long enum list and many instances setting it", () => {
    const M = 5_000;
    const members = Array.from({ length: M }, (_, i) => `"m${i}"`).join(", ");
    const lines = [`component T { prop e: enum(${members}) = "m0" }`];
    for (let i = 0; i < 200; i++) lines.push(`A${i} : T { prop e = "m${M - 1}" }`);
    expect(parseChecked(lines.join("\n")).diagnostics).toEqual([]);
  }, TIMEOUT);
});
