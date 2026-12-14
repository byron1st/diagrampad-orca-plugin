import { waitFor } from "@testing-library/react";
import { hostError, mockEditorHost, type MockEditorHost } from "orca/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { start, startOrReport } from "./start";

// The diagram engines do not run in jsdom.
vi.mock("../lib/render", () => ({ renderMermaid: vi.fn(async () => ({ ok: true, svg: '<svg viewBox="0 0 1 1"></svg>', ms: 1, diagnostics: [] })) }));
vi.mock("../lib/plantumlRender", () => ({ renderPlantuml: vi.fn(async () => ({ ok: true, svg: '<svg viewBox="0 0 1 1"></svg>', ms: 1, diagnostics: [] })) }));

const TYPOGRAPHY = { fontFamily: "Menlo", cssFontFamily: '"Menlo"', fontSize: 15, fontWeight: "400", lineHeight: 22, fontLigatures: false, wordWrap: "off", minimap: false };

let mock: MockEditorHost | null = null;
let root: HTMLElement;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
});

afterEach(() => {
  root.remove();
  mock?.dispose();
  mock = null;
  delete (globalThis as { orca?: unknown }).orca;
});

function orcaWith(services: { get: () => Promise<Record<string, unknown>>; call: () => Promise<unknown> }): MockEditorHost {
  const host = mockEditorHost({ text: "flowchart TD\n  A --> B\n" });
  Object.assign(host.orca, {
    settings: { get: services.get, set: vi.fn().mockResolvedValue(undefined) },
    host: { has: () => true, call: services.call },
  });
  return host;
}

test("opens the editor with the stored settings and Orca's code font", async () => {
  mock = orcaWith({ get: async () => ({ layout: "rows", wordWrap: true }), call: async () => TYPOGRAPHY });
  await start("mermaid");
  await waitFor(() => expect(root.querySelector("main.workspace-rows")).not.toBeNull());
  expect(root.querySelector<HTMLElement>(".app")?.style.getPropertyValue("--dp-code-size")).toBe("15px");
  expect(root.querySelector(".cm-content")?.textContent).toContain("A --> B");
});

test("falls back to the default settings and the mono font when Orca cannot read them", async () => {
  const settingsError = hostError("unavailable");
  const typographyError = hostError("timeout");
  mock = orcaWith({ get: () => Promise.reject(settingsError), call: () => Promise.reject(typographyError) });
  await start("mermaid");
  await waitFor(() => expect(root.querySelector("main.workspace-columns")).not.toBeNull());
  expect(root.querySelector<HTMLElement>(".app")?.style.getPropertyValue("--dp-code-font")).toBe("var(--orca-font-mono)");
  expect(console.error).toHaveBeenCalledWith("[diagrampad] Failed to read settings; using the defaults", settingsError);
  expect(console.error).toHaveBeenCalledWith("[diagrampad] Failed to read Orca's editor typography; using the mono font", typographyError);
});

test("a frame that cannot open the file shows why instead of a blank page", async () => {
  Object.assign(globalThis, { orca: {} });
  startOrReport("mermaid");
  await waitFor(() => expect(root.querySelector("[role=alert]")?.textContent).toBe("The editor couldn't open this file (action_failed)."));
  expect(console.error).toHaveBeenCalledWith("[diagrampad] The editor failed to start", expect.any(Error));
});
