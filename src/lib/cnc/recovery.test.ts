// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseCnc } from "./index";

const TYPES = "component T { port p  port q }\nconnector K { role a initiator  role b responder }\n";

describe("error recovery", () => {
  test("a broken statement, a good one and an unresolved reference give one error each", () => {
    const src = `${TYPES}A : T
C : K
attach A.p -- C.a
oops oops
B : T
attach Missing.p -- C.b
`;
    const { model, diagnostics } = parseCnc(src);
    expect(diagnostics.map((d) => [d.code, d.from?.line])).toEqual([
      ["E_SYNTAX", 6],
      ["E_UNRESOLVED_REF", 8],
    ]);
    expect(model).toBeNull();
  });

  test("a broken statement yields one diagnostic however many tokens it has", () => {
    const { diagnostics } = parseCnc(`${TYPES}A : T\nattach A.p , , A.q -- -- -- C.a C.b\nB : T`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("recovery inside a block keeps the rest of the block and the block's end", () => {
    const src = `${TYPES}O : component {
  port = 1
  port x
  I : T
  bind x -> I.nope
}
P : T`;
    const { diagnostics } = parseCnc(src);
    expect(diagnostics.map((d) => [d.code, d.from?.line])).toEqual([
      ["E_SYNTAX", 4],
      ["E_UNRESOLVED_REF", 7],
    ]);
  });

  test("a broken block header is skipped whole, braces and all", () => {
    const { diagnostics } = parseCnc(`${TYPES}A : { port p\n  port q }\nB : T`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("a failed instance still counts as declared, so references to it stay quiet", () => {
    const { diagnostics } = parseCnc(`${TYPES}A : T\nC : K\nB : { }\nattach B.p -- C.a`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("an unknown type does not cascade into its references", () => {
    const { diagnostics } = parseCnc(`${TYPES}A : Nope\nC : K\nattach A.p -- C.a\nattach A.p -- Nope2.a`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_TYPE", "E_UNRESOLVED_REF"]);
  });

  test("a missing closing brace is one error at the end of input", () => {
    const { diagnostics } = parseCnc(`${TYPES}O : component {\n  I : T {\n    port z\n`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("a stray closing brace at the top level is skipped", () => {
    const { diagnostics } = parseCnc(`${TYPES}}\nA : T`);
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });

  test("an error inside styles resumes at the next entry", () => {
    const { diagnostics, model } = parseCnc('component T { styles { fill: , stroke: "red" dash: dashed } }\nA : T');
    expect(diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
    expect(model).toBeNull();
  });

  test("a type declaration in a block is reported and stepped over", () => {
    const { diagnostics } = parseCnc("A : component {\n  component Inner \"x\" { port p }\n  port q\n}");
    expect(diagnostics.map((d) => d.code)).toEqual(["E_NESTED_TYPE"]);
  });

  test("component nesting deeper than 64 reports once and skips what is below", () => {
    const names = Array.from({ length: 70 }, (_, i) => `n${i}`);
    const src = `${names.map((n) => `${n} : component {`).join("\n")}\n  junk junk\n${"}".repeat(70)}`;
    const { diagnostics } = parseCnc(src);
    expect(diagnostics.map((d) => [d.code, d.from?.line])).toEqual([["E_MAX_DEPTH", 65]]);
  });

  test("64 levels are fine", () => {
    const names = Array.from({ length: 64 }, (_, i) => `n${i}`);
    const { diagnostics, model } = parseCnc(`${names.map((n) => `${n} : component {`).join("\n")}\n${"}".repeat(64)}`);
    expect(diagnostics).toEqual([]);
    expect(model).not.toBeNull();
  });

  test("hostile block nesting ends in a diagnostic, not a crash", () => {
    const { diagnostics } = parseCnc(`A : component { ${"port p { ".repeat(5000)}`);
    expect(diagnostics.some((d) => d.code === "E_MAX_DEPTH")).toBe(true);
  });
});
