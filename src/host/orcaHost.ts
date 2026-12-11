import type { OrcaFrameApi } from "orca/frame";
import type { FileKind } from "../doc/blocks";
import { DEBOUNCE_MS, hostErrorCode, type EditorHost, type HostNotice, type Typography } from "./types";

type TypographyPayload = Typography & Record<string, unknown>;

function pickTypography(t: TypographyPayload): Typography {
  return { cssFontFamily: t.cssFontFamily, fontSize: t.fontSize, fontWeight: t.fontWeight, lineHeight: t.lineHeight, fontLigatures: t.fontLigatures };
}

/**
 * The Orca custom editor host: one `document.session` over the whole file text, without `merge`, so a
 * conflicting edit loses to the outside document (Orca's default) and Orca's banner handles a dirty tab.
 * A refusal only shows as a rejected `flush()`, so the host flushes after each debounce itself. The
 * session's own send can win that race and swallow a `conflict`, so an outside document arriving while
 * an edit is unacknowledged counts as the conflict too (reported once per edit).
 */
export async function createOrcaHost(orca: OrcaFrameApi): Promise<EditorHost> {
  const documentApi = orca.document;
  if (!documentApi) throw new Error("This Orca frame has no document API");
  const session = await documentApi.session<string>({ debounceMs: DEBOUNCE_MS });
  const initial = session.value;
  const notices = new Set<(notice: HostNotice) => void>();
  const replaceHandlers = new Set<(text: string) => void>();
  let blocked = false;
  // Rises with each change; `acked` is the last one a flush settled, so `edit > acked` means unacknowledged.
  let edit = 0;
  let acked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let startupChecked = false;

  const notify = (notice: HostNotice) => notices.forEach((handler) => handler(notice));
  const conflicted = () => {
    if (edit === acked) return;
    acked = edit;
    notify({ kind: "conflict" });
  };
  const refused = (error: unknown) => {
    const code = hostErrorCode(error);
    console.error(`[diagrampad] Orca refused an edit (${code})`, error);
    if (code === "conflict") conflicted();
    else if (code === "too_large" || code === "not_permitted") {
      blocked = true;
      notify({ kind: "blocked", code });
    } else notify({ kind: "failed", code });
  };
  // The raw promise, with the refusal reported: Orca's editor.flush waits for it and must see a rejection.
  const send = () => {
    clearTimeout(timer);
    const sending = edit;
    const sent = session.flush();
    sent.then(() => {
      acked = Math.max(acked, sending);
    }, refused);
    return sent;
  };

  session.onReplace((text) => {
    conflicted();
    replaceHandlers.forEach((handler) => handler(text));
  });

  orca.on("editor.flush", () => send());

  return {
    initial,
    readOnly: session.readOnly,
    change(text) {
      if (session.readOnly || blocked) return;
      edit++;
      session.change(text);
      clearTimeout(timer);
      timer = setTimeout(send, DEBOUNCE_MS);
    },
    flush: () => send().catch(() => undefined),
    onReplace(handler) {
      replaceHandlers.add(handler);
      if (!startupChecked) {
        startupChecked = true;
        // An outside write between session creation and the first subscription would otherwise be lost.
        if (session.value !== initial) {
          const missed = session.value;
          queueMicrotask(() => handler(missed));
        }
      }
      return () => replaceHandlers.delete(handler);
    },
    onNotice(handler) {
      notices.add(handler);
      return () => notices.delete(handler);
    },
    async saveAs(request) {
      // No await before this call: the dialog needs the click's user activation.
      if (!orca.files) return "unavailable";
      const result = await orca.files.saveAs(request);
      return result.status;
    },
    async readSettings() {
      return orca.settings.get();
    },
    async writeSetting(key, value) {
      await orca.settings.set(key, value);
    },
    async readTypography() {
      if (!orca.host.has("editor.readTypography")) return null;
      return pickTypography(await orca.host.call("editor.readTypography"));
    },
    onTypography(handler) {
      const subscription = orca.on("editor.typography.changed", (payload) => handler(pickTypography(payload)));
      return () => subscription.dispose();
    },
  };
}

/**
 * Orca's host inside an Orca frame; the in-memory dev host on the vite dev server (and so in E2E).
 * The production build drops the dev host: `import.meta.env.DEV` is false there.
 */
export async function createHost(kind: FileKind): Promise<EditorHost> {
  const orca = (globalThis as { orca?: OrcaFrameApi }).orca;
  if (orca) return createOrcaHost(orca);
  if (import.meta.env.DEV) {
    const { createDevHost } = await import("./devHost");
    return createDevHost(kind);
  }
  throw new Error("Not running inside an Orca frame");
}
