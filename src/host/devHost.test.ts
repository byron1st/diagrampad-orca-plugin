import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { extractBlocks, type FileKind } from "../doc/blocks";
import { parseCnc } from "../lib/cnc";
import { EXAMPLE } from "../lib/cnc/testSupport";
import { createDevHost, type DevHooks } from "./devHost";
import { DEBOUNCE_MS, type HostNotice } from "./types";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  delete window.__diagramPadDevInitial;
  delete window.__diagramPadDevReadOnly;
  delete window.__diagramPadDevSettings;
  delete window.__diagramPadDev;
});

function hooks(): DevHooks {
  const dev = window.__diagramPadDev;
  if (!dev) throw new Error("dev hooks missing");
  return dev;
}

test.each<FileKind>(["mermaid", "plantuml", "markdown"])("opens a %s sample with at least one diagram block", (kind) => {
  const host = createDevHost(kind);
  expect(host.readOnly).toBe(false);
  expect(extractBlocks(kind, host.initial).length).toBeGreaterThan(0);
  expect(hooks().getFileText()).toBe(host.initial);
});

test("opens the injected initial text", () => {
  window.__diagramPadDevInitial = "graph TD\n";
  expect(createDevHost("mermaid").initial).toBe("graph TD\n");
});

test("writes the last change once the debounce has passed", async () => {
  window.__diagramPadDevInitial = "a";
  const host = createDevHost("mermaid");
  host.change("b");
  host.change("c");
  expect(hooks().changeCount()).toBe(2);
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
  expect(hooks().getFileText()).toBe("a");
  await vi.advanceTimersByTimeAsync(1);
  expect(hooks().getFileText()).toBe("c");
});

test("flush writes the pending change right away", async () => {
  window.__diagramPadDevInitial = "a";
  const host = createDevHost("mermaid");
  host.change("b");
  await host.flush();
  expect(hooks().getFileText()).toBe("b");
});

test("an outside write drops a pending edit and reports the conflict", async () => {
  window.__diagramPadDevInitial = "a";
  const host = createDevHost("mermaid");
  const notices: HostNotice[] = [];
  const replaced: string[] = [];
  host.onNotice((notice) => notices.push(notice));
  host.onReplace((text) => replaced.push(text));
  host.change("mine");
  hooks().replaceFromOutside("theirs");
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  expect(hooks().getFileText()).toBe("theirs");
  expect(replaced).toEqual(["theirs"]);
  expect(notices).toEqual([{ kind: "conflict" }]);
});

test("an outside write without a pending edit is a plain replace", async () => {
  window.__diagramPadDevInitial = "a";
  const host = createDevHost("mermaid");
  const notices: HostNotice[] = [];
  const replaced: string[] = [];
  host.onNotice((notice) => notices.push(notice));
  const off = host.onReplace((text) => replaced.push(text));
  host.change("mine");
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  hooks().replaceFromOutside("theirs");
  off();
  hooks().replaceFromOutside("later");
  expect(replaced).toEqual(["theirs"]);
  expect(notices).toEqual([]);
});

test("a read-only file ignores changes", async () => {
  window.__diagramPadDevInitial = "a";
  window.__diagramPadDevReadOnly = true;
  const host = createDevHost("mermaid");
  expect(host.readOnly).toBe(true);
  host.change("b");
  await host.flush();
  expect(hooks().getFileText()).toBe("a");
  expect(hooks().changeCount()).toBe(0);
});

test("records save requests and answers with the configured result", async () => {
  const host = createDevHost("mermaid");
  const request = { suggestedName: "a.svg", mimeType: "image/svg+xml", data: "<svg/>" };
  expect(await host.saveAs(request)).toBe("saved");
  hooks().saveResult = "cancelled";
  expect(await host.saveAs(request)).toBe("cancelled");
  expect(hooks().saved).toEqual([request, request]);
});

test("keeps settings in memory, starting from the injected ones", async () => {
  window.__diagramPadDevSettings = { layout: "rows" };
  const host = createDevHost("mermaid");
  const read = await host.readSettings();
  expect(read).toEqual({ layout: "rows" });
  read.layout = "mutated";
  await host.writeSetting("wordWrap", true);
  expect(await host.readSettings()).toEqual({ layout: "rows", wordWrap: true });
  expect(window.__diagramPadDevSettings).toEqual({ layout: "rows" });
});

test("has no typography of its own but forwards set typography to subscribers", async () => {
  const host = createDevHost("mermaid");
  expect(await host.readTypography()).toBeNull();
  const seen = vi.fn();
  const off = host.onTypography(seen);
  const typography = { cssFontFamily: "Menlo", fontSize: 13, fontWeight: "400", lineHeight: 20, fontLigatures: false };
  hooks().setTypography(typography);
  off();
  hooks().setTypography({ ...typography, fontSize: 20 });
  expect(seen.mock.calls).toEqual([[typography]]);
});

test("follows the system color scheme", () => {
  const listeners: ((event: { matches: boolean }) => void)[] = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-color-scheme: dark)",
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => listeners.push(listener),
  }));
  try {
    createDevHost("mermaid");
    const classes = document.documentElement.classList;
    expect([classes.contains("dark"), classes.contains("light")]).toEqual([true, false]);
    listeners.forEach((listener) => listener({ matches: false }));
    expect([classes.contains("dark"), classes.contains("light")]).toEqual([false, true]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("opens a cnc sample as one C&C block that parses without diagnostics", () => {
  const host = createDevHost("cnc");
  expect(host.readOnly).toBe(false);
  expect(extractBlocks("cnc", host.initial)).toMatchObject([{ index: 0, syntaxId: "cnc", content: host.initial }]);
  expect(hooks().getFileText()).toBe(host.initial);
  expect(parseCnc(host.initial).diagnostics).toEqual([]);
});

test("the cnc sample is the DSL example, up to surrounding blank lines", () => {
  expect(createDevHost("cnc").initial.trim()).toBe(EXAMPLE.trim());
});
