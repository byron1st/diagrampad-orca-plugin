import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { mermaidSyntax } from "../lib/mermaidSyntax";
import EditorPane from "./EditorPane";

const SAMPLE = "flowchart TD\n  A --> B\n  B --> C\n  B -- no --> D[Show login\n  D --> E";

function setup(overrides: Partial<Parameters<typeof EditorPane>[0]> = {}) {
  const props = {
    code: SAMPLE,
    syntax: mermaidSyntax,
    editorKey: 0,
    onChange: vi.fn(),
    status: "rendered" as const,
    ms: 18,
    error: null,
    wordWrap: false,
    onToggleWordWrap: vi.fn(),
    ...overrides,
  };
  return render(<EditorPane {...props} />);
}

test("shows the render status and cursor position", () => {
  setup();
  expect(screen.getByText("Rendered in 18 ms")).toBeTruthy();
  expect(screen.getByText("Ln 1, Col 1")).toBeTruthy();
  setup({ status: "rendering", ms: null });
  expect(screen.getByText("Rendering…")).toBeTruthy();
});

test("a fresh editor starts at the given cursor and read-only blocks edits", () => {
  const { container } = setup({ initialCursor: { line: 3, column: 3 }, readOnly: true });
  expect(screen.getByText("Ln 3, Col 3")).toBeTruthy();
  expect(container.querySelector(".cm-content")?.getAttribute("aria-readonly")).toBe("true");
});

test("shows a parse error banner with Go to line that moves the cursor", () => {
  setup({ status: "error", error: { message: "Expecting 'SQE', got 'SQS'", line: 4, column: 16 } });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Parse error on line 4");
  expect(banner.textContent).toContain("Expecting 'SQE', got 'SQS'");
  expect(screen.getByText("1 error")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to line" }));
  expect(screen.getByText("Ln 4, Col 17")).toBeTruthy();
});

test("an error without a line shows the banner without line info or highlighting", () => {
  const { container } = setup({ code: 'pie title X\n  "a" 3', status: "error", error: { message: "Parsing failed" } });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Parse error");
  expect(banner.textContent).not.toContain("on line");
  expect(screen.queryByRole("button", { name: "Go to line" })).toBeNull();
  expect(container.querySelector(".cm-error-line")).toBeNull();
});

test("the word wrap toggle reflects the preference and reports clicks", () => {
  const onToggleWordWrap = vi.fn();
  const { container, rerender } = setup({ onToggleWordWrap });
  const button = screen.getByRole("button", { name: "Word wrap" });
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(button.getAttribute("title")).toBe("Word wrap");
  expect(button.classList.contains("icon-btn-32")).toBe(true);
  expect(container.querySelector(".cm-lineWrapping")).toBeNull();
  fireEvent.click(button);
  expect(onToggleWordWrap).toHaveBeenCalledTimes(1);
  rerender(
    <EditorPane code={SAMPLE} syntax={mermaidSyntax} editorKey={0} onChange={vi.fn()} status="rendered" ms={18} error={null} wordWrap onToggleWordWrap={onToggleWordWrap} />,
  );
  expect(screen.getByRole("button", { name: "Word wrap" }).getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector(".cm-content.cm-lineWrapping")).not.toBeNull();
});

test("a title replaces the Source heading and hidden keeps the pane mounted", () => {
  const { container } = setup({ title: <span>Tabs here</span>, hidden: true });
  const pane = container.querySelector<HTMLElement>("section.editor-pane");
  if (!pane) throw new Error("no pane");
  expect(pane.hidden).toBe(true);
  expect(pane.getAttribute("aria-label")).toBe("Source");
  expect(screen.getByText("Tabs here", { selector: "span" })).toBeTruthy();
  expect(pane.querySelector(".pane-title")).toBeNull();
  expect(pane.querySelector(".cm-editor")).not.toBeNull();
});
