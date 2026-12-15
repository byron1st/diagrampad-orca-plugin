import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockEditorHost, type MockEditorHost } from "orca/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { FileKind } from "../doc/blocks";
import { createOrcaHost } from "../host/orcaHost";
import type { EditorHost, HostNotice, Typography } from "../host/types";
import { svgToPng } from "../lib/export";
import { renderMermaid } from "../lib/render";
import type { Diagnostic, RenderOutcome } from "../lib/syntax";
import type { SaveAs } from "../lib/exportActions";
import { DEFAULT_SETTINGS, type Settings } from "../lib/settings";
import EditorApp, { CONFLICT_TEXT } from "./EditorApp";

// The diagram engines do not run in jsdom; each render echoes its source so the preview shows what was rendered.
const fakeRender = vi.hoisted(() => async (code: string) => ({ ok: true as const, svg: `<svg viewBox="0 0 10 5"><text>${code}</text></svg>`, ms: 1, diagnostics: [], scheme: "light" as const }));
vi.mock("../lib/render", () => ({ renderMermaid: vi.fn(fakeRender) }));
vi.mock("../lib/plantumlRender", () => ({ renderPlantuml: vi.fn(fakeRender) }));
vi.mock("../lib/export", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/export")>()), svgToPng: vi.fn() }));

const MD = ["# Doc", "", "```mermaid", "flowchart TD", "  A --> B", "```", "", "between", "", "```mermaid", "sequenceDiagram", "  A->>B: hi", "```", ""].join("\n");

let mock: MockEditorHost | null = null;

// jsdom has no layout: CodeMirror's measuring pass after an edit needs these Range methods to exist.
const rangeShims = { getClientRects: () => [], getBoundingClientRect: () => new DOMRect() };
const shimmed = Object.keys(rangeShims).filter((name) => !(name in Range.prototype));

beforeAll(() => {
  for (const [name, value] of Object.entries(rangeShims)) {
    if (shimmed.includes(name)) Object.defineProperty(Range.prototype, name, { configurable: true, value });
  }
});

afterAll(() => {
  for (const name of shimmed) Reflect.deleteProperty(Range.prototype, name);
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  mock?.dispose();
  mock = null;
});

async function setup(options: {
  kind?: FileKind;
  text?: string;
  readOnly?: boolean;
  settings?: Partial<Settings>;
  typography?: Typography | null;
  override?: (host: EditorHost) => EditorHost;
}) {
  mock = mockEditorHost({ text: options.text ?? MD }, { readOnly: options.readOnly });
  const orcaHost = await createOrcaHost(mock.orca);
  const host = options.override ? options.override(orcaHost) : orcaHost;
  const result = render(
    <EditorApp host={host} kind={options.kind ?? "markdown"} settings={{ ...DEFAULT_SETTINGS, ...options.settings }} typography={options.typography ?? null} />,
  );
  return { ...result, host, mock };
}

function editorView(container: HTMLElement): EditorView {
  const el = container.querySelector<HTMLElement>(".cm-editor");
  const view = el && EditorView.findFromDOM(el);
  if (!view) throw new Error("no editor");
  return view;
}

function editorText(container: HTMLElement): string {
  return editorView(container).state.doc.toString();
}

function type(container: HTMLElement, text: string): void {
  const view = editorView(container);
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }));
}

async function previewShows(text: string): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("preview-svg").textContent).toBe(text));
}

test("opens the first block and writes edits into the whole file", async () => {
  const { container, mock } = await setup({});
  expect(editorText(container)).toBe("flowchart TD\n  A --> B");
  await previewShows("flowchart TD\n  A --> B");
  type(container, "flowchart LR\n  X --> Y");
  await waitFor(() => expect(mock.text).toBe(MD.replace("flowchart TD\n  A --> B", "flowchart LR\n  X --> Y")));
  await previewShows("flowchart LR\n  X --> Y");
});

test("switching blocks after an edit opens the block at its new place in the file", async () => {
  const { container, mock } = await setup({});
  type(container, "flowchart TD\n  A --> B\n  B --> C\n  C --> D");
  fireEvent.change(screen.getByRole("combobox", { name: "Diagram block" }), { target: { value: "1" } });
  expect(editorText(container)).toBe("sequenceDiagram\n  A->>B: hi");
  type(container, "sequenceDiagram\n  B->>A: bye");
  await waitFor(() =>
    expect(mock.text).toBe(MD.replace("  A --> B", "  A --> B\n  B --> C\n  C --> D").replace("A->>B: hi", "B->>A: bye")),
  );
});

test("an outside change to the open block refreshes the editor", async () => {
  const { container, mock } = await setup({});
  act(() => mock.replace(MD.replace("A --> B", "A --> Outside")));
  expect(editorText(container)).toBe("flowchart TD\n  A --> Outside");
  await previewShows("flowchart TD\n  A --> Outside");
});

test("follows the open block when an outside change inserts a block before it", async () => {
  const { container, mock } = await setup({});
  fireEvent.change(screen.getByRole("combobox", { name: "Diagram block" }), { target: { value: "1" } });
  act(() => mock.replace("```mermaid\npie\n```\n\n" + MD));
  expect(editorText(container)).toBe("sequenceDiagram\n  A->>B: hi");
  expect((screen.getByRole("combobox", { name: "Diagram block" }) as HTMLSelectElement).value).toBe("2");
  // Edits still land in the right block of the new text.
  type(container, "sequenceDiagram\n  C->>D: yo");
  await waitFor(() => expect(mock.text).toBe("```mermaid\npie\n```\n\n" + MD.replace("A->>B: hi", "C->>D: yo")));
});

test("shows the empty state when the last block goes away, and opens a block that appears", async () => {
  const { container, mock } = await setup({});
  act(() => mock.replace("# Doc\n\nno diagrams\n"));
  expect(container.querySelector(".empty-state")?.textContent).toContain("This file has no diagram code block.");
  expect(container.querySelector(".cm-editor")).toBeNull();
  act(() => mock.replace("```plantuml\n@startuml\nA -> B\n@enduml\n```\n"));
  expect(editorText(container)).toBe("@startuml\nA -> B\n@enduml");
  expect(screen.getByRole("toolbar", { name: "Diagram" }).textContent).toContain("PlantUML");
});

test("a .puml file without blocks shows the PlantUML empty state", async () => {
  const { container } = await setup({ kind: "plantuml", text: "' nothing here\n" });
  expect(container.querySelector(".empty-state")?.textContent).toBe("This file has no @startuml block.");
});

test("an edit that loses to an outside change shows the conflict toast and the outside text", async () => {
  const { container, mock } = await setup({ kind: "mermaid", text: "flowchart TD\n  A\n" });
  mock.conflictNext("flowchart TD\n  Theirs\n");
  type(container, "flowchart TD\n  Mine\n");
  expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
  expect(editorText(container)).toBe("flowchart TD\n  Theirs\n");
  expect(mock.text).toBe("flowchart TD\n  Theirs\n");
});

function withNotices(host: EditorHost): { host: EditorHost; emit: (notice: HostNotice) => void } {
  const handlers: ((notice: HostNotice) => void)[] = [];
  return {
    host: { ...host, onNotice: (handler) => (handlers.push(handler), () => undefined) },
    emit: (notice) => act(() => handlers.forEach((handler) => handler(notice))),
  };
}

test("a blocked edit turns the editor read-only and says why", async () => {
  let emit: (notice: HostNotice) => void = () => undefined;
  const { container, mock } = await setup({
    kind: "mermaid",
    text: "flowchart TD\n",
    override: (host) => {
      const wrapped = withNotices(host);
      emit = wrapped.emit;
      return wrapped.host;
    },
  });
  emit({ kind: "blocked", code: "too_large" });
  expect(screen.getByRole("alert").textContent).toContain("Orca refused the edit (too_large), so the editor is now read-only.");
  expect(screen.getByText("Read-only")).toBeTruthy();
  expect(container.querySelector(".cm-content")?.getAttribute("aria-readonly")).toBe("true");
  expect(mock.edits).toEqual([]);
});

test("a failed edit is reported but keeps the editor writable", async () => {
  let emit: (notice: HostNotice) => void = () => undefined;
  await setup({
    kind: "mermaid",
    text: "flowchart TD\n",
    override: (host) => {
      const wrapped = withNotices(host);
      emit = wrapped.emit;
      return wrapped.host;
    },
  });
  emit({ kind: "failed", code: "rate_limited" });
  expect(screen.getByRole("alert").textContent).toContain("Orca could not apply the edit (rate_limited).");
  expect(screen.queryByText("Read-only")).toBeNull();
});

test("a read-only file shows the chip and sends nothing", async () => {
  const { container, mock } = await setup({ kind: "mermaid", text: "flowchart TD\n", readOnly: true });
  expect(screen.getByText("Read-only")).toBeTruthy();
  expect(container.querySelector(".cm-content")?.getAttribute("aria-readonly")).toBe("true");
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(mock.edits).toEqual([]);
});

test("layout changes apply right away and are stored", async () => {
  const writeSetting = vi.fn<EditorHost["writeSetting"]>().mockResolvedValue(undefined);
  const { container } = await setup({ override: (host) => ({ ...host, writeSetting }) });
  fireEvent.click(screen.getByRole("button", { name: "Stacked" }));
  expect(container.querySelector(".workspace-rows")).not.toBeNull();
  expect(writeSetting).toHaveBeenCalledWith("layout", "rows");
  fireEvent.click(screen.getByRole("button", { name: "Single pane" }));
  fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
  expect(writeSetting).toHaveBeenCalledWith("singlePane", "preview");
  expect(container.querySelector<HTMLElement>("section.editor-pane")?.hidden).toBe(true);
  expect(container.querySelector<HTMLElement>("section.preview-pane")?.hidden).toBe(false);
  fireEvent.click(screen.getByRole("tab", { name: "Source" }));
  fireEvent.click(screen.getByRole("button", { name: "Word wrap" }));
  expect(writeSetting).toHaveBeenCalledWith("wordWrap", true);
});

test("a setting that cannot be stored is reported", async () => {
  const cause = new Error("capability_denied");
  const writeSetting = vi.fn<EditorHost["writeSetting"]>().mockRejectedValue(cause);
  const { container } = await setup({ override: (host) => ({ ...host, writeSetting }) });
  fireEvent.click(screen.getByRole("button", { name: "Stacked" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Couldn't save the setting.");
  expect(console.error).toHaveBeenCalledWith("[diagrampad] Failed to save the layout setting", cause);
  // The layout still applies for this tab.
  expect(container.querySelector(".workspace-rows")).not.toBeNull();
});

test("the code font follows Orca's typography and its changes", async () => {
  let emit: (typography: Typography) => void = () => undefined;
  const typography = { cssFontFamily: "Menlo", fontSize: 13, fontWeight: "400", lineHeight: 20, fontLigatures: false };
  const { container } = await setup({
    typography,
    override: (host) => ({ ...host, onTypography: (handler) => ((emit = (t) => act(() => handler(t))), () => undefined) }),
  });
  const app = container.querySelector<HTMLElement>(".app");
  expect(app?.style.getPropertyValue("--dp-code-size")).toBe("13px");
  emit({ ...typography, fontSize: 16 });
  expect(app?.style.getPropertyValue("--dp-code-size")).toBe("16px");
});

async function openExport(name: RegExp): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Export" }));
  const item = screen.getByRole("menuitem", { name });
  await waitFor(() => expect((item as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(item);
}

test("SVG export saves the open block's render under a numbered name", async () => {
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("saved");
  await setup({ override: (host) => ({ ...host, saveAs }) });
  fireEvent.change(screen.getByRole("combobox", { name: "Diagram block" }), { target: { value: "1" } });
  await previewShows("sequenceDiagram\n  A->>B: hi");
  await openExport(/SVG file/);
  expect(saveAs).toHaveBeenCalledTimes(1);
  const [request] = saveAs.mock.calls[0];
  expect(request.suggestedName).toBe("sequence-2.svg");
  expect(request.mimeType).toBe("image/svg+xml");
  expect(request.data).toContain("<text>sequenceDiagram");
  expect(request.data).not.toContain("@font-face");
  expect(await screen.findByText("Saved")).toBeTruthy();
});

test("SVG export of a single-block file uses the bare type name", async () => {
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("saved");
  await setup({ kind: "mermaid", text: "flowchart TD\n  A\n", override: (host) => ({ ...host, saveAs }) });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/SVG file/);
  expect(saveAs.mock.calls[0][0].suggestedName).toBe("flowchart.svg");
});

const PNG = { bytes: new ArrayBuffer(4), width: 20, height: 10 };

test("PNG export prepares first and saves from the Save click", async () => {
  vi.mocked(svgToPng).mockResolvedValue(PNG);
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("saved");
  await setup({ kind: "mermaid", text: "flowchart TD\n  A\n", override: (host) => ({ ...host, saveAs }) });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/PNG image/);
  expect(await screen.findByText("PNG ready · 20×10")).toBeTruthy();
  expect(saveAs).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(saveAs).toHaveBeenCalledWith({ suggestedName: "flowchart.png", mimeType: "image/png", data: PNG.bytes });
  await waitFor(() => expect(screen.queryByText(/PNG ready/)).toBeNull());
  expect(screen.getByText("Saved")).toBeTruthy();
});

test("a cancelled PNG save dialog keeps the bar so the person can save again", async () => {
  vi.mocked(svgToPng).mockResolvedValue(PNG);
  const saveAs = vi.fn<SaveAs>().mockResolvedValue("cancelled");
  await setup({ kind: "mermaid", text: "flowchart TD\n  A\n", override: (host) => ({ ...host, saveAs }) });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/PNG image/);
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1));
  await act(async () => undefined);
  expect(screen.getByText("PNG ready · 20×10")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel PNG export" }));
  expect(screen.queryByText(/PNG ready/)).toBeNull();
});

test("a prepared PNG is flagged once the diagram changes", async () => {
  vi.mocked(svgToPng).mockResolvedValue(PNG);
  const { container } = await setup({ kind: "mermaid", text: "flowchart TD\n  A\n" });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/PNG image/);
  await screen.findByText("PNG ready · 20×10");
  type(container, "flowchart TD\n  B\n");
  expect(await screen.findByText("The diagram changed after this PNG was prepared")).toBeTruthy();
});

test("a PNG that cannot be prepared is reported and the bar closes", async () => {
  const cause = new Error("too big");
  vi.mocked(svgToPng).mockRejectedValue(cause);
  await setup({ kind: "mermaid", text: "flowchart TD\n  A\n" });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/PNG image/);
  expect(await screen.findByText("Failed to export PNG.")).toBeTruthy();
  expect(screen.queryByText(/Preparing PNG/)).toBeNull();
  expect(console.error).toHaveBeenCalledWith("[diagrampad] Failed to export PNG.", cause);
});

test("a PNG prepared for one block is dropped when another block opens", async () => {
  let resolve: (png: typeof PNG) => void = () => undefined;
  vi.mocked(svgToPng).mockImplementation(() => new Promise((r) => (resolve = r)));
  await setup({});
  await previewShows("flowchart TD\n  A --> B");
  await openExport(/PNG image/);
  expect(screen.getByText(/Preparing PNG/)).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox", { name: "Diagram block" }), { target: { value: "1" } });
  expect(screen.queryByText(/Preparing PNG/)).toBeNull();
  await act(async () => resolve(PNG));
  expect(screen.queryByText(/PNG ready/)).toBeNull();
});

test("the picker's line numbers follow edits that move later blocks", async () => {
  const { container } = await setup({});
  const options = () => [...screen.getByRole("combobox", { name: "Diagram block" }).querySelectorAll("option")].map((o) => o.textContent);
  expect(options()).toEqual(["1 / 2 · flowchart · L4", "2 / 2 · sequence · L11"]);
  type(container, "flowchart TD\n  A --> B\n  B --> C\n  C --> D");
  expect(options()).toEqual(["1 / 2 · flowchart · L4", "2 / 2 · sequence · L13"]);
});

test("a resized split is stored under the current layout's ratio", async () => {
  const writeSetting = vi.fn<EditorHost["writeSetting"]>().mockResolvedValue(undefined);
  await setup({ settings: { layout: "rows", rowsRatio: 0.3 }, override: (host) => ({ ...host, writeSetting }) });
  const separator = screen.getByRole("separator", { name: "Resize editor and preview" });
  expect(separator.getAttribute("aria-valuenow")).toBe("30");
  fireEvent.keyDown(separator, { key: "ArrowDown" });
  // jsdom has no layout, so the pane is too small to split and the handle settles at half.
  expect(writeSetting).toHaveBeenCalledWith("rowsRatio", 0.5);
  expect(writeSetting).not.toHaveBeenCalledWith("columnsRatio", expect.anything());
  expect(separator.getAttribute("aria-valuenow")).toBe("50");
});

test("a second PNG request replaces the one still preparing", async () => {
  const pending: ((png: typeof PNG) => void)[] = [];
  vi.mocked(svgToPng).mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
  await setup({ kind: "mermaid", text: "flowchart TD\n  A\n" });
  await previewShows("flowchart TD\n  A\n");
  await openExport(/PNG image/);
  await openExport(/PNG image/);
  expect(pending).toHaveLength(2);
  await act(async () => pending[0]({ ...PNG, width: 99 }));
  expect(screen.queryByText(/PNG ready/)).toBeNull();
  expect(screen.getByText(/Preparing PNG/)).toBeTruthy();
  await act(async () => pending[1](PNG));
  expect(screen.getByText("PNG ready · 20×10")).toBeTruthy();
});

test("an empty .mmd file opens the editor, with export disabled until something renders", async () => {
  const { container } = await setup({ kind: "mermaid", text: "" });
  expect(container.querySelector(".empty-state")).toBeNull();
  expect(editorText(container)).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Export" }));
  expect((screen.getByRole("menuitem", { name: /SVG file/ }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("menuitem", { name: /PNG image/ }) as HTMLButtonElement).disabled).toBe(true);
});

test("an outside change to the open block keeps the cursor where it was", async () => {
  const { container, mock } = await setup({ kind: "mermaid", text: "flowchart TD\n  A --> B\n  B --> C\n" });
  const view = editorView(container);
  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(2).from + 4 } }));
  expect(screen.getByText("Ln 2, Col 5")).toBeTruthy();
  act(() => mock.replace("flowchart TD\n  A --> X\n  B --> C\n"));
  expect(editorText(container)).toBe("flowchart TD\n  A --> X\n  B --> C\n");
  expect(screen.getByText("Ln 2, Col 5")).toBeTruthy();
});

describe("render diagnostics", () => {
  const DIAGRAM = "flowchart TD\n  A --> B\n";
  const failure = (...diagnostics: Diagnostic[]): RenderOutcome => ({ ok: false, diagnostics });
  const BAD: Diagnostic = { severity: "error", message: "Unexpected token", from: { line: 2, column: 2 } };
  const NOTE: Diagnostic = { severity: "warning", message: "Unused node", from: { line: 2 } };

  /** Renders the source with the given outcome, except the source "ok", which renders cleanly. */
  function renderOutcomes(outcomes: Record<string, RenderOutcome>): void {
    vi.mocked(renderMermaid).mockImplementation(async (code) => outcomes[code.trim()] ?? (await fakeRender(code)));
  }

  afterEach(() => {
    vi.mocked(renderMermaid).mockImplementation(fakeRender);
  });

  test("an error keeps the last render stale and flags the Source tab; fixing it clears both, with no flicker while rendering", async () => {
    renderOutcomes({ bad: failure(BAD) });
    const { container } = await setup({ kind: "mermaid", text: DIAGRAM, settings: { layout: "single", singlePane: "preview" } });
    await previewShows(DIAGRAM);
    expect(screen.queryByRole("img", { name: "has errors" })).toBeNull();
    expect(container.querySelector(".preview-svg-stale")).toBeNull();

    type(container, "bad");
    await waitFor(() => expect(screen.getByRole("img", { name: "has errors" })).toBeTruthy());
    expect(container.querySelector(".preview-svg-stale")).not.toBeNull();
    expect(screen.getByText("Showing last valid render")).toBeTruthy();
    expect(screen.getByTestId("preview-svg").textContent).toBe(DIAGRAM);
    expect(container.querySelector(".error-banner")?.textContent).toContain("Parse error on line 2");

    // While the fix renders, the previous error stays (no flash of a clean state).
    type(container, "ok");
    expect(container.querySelector(".error-banner")).not.toBeNull();
    expect(screen.getByRole("img", { name: "has errors" })).toBeTruthy();
    await previewShows("ok");
    expect(container.querySelector(".error-banner")).toBeNull();
    expect(screen.queryByRole("img", { name: "has errors" })).toBeNull();
    expect(container.querySelector(".preview-svg-stale")).toBeNull();
  });

  test("a render that only warns shows the warning count but no error state anywhere", async () => {
    renderOutcomes({ warn: { ok: true, svg: '<svg viewBox="0 0 10 5"><text>warn</text></svg>', ms: 7, diagnostics: [NOTE], scheme: "light" } });
    const { container } = await setup({ kind: "mermaid", text: "warn", settings: { layout: "single", singlePane: "preview" } });
    await previewShows("warn");
    expect(container.querySelector(".status-warning")?.textContent).toBe("1 warning");
    expect(container.querySelector(".error-banner")).toBeNull();
    expect(container.querySelector(".preview-svg-stale")).toBeNull();
    expect(screen.queryByRole("img", { name: "has errors" })).toBeNull();
    expect(screen.queryByText("Showing last valid render")).toBeNull();
  });
});
