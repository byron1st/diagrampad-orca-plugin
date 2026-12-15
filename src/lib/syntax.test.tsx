import { EditorView } from "@codemirror/view";
import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import CodeEditor from "../components/CodeEditor";
import { mermaidSyntax } from "./mermaidSyntax";
import { syntaxById, syntaxForFence, SYNTAXES, type DiagramSyntax } from "./syntax";
import { RENDER_DEBOUNCE_MS, useDiagramRender } from "./useDiagramRender";

// A test-only syntax: the app reaches every syntax through this interface, so a fake one behaves like a real one.
const fake: DiagramSyntax = {
  id: "fake",
  label: "Fake",
  fences: ["fake"],
  render: vi.fn(),
  editor: EditorView.editorAttributes.of({ class: "fake-language" }),
  chipText: () => "fake chip",
  typeName: () => "fake",
};

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(fake.render).mockReset();
});

test("every registered syntax has a unique id and fences", () => {
  expect(SYNTAXES.map((s) => s.id)).toEqual(["mermaid", "plantuml", "cnc"]);
  expect(SYNTAXES.flatMap((s) => s.fences)).toEqual(["mermaid", "plantuml", "puml", "cnc"]);
  expect(syntaxById("mermaid")).toBe(mermaidSyntax);
  expect(syntaxForFence("MERMAID")).toBe(mermaidSyntax);
});

test("renders with the given syntax and passes its diagnostics through", async () => {
  vi.useFakeTimers();
  vi.mocked(fake.render).mockResolvedValue({ ok: false, diagnostics: [{ severity: "error", message: "Bad fake", from: { line: 2, column: 1 } }] });
  const { result } = renderHook(() => useDiagramRender("graph TD\nbroken", fake, "light"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(RENDER_DEBOUNCE_MS);
  });
  // The given syntax renders even when the source looks like another one.
  expect(fake.render).toHaveBeenCalledWith("graph TD\nbroken", "light");
  expect(result.current.diagnostics).toEqual([{ severity: "error", message: "Bad fake", from: { line: 2, column: 1 } }]);
  expect(result.current.status).toBe("error");
});

test("swaps the editor language when the syntax changes, without remounting", () => {
  const { container, rerender } = render(<CodeEditor value="graph TD" syntax={mermaidSyntax} onChange={vi.fn()} />);
  const content = screen.getByRole("textbox", { name: "Mermaid code" });
  expect(container.querySelector(".fake-language")).toBeNull();
  rerender(<CodeEditor value="graph TD" syntax={fake} onChange={vi.fn()} />);
  expect(screen.getByRole("textbox", { name: "Fake code" })).toBe(content);
  expect(container.querySelector(".fake-language")).not.toBeNull();
});
