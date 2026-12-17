import { describe, expect, test } from "vitest";
import { renderCncWith } from "./renderCnc";
import { deps, expectExportable } from "./testSupport";

// A source with no instance (empty, whitespace, comments only, or types only) parses to a model with no children.
// The renderer draws a blank paper with a usable viewBox, so preview and export keep working.
const EMPTY_SOURCES = {
  empty: "",
  whitespace: "  \n\t\n",
  "line comment": "// nothing here\n",
  "block comment": "/* nothing */",
  "types only": "component T\nconnector K { role a initiator  role b responder }\n",
};

describe.each(Object.entries(EMPTY_SOURCES))("a source with no instances: %s", (_name, source) => {
  test("never throws", async () => {
    await expect(renderCncWith(source, "light", deps)).resolves.toBeDefined();
  });

  test("answers ok with a blank, exportable SVG", async () => {
    const out = await renderCncWith(source, "light", deps);
    if (!out.ok) throw new Error(JSON.stringify(out.diagnostics));
    expectExportable(out.svg);
    expect(out.diagnostics).toEqual([]);
  });
});
