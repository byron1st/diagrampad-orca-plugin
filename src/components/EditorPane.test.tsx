import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { mermaidSyntax } from "../lib/mermaidSyntax";
import type { Diagnostic } from "../lib/syntax";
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
    diagnostics: [],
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
  setup({ status: "error", diagnostics: [{ severity: "error", message: "Expecting 'SQE', got 'SQS'", from: { line: 4, column: 16 } }] });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Parse error on line 4");
  expect(banner.textContent).toContain("Expecting 'SQE', got 'SQS'");
  expect(screen.getByText("1 error")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to line" }));
  expect(screen.getByText("Ln 4, Col 17")).toBeTruthy();
});

test("shows the first error with a +N more count and its code, and counts errors and warnings", () => {
  const diagnostics: Diagnostic[] = [
    { severity: "error", message: "Unknown port", code: "E_PORT", from: { line: 2, column: 4 } },
    { severity: "warning", message: "Unused", from: { line: 3 } },
    { severity: "error", message: "Second", from: { line: 4 } },
    { severity: "error", message: "Third" },
  ];
  setup({ status: "error", diagnostics });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Parse error on line 2");
  expect(banner.textContent).toContain("Unknown port");
  expect(banner.textContent).toContain("E_PORT");
  expect(banner.textContent).toContain("+2 more");
  expect(screen.getByText("3 errors")).toBeTruthy();
  expect(screen.getByText("1 warning")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to line" }));
  expect(screen.getByText("Ln 2, Col 5")).toBeTruthy();
});

test("a successful render with warnings has no banner and shows both the time and the warning count", () => {
  const warning = (message: string): Diagnostic => ({ severity: "warning", message, from: { line: 2 } });
  setup({ diagnostics: [warning("a"), warning("b")] });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Rendered in 18 ms")).toBeTruthy();
  expect(screen.getByText("2 warnings")).toBeTruthy();
});

test.each(["rendered", "error"] as const)("when %s, the warning count's tooltip lists the warning messages, one per line", (status) => {
  const diagnostics: Diagnostic[] = [
    { severity: "warning", message: "First warning", from: { line: 2 } },
    { severity: "error", message: "An error", from: { line: 3 } },
    { severity: "warning", message: "Second warning" },
  ];
  setup({ status, diagnostics });
  expect(screen.getByText("2 warnings").getAttribute("title")).toBe("First warning\nSecond warning");
});

test("the banner leads with the first error even when a warning comes before it, and counts only errors in +N more", () => {
  const diagnostics: Diagnostic[] = [
    { severity: "warning", message: "Heads up", from: { line: 1 } },
    { severity: "error", message: "Real problem", from: { line: 3 } },
    { severity: "warning", message: "Another", from: { line: 3 } },
    { severity: "error", message: "Next problem", from: { line: 5 } },
  ];
  setup({ status: "error", diagnostics });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Parse error on line 3");
  expect(banner.textContent).toContain("Real problem");
  expect(banner.textContent).not.toContain("Heads up");
  expect(banner.textContent).toContain("+1 more");
  expect(screen.getByText("2 errors")).toBeTruthy();
  expect(screen.getByText("2 warnings")).toBeTruthy();
});

test("a single error has no +N more and no code, and singular counts are not pluralized", () => {
  setup({
    status: "error",
    diagnostics: [
      { severity: "error", message: "Only one", from: { line: 2 } },
      { severity: "warning", message: "Just one", from: { line: 3 } },
    ],
  });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).not.toContain("more");
  expect(banner.querySelector(".error-banner-code")).toBeNull();
  expect(screen.getByText("1 error")).toBeTruthy();
  expect(screen.getByText("1 warning")).toBeTruthy();
});

test("Go to line without a column goes to the start of the line", () => {
  setup({ status: "error", diagnostics: [{ severity: "error", message: "No column", from: { line: 4 } }] });
  fireEvent.click(screen.getByRole("button", { name: "Go to line" }));
  expect(screen.getByText("Ln 4, Col 1")).toBeTruthy();
});

test("an unpositioned first error still shows the banner and +N more but offers no Go to line", () => {
  setup({
    status: "error",
    diagnostics: [
      { severity: "error", message: "Engine failed" },
      { severity: "error", message: "Late", from: { line: 2 } },
    ],
  });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Engine failed");
  expect(banner.textContent).not.toContain("on line");
  expect(banner.textContent).toContain("+1 more");
  expect(screen.queryByRole("button", { name: "Go to line" })).toBeNull();
});

test("while rendering the banner stays for the previous error but no counts are shown", () => {
  setup({ status: "rendering", ms: null, diagnostics: [{ severity: "error", message: "Stale", from: { line: 2 } }, { severity: "warning", message: "w" }] });
  expect(screen.getByRole("alert").textContent).toContain("Stale");
  expect(screen.getByText("Rendering…")).toBeTruthy();
  expect(screen.queryByText("1 error")).toBeNull();
  expect(screen.queryByText("1 warning")).toBeNull();
});

test("a success without warnings shows no warning count", () => {
  setup();
  expect(screen.queryByText(/warning/)).toBeNull();
});

test("an error without a line shows the banner without line info or highlighting", () => {
  const { container } = setup({ code: 'pie title X\n  "a" 3', status: "error", diagnostics: [{ severity: "error", message: "Parsing failed" }] });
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
    <EditorPane code={SAMPLE} syntax={mermaidSyntax} editorKey={0} onChange={vi.fn()} status="rendered" ms={18} diagnostics={[]} wordWrap onToggleWordWrap={onToggleWordWrap} />,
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
