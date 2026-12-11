import { act, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { expect, test, vi } from "vitest";
import { mermaidSyntax } from "../lib/mermaidSyntax";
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

test("marks the error line, its gutter number and underlines from the error column", () => {
  const { container } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} error={{ line: 4, column: 16 }} />);
  const lines = [...container.querySelectorAll(".cm-line")];
  expect(lines[3].classList.contains("cm-error-line")).toBe(true);
  expect(container.querySelectorAll(".cm-error-line")).toHaveLength(1);
  expect(container.querySelector(".cm-error-token")?.textContent).toBe("Show login");
  const gutter = container.querySelector(".cm-lineNumbers .cm-error-gutter");
  expect(gutter?.textContent).toBe("4");
});

test("underlines the whole line content without a column and ignores out-of-range lines", () => {
  const { container, rerender } = render(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} error={{ line: 2 }} />);
  expect(container.querySelector(".cm-error-token")?.textContent).toBe("A --> B");
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} error={{ line: 99 }} />);
  expect(container.querySelector(".cm-error-line")).toBeNull();
  rerender(<CodeEditor syntax={mermaidSyntax} value={SAMPLE} onChange={vi.fn()} error={{ message: "x" } as { line?: number }} />);
  expect(container.querySelector(".cm-error-line")).toBeNull();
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
