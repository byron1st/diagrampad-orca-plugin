import { EditorView } from "@codemirror/view";
import { act, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { expect, test, vi } from "vitest";
import { mermaidSyntax } from "../lib/mermaidSyntax";
import type { Diagnostic } from "../lib/syntax";
import CodeEditor, { type CodeEditorHandle } from "./CodeEditor";

test("renders the code with line numbers", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={"graph TD\n  A --> B"} onChange={vi.fn()} />);
  expect(container.querySelector(".cm-content")?.textContent).toContain("A --> B");
  expect(container.querySelector(".cm-lineNumbers")).not.toBeNull();
});

test("labels the editable content as a textbox", () => {
  render(<CodeEditor syntax={mermaidSyntax} value="graph TD" onChange={vi.fn()} />);
  expect(screen.getByRole("textbox", { name: "Mermaid code" }).classList.contains("cm-content")).toBe(true);
});

test("highlights mermaid keywords", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={"graph TD\n  A --> B"} onChange={vi.fn()} />);
  const tokens = [...container.querySelectorAll(".cm-line span")].map((span) => span.textContent);
  expect(tokens).toContain("graph");
});

const SAMPLE = "flowchart TD\n  A --> B\n  B --> C\n  B -- no --> D[Show login\n  D --> E";

const error = (from: Diagnostic["from"], to?: Diagnostic["to"]): Diagnostic => ({ severity: "error", message: "bad", from, ...(to && { to }) });
const warning = (from: Diagnostic["from"], to?: Diagnostic["to"]): Diagnostic => ({ ...error(from, to), severity: "warning" });
const texts = (container: HTMLElement, selector: string) => [...container.querySelectorAll(selector)].map((node) => node.textContent);

test("marks the error line, its gutter number and underlines from the error column", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 4, column: 16 })]} />);
  const lines = [...container.querySelectorAll(".cm-line")];
  expect(lines[3].classList.contains("cm-error-line")).toBe(true);
  expect(container.querySelectorAll(".cm-error-line")).toHaveLength(1);
  expect(container.querySelector(".cm-error-token")?.textContent).toBe("Show login");
  const gutter = container.querySelector(".cm-lineNumbers .cm-error-gutter");
  expect(gutter?.textContent).toBe("4");
});

test("underlines the whole line content without a column and ignores out-of-range lines", () => {
  const { container, rerender } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2 })]} />);
  expect(container.querySelector(".cm-error-token")?.textContent).toBe("A --> B");
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 99 })]} />);
  expect(container.querySelector(".cm-error-line")).toBeNull();
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[{ severity: "error", message: "x" }]} />);
  expect(container.querySelector(".cm-error-line")).toBeNull();
});

test("shows every error with its own range and warnings as underlines only", () => {
  const diagnostics = [
    error({ line: 2, column: 2 }, { line: 2, column: 3 }), // a range
    warning({ line: 3, column: 8 }, { line: 3, column: 9 }),
    error({ line: 4, column: 16 }), // to the end of the line
    error({ line: 5 }), // no column: skips the indent
  ];
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={diagnostics} />);
  const lines = [...container.querySelectorAll(".cm-line")];
  expect(lines.map((line) => line.classList.contains("cm-error-line"))).toEqual([false, true, false, true, true]);
  expect(texts(container, ".cm-lineNumbers .cm-error-gutter")).toEqual(["2", "4", "5"]);
  expect(texts(container, ".cm-error-token")).toEqual(["A", "Show login", "D --> E"]);
  expect(texts(container, ".cm-warning-token")).toEqual(["C"]);
});

test("a range that ends on a later line tints only its first line and a backwards range runs to the line end", () => {
  const { container, rerender } = render(
    <CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2, column: 2 }, { line: 3, column: 3 })]} />,
  );
  expect(texts(container, ".cm-error-token")).toEqual(["A --> B", "  B"]);
  expect(texts(container, ".cm-lineNumbers .cm-error-gutter")).toEqual(["2"]);
  expect(container.querySelectorAll(".cm-error-line")).toHaveLength(1);
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2, column: 6 }, { line: 2, column: 4 })]} />);
  expect(texts(container, ".cm-error-token")).toEqual(["> B"]);
});

test("clears the marks when the diagnostics go away", () => {
  const { container, rerender } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2 }), warning({ line: 3 })]} />);
  expect(container.querySelector(".cm-warning-token")).not.toBeNull();
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[]} />);
  expect(container.querySelector(".cm-error-token, .cm-warning-token, .cm-error-line")).toBeNull();
});

test("two errors on one line tint it once, and a warning on an error line only adds its underline", () => {
  const diagnostics = [error({ line: 2, column: 2 }, { line: 2, column: 3 }), error({ line: 2, column: 6 }), warning({ line: 2, column: 4 }, { line: 2, column: 5 })];
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={diagnostics} />);
  expect(container.querySelectorAll(".cm-error-line")).toHaveLength(1);
  expect(texts(container, ".cm-lineNumbers .cm-error-gutter")).toEqual(["2"]);
  expect(texts(container, ".cm-error-token")).toEqual(["A", "> B"]);
  expect(texts(container, ".cm-warning-token")).toEqual(["-"]);
});

test("a warning alone leaves the line and gutter untinted, and one without a position or in range is not drawn", () => {
  const diagnostics = [warning({ line: 3, column: 2 }), warning({ line: 99 }), { severity: "warning" as const, message: "no position" }];
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={diagnostics} />);
  expect(container.querySelector(".cm-error-line")).toBeNull();
  expect(container.querySelector(".cm-error-gutter")).toBeNull();
  expect(texts(container, ".cm-warning-token")).toEqual(["B --> C"]);
  expect(container.querySelector(".cm-error-token")).toBeNull();
});

test("an end past the document falls back to the line end, and an end beyond the line is clamped", () => {
  const { container, rerender } = render(
    <CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2, column: 6 }, { line: 99 })]} />,
  );
  expect(texts(container, ".cm-error-token")).toEqual(["> B"]);
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 2, column: 6 }, { line: 2, column: 500 })]} />);
  expect(texts(container, ".cm-error-token")).toEqual(["> B"]);
});

test("a position past the line end underlines the line content instead of nothing", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 3, column: 500 })]} />);
  expect(texts(container, ".cm-error-token")).toEqual(["B --> C"]);
  expect(container.querySelectorAll(".cm-error-line")).toHaveLength(1);
});

test("the marks follow their text when the user edits above them", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} diagnostics={[error({ line: 3 }), warning({ line: 5 })]} />);
  expect(texts(container, ".cm-error-token")).toEqual(["B --> C"]);
  const dom = container.querySelector<HTMLElement>(".cm-editor");
  const view = dom && EditorView.findFromDOM(dom);
  if (!view) throw new Error("no editor");
  // A line inserted above shifts the marks with their text instead of leaving them on the old line numbers.
  act(() => view.dispatch({ changes: { from: view.state.doc.line(2).from, insert: "  X --> Y\n" } }));
  expect(texts(container, ".cm-error-token")).toEqual(["B --> C"]);
  expect(texts(container, ".cm-warning-token")).toEqual(["D --> E"]);
  expect(texts(container, ".cm-lineNumbers .cm-error-gutter")).toEqual(["4"]);
});

test("goTo moves the cursor and reports the position", async () => {
  const onCursor = vi.fn();
  const ref = createRef<CodeEditorHandle>();
  render(<CodeEditor syntax={mermaidSyntax} ref={ref} value={SAMPLE} onChange={vi.fn()} onCursor={onCursor} />);
  act(() => ref.current?.goTo(4, 16));
  expect(onCursor).toHaveBeenLastCalledWith(4, 17);
  act(() => ref.current?.goTo(99));
  expect(onCursor).toHaveBeenLastCalledWith(5, 1);
});

test("word wrap turns on line wrapping with a hanging indent and turns it off again", () => {
  const code = "flowchart TD\n    A --> B\n\tB --> C\n  \nC\n\t\tAB";
  const { container, rerender } = render(<CodeEditor syntax={mermaidSyntax} value={code} onChange={vi.fn()} />);
  const content = () => container.querySelector(".cm-content");
  const lines = () => [...container.querySelectorAll<HTMLElement>(".cm-line")];
  expect(content()?.classList.contains("cm-lineWrapping")).toBe(false);
  expect(lines()[1].style.paddingLeft).toBe("");

  rerender(<CodeEditor syntax={mermaidSyntax} value={code} onChange={vi.fn()} wordWrap />);
  expect(content()?.classList.contains("cm-lineWrapping")).toBe(true);
  expect(lines()[0].style.paddingLeft).toBe("");
  expect(lines()[1].style.paddingLeft).toBe("4ch");
  expect(lines()[1].style.textIndent).toBe("-4ch");
  // A tab advances to the next tab stop of the editor's rendered tab size (state.tabSize, 4).
  expect(lines()[2].style.paddingLeft).toBe("4ch");
  // Whitespace-only lines get no indent.
  expect(lines()[3].style.paddingLeft).toBe("");
  // Short content after a wide tab indent still gets the full indent width.
  expect(lines()[5].style.paddingLeft).toBe("8ch");

  // Edits made with wrap on re-indent the changed lines.
  const edited = code.replace("    A --> B", "      A --> B");
  rerender(<CodeEditor syntax={mermaidSyntax} value={edited} onChange={vi.fn()} wordWrap />);
  expect(lines()[1].style.paddingLeft).toBe("6ch");

  rerender(<CodeEditor syntax={mermaidSyntax} value={code} onChange={vi.fn()} wordWrap={false} />);
  expect(content()?.classList.contains("cm-lineWrapping")).toBe(false);
  expect(lines()[1].style.paddingLeft).toBe("");
});
