/**
 * Local stand-in for `orca/testing` (`mockEditorHost`, `hostError`), whose runtime ships with the Orca CLI
 * (`orca plugin test`) and is not on npm. Vitest aliases `orca/testing` here; the types stay those of
 * `.orca-types/orca-testing`. It emulates the frame shell's text `document.session` without `merge`:
 * an edit refused with `conflict` drops the draft, takes the outside document, and rejects `flush()`.
 */
import type { Disposable } from "orca/host";
import type { EditorSession, EditorSessionOptions, FrameEvents, OrcaFrameApi } from "orca/frame";
import type { HostError, MockEditorEdit, MockEditorFile, MockEditorHost, MockEditorHostOptions } from "orca/testing";

export function hostError(code: string, message = code, retryAfterMs?: number): HostError {
  return Object.assign(new Error(message), { code, retryable: code === "rate_limited", retryAfterMs });
}

type Listener = (payload: unknown) => unknown;

let current: MockEditorHost | null = null;

export function mockEditorHost(file: MockEditorFile, options: MockEditorHostOptions = {}): MockEditorHost {
  current?.dispose();
  if (!("text" in file)) throw new Error("The local mockEditorHost stand-in supports text files only");
  let text = file.text;
  let version = 1;
  const edits: MockEditorEdit[] = [];
  const listeners = new Map<string, Set<Listener>>();
  let conflict: { outside?: string } | null = null;
  const replaceHandlers = new Set<(value: string) => void>();
  const readOnly = options.readOnly ?? false;

  const emit = (event: string, payload: unknown) => [...(listeners.get(event) ?? [])].map((handler) => handler(payload));

  // Session state: the local value, the draft not sent yet, and the version it was made against.
  let value = text;
  let draft: string | null = null;
  let base = version;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let debounceMs = 250;

  const applyEdit = (baseVersion: number, content: string): Promise<null> => {
    if (readOnly) {
      edits.push({ baseVersion, content: { kind: "text", text: content }, refused: "not_permitted" });
      return Promise.reject(hostError("not_permitted"));
    }
    if (conflict) {
      if (conflict.outside !== undefined) {
        text = conflict.outside;
        version++;
      }
      conflict = null;
      edits.push({ baseVersion, content: { kind: "text", text: content }, refused: "conflict" });
      return Promise.reject(hostError("conflict"));
    }
    if (baseVersion !== version) {
      edits.push({ baseVersion, content: { kind: "text", text: content }, refused: "conflict" });
      return Promise.reject(hostError("conflict"));
    }
    edits.push({ baseVersion, content: { kind: "text", text: content } });
    text = content;
    return Promise.resolve(null);
  };

  const send = async (): Promise<void> => {
    clearTimeout(timer);
    if (draft === null) return;
    const next = draft;
    draft = null;
    try {
      await applyEdit(base, next);
    } catch (error: unknown) {
      if ((error as HostError).code === "conflict") {
        // No merge: the outside document wins and the draft is dropped.
        value = text;
        base = version;
        replaceHandlers.forEach((handler) => handler(value));
      } else draft = next;
      throw error;
    }
  };

  const session: EditorSession<string> = {
    get value() {
      return value;
    },
    readOnly,
    change(next) {
      if (readOnly) return;
      value = next;
      if (draft === null) base = version;
      draft = next;
      clearTimeout(timer);
      timer = setTimeout(() => void send().catch(() => undefined), debounceMs);
    },
    flush: send,
    onReplace(handler) {
      replaceHandlers.add(handler);
      return { dispose: () => replaceHandlers.delete(handler) };
    },
    dispose() {
      replaceHandlers.clear();
      clearTimeout(timer);
    },
  };

  const on = <E extends keyof FrameEvents>(event: E, handler: (payload: FrameEvents[E]) => unknown): Disposable => {
    const set = listeners.get(event) ?? new Set<Listener>();
    listeners.set(event, set);
    const listener = handler as Listener;
    set.add(listener);
    return { dispose: () => set.delete(listener) };
  };

  const orca = {
    api: { major: 1, minor: 10 },
    locale: options.locale ?? "en-US",
    on,
    document: {
      async session<T>(sessionOptions?: EditorSessionOptions<T>): Promise<EditorSession<T>> {
        if (sessionOptions?.merge || sessionOptions?.decode || sessionOptions?.encode) {
          throw new Error("The local mockEditorHost stand-in supports plain text sessions without merge only");
        }
        debounceMs = sessionOptions?.debounceMs ?? 250;
        value = text;
        base = version;
        return session as unknown as EditorSession<T>;
      },
    },
  } as unknown as OrcaFrameApi;

  Object.assign(globalThis, { orca });

  const host: MockEditorHost = {
    orca,
    get text() {
      return text;
    },
    bytes: undefined,
    get version() {
      return version;
    },
    edits,
    replace(next) {
      if (typeof next !== "string") throw new Error("text files only");
      text = next;
      version++;
      // A pending draft keeps the local value; its send meets the new version and is refused.
      if (draft === null) {
        value = next;
        base = version;
        replaceHandlers.forEach((handler) => handler(next));
      }
    },
    conflictNext(outside) {
      if (outside !== undefined && typeof outside !== "string") throw new Error("text files only");
      conflict = { outside };
    },
    async flush() {
      await Promise.all(emit("editor.flush", undefined));
    },
    setTheme(colorScheme) {
      emit("theme", { colorScheme });
    },
    dispose() {
      session.dispose();
      delete (globalThis as { orca?: unknown }).orca;
      if (current === host) current = null;
    },
  };
  current = host;
  return host;
}

