import type { OrcaFrameApi } from "orca/frame";
import { hostError, mockEditorHost } from "orca/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createHost, createOrcaHost } from "./orcaHost";
import { DEBOUNCE_MS, hostErrorCode, type HostNotice } from "./types";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

async function settle(ms = DEBOUNCE_MS): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

test("sends the whole file text once the debounce has passed", async () => {
  const mock = mockEditorHost({ text: "graph TD\n" });
  const host = await createOrcaHost(mock.orca);
  expect(host.initial).toBe("graph TD\n");
  expect(host.readOnly).toBe(false);
  host.change("graph LR\n");
  host.change("graph LR\n  A\n");
  expect(mock.edits).toHaveLength(0);
  await settle();
  expect(mock.edits.map((e) => e.content)).toEqual([{ kind: "text", text: "graph LR\n  A\n" }]);
  expect(mock.text).toBe("graph LR\n  A\n");
  mock.dispose();
});

test("an outside change reaches onReplace", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  const seen: string[] = [];
  host.onReplace((text) => seen.push(text));
  mock.replace("b");
  expect(seen).toEqual(["b"]);
  mock.dispose();
});

test("an outside write before the first subscription is not lost", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  mock.replace("b");
  const handler = vi.fn();
  host.onReplace(handler);
  await Promise.resolve();
  expect(handler).toHaveBeenCalledWith("b");
  mock.dispose();
});

test("a conflicting edit loses to the outside document and reports a conflict", async () => {
  const mock = mockEditorHost({ text: "mine?" });
  const host = await createOrcaHost(mock.orca);
  const replaced: string[] = [];
  const notices: HostNotice[] = [];
  host.onReplace((text) => replaced.push(text));
  host.onNotice((notice) => notices.push(notice));
  mock.conflictNext("outside");
  host.change("mine");
  await settle();
  expect(mock.edits.at(-1)?.refused).toBe("conflict");
  expect(mock.text).toBe("outside");
  expect(replaced).toEqual(["outside"]);
  expect(notices).toEqual([{ kind: "conflict" }]);
  mock.dispose();
});

test("Orca's save flush sends the pending edit right away", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  host.change("b");
  await mock.flush();
  expect(mock.text).toBe("b");
  mock.dispose();
});

test("a read-only document keeps the editor from sending anything", async () => {
  const mock = mockEditorHost({ text: "a" }, { readOnly: true });
  const host = await createOrcaHost(mock.orca);
  expect(host.readOnly).toBe(true);
  host.change("b");
  await settle();
  expect(mock.edits).toEqual([]);
  mock.dispose();
});

function fakeOrca(overrides: Partial<Record<string, unknown>> = {}): { orca: OrcaFrameApi; flush: ReturnType<typeof vi.fn> } {
  const flush = vi.fn().mockResolvedValue(undefined);
  const session = { value: "a", readOnly: false, change: vi.fn(), flush, onReplace: () => ({ dispose: vi.fn() }), dispose: vi.fn() };
  const orca = {
    on: vi.fn(() => ({ dispose: vi.fn() })),
    document: { session: async () => session },
    settings: { get: vi.fn().mockResolvedValue({ layout: "rows" }), set: vi.fn().mockResolvedValue(undefined) },
    host: { has: vi.fn(() => true), call: vi.fn() },
    ...overrides,
  } as unknown as OrcaFrameApi;
  return { orca, flush };
}

test.each(["too_large", "not_permitted"])("a %s refusal blocks further edits", async (code) => {
  const { orca, flush } = fakeOrca();
  const host = await createOrcaHost(orca);
  const notices: HostNotice[] = [];
  host.onNotice((notice) => notices.push(notice));
  flush.mockRejectedValueOnce(hostError(code));
  host.change("b");
  await settle();
  expect(notices).toEqual([{ kind: "blocked", code }]);
  host.change("c");
  await settle();
  expect(flush).toHaveBeenCalledTimes(1);
  expect(console.error).toHaveBeenCalledWith(`[diagrampad] Orca refused an edit (${code})`, expect.any(Error));
});

test("an unknown refusal code is reported as action_failed", async () => {
  const { orca, flush } = fakeOrca();
  const host = await createOrcaHost(orca);
  const notices: HostNotice[] = [];
  host.onNotice((notice) => notices.push(notice));
  flush.mockRejectedValueOnce(hostError("brand_new_code"));
  await host.flush();
  expect(notices).toEqual([{ kind: "failed", code: "action_failed" }]);
  expect(hostErrorCode(new Error("plain"))).toBe("action_failed");
});

test("saveAs is unavailable without files, and passes the dialog result through", async () => {
  const request = { suggestedName: "a.svg", mimeType: "image/svg+xml", data: "<svg/>" };
  expect(await (await createOrcaHost(fakeOrca().orca)).saveAs(request)).toBe("unavailable");
  const saveAs = vi.fn().mockResolvedValue({ status: "cancelled" });
  const host = await createOrcaHost(fakeOrca({ files: { saveAs } }).orca);
  expect(await host.saveAs(request)).toBe("cancelled");
  expect(saveAs).toHaveBeenCalledWith(request);
});

test("settings and typography go through Orca", async () => {
  const typography = { fontFamily: "Menlo", cssFontFamily: '"Menlo"', fontSize: 13, fontWeight: "400", lineHeight: 20, fontLigatures: false, wordWrap: "off" as const, minimap: false };
  const { orca } = fakeOrca();
  vi.mocked(orca.host.call).mockResolvedValue(typography);
  const host = await createOrcaHost(orca);
  expect(await host.readSettings()).toEqual({ layout: "rows" });
  await host.writeSetting("layout", "single");
  expect(orca.settings.set).toHaveBeenCalledWith("layout", "single");
  expect(await host.readTypography()).toEqual({ cssFontFamily: '"Menlo"', fontSize: 13, fontWeight: "400", lineHeight: 20, fontLigatures: false });
  vi.mocked(orca.host.has).mockReturnValue(false);
  expect(await host.readTypography()).toBeNull();
});

test("an outside change during the debounce is the same conflict, reported once", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  const notices: HostNotice[] = [];
  const replaced: string[] = [];
  host.onNotice((notice) => notices.push(notice));
  host.onReplace((text) => replaced.push(text));
  host.change("mine");
  mock.replace("outside");
  await settle();
  expect(mock.text).toBe("outside");
  expect(replaced).toEqual(["outside"]);
  expect(notices).toEqual([{ kind: "conflict" }]);
  // Once acknowledged, an outside change is a plain replace.
  host.change("next");
  await settle();
  mock.replace("later");
  expect(notices).toHaveLength(1);
  mock.dispose();
});

test("Orca's save flush sees the refusal of a conflicting edit", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  const notices: HostNotice[] = [];
  host.onNotice((notice) => notices.push(notice));
  mock.conflictNext("outside");
  host.change("mine");
  await expect(mock.flush()).rejects.toMatchObject({ code: "conflict" });
  expect(mock.text).toBe("outside");
  expect(notices).toEqual([{ kind: "conflict" }]);
  mock.dispose();
});

test("host.flush resolves even when Orca refuses the edit", async () => {
  const { orca, flush } = fakeOrca();
  const host = await createOrcaHost(orca);
  flush.mockRejectedValueOnce(hostError("timeout"));
  await expect(host.flush()).resolves.toBeUndefined();
});

test("a failed edit does not make the editor read-only", async () => {
  const { orca, flush } = fakeOrca();
  const host = await createOrcaHost(orca);
  const notices: HostNotice[] = [];
  host.onNotice((notice) => notices.push(notice));
  flush.mockRejectedValueOnce(hostError("rate_limited"));
  host.change("b");
  await settle();
  host.change("c");
  await settle();
  expect(notices).toEqual([{ kind: "failed", code: "rate_limited" }]);
  expect(flush).toHaveBeenCalledTimes(2);
});

test("unsubscribed handlers hear nothing more", async () => {
  const mock = mockEditorHost({ text: "a" });
  const host = await createOrcaHost(mock.orca);
  const replaced = vi.fn();
  const noticed = vi.fn();
  host.onReplace(replaced)();
  host.onNotice(noticed)();
  host.change("mine");
  mock.replace("outside");
  await settle();
  expect(mock.text).toBe("outside");
  expect(replaced).not.toHaveBeenCalled();
  expect(noticed).not.toHaveBeenCalled();
  mock.dispose();
});

test("typography changes reach the subscriber with only the code font fields, until unsubscribed", async () => {
  const handlers: ((payload: unknown) => void)[] = [];
  const dispose = vi.fn();
  const { orca } = fakeOrca({
    on: vi.fn((event: string, handler: (payload: unknown) => void) => {
      if (event === "editor.typography.changed") handlers.push(handler);
      return { dispose };
    }),
  });
  const host = await createOrcaHost(orca);
  const seen = vi.fn();
  const off = host.onTypography(seen);
  handlers.forEach((handler) =>
    handler({ fontFamily: "Menlo", cssFontFamily: '"Menlo"', fontSize: 15, fontWeight: "400", lineHeight: 22, fontLigatures: true, wordWrap: "on", minimap: false }),
  );
  expect(seen).toHaveBeenCalledWith({ cssFontFamily: '"Menlo"', fontSize: 15, fontWeight: "400", lineHeight: 22, fontLigatures: true });
  off();
  expect(dispose).toHaveBeenCalled();
});

test("settings failures reject so the caller can report them", async () => {
  const { orca } = fakeOrca();
  vi.mocked(orca.settings.get).mockRejectedValue(hostError("unavailable"));
  vi.mocked(orca.settings.set).mockRejectedValue(hostError("capability_denied"));
  const host = await createOrcaHost(orca);
  await expect(host.readSettings()).rejects.toMatchObject({ code: "unavailable" });
  await expect(host.writeSetting("layout", "rows")).rejects.toMatchObject({ code: "capability_denied" });
});

test("a frame without a document API cannot host the editor", async () => {
  await expect(createOrcaHost(fakeOrca({ document: undefined }).orca)).rejects.toThrow();
});

test.each(["invalid_request", "consent_required", "cancelled", "conflict", "too_large"])("keeps the known code %s as-is", (code) => {
  expect(hostErrorCode(hostError(code))).toBe(code);
});

test("an error code that is not a string counts as action_failed", () => {
  expect(hostErrorCode({ code: 42 })).toBe("action_failed");
  expect(hostErrorCode(null)).toBe("action_failed");
  expect(hostErrorCode("conflict")).toBe("action_failed");
});

test("createHost uses Orca inside an Orca frame and the dev host elsewhere", async () => {
  const mock = mockEditorHost({ text: "from orca" });
  expect((await createHost("mermaid")).initial).toBe("from orca");
  mock.dispose();
  const devHost = await createHost("mermaid");
  expect(devHost.initial).not.toBe("from orca");
  expect(window.__diagramPadDev?.getFileText()).toBe(devHost.initial);
  delete window.__diagramPadDev;
});
