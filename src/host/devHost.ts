import type { FileKind } from "../doc/blocks";
import type { SaveRequest, SaveResult } from "../lib/exportActions";
import "./devTheme.css";
import { DEBOUNCE_MS, type EditorHost, type HostNotice, type Typography } from "./types";

/** Test and manual-check hooks of the in-memory host (vite dev server, Playwright). */
export type DevHooks = {
  getFileText(): string;
  /** An outside write (agent, git). Drops a pending edit as Orca does, reporting the conflict. */
  replaceFromOutside(text: string): void;
  /** Every save dialog request, in order. */
  saved: SaveRequest[];
  /** What the next save dialogs answer; default `saved`. */
  saveResult: SaveResult;
  settings: Record<string, unknown>;
  setTypography(typography: Typography): void;
  /** Number of host.change calls so far. */
  changeCount(): number;
};

declare global {
  interface Window {
    /** Dev host: initial file text (set before the page script runs). */
    __diagramPadDevInitial?: string;
    __diagramPadDevReadOnly?: boolean;
    __diagramPadDevSettings?: Record<string, unknown>;
    __diagramPadDev?: DevHooks;
  }
}

const SAMPLES: Record<FileKind, string> = {
  mermaid: `flowchart TD
  A[Start] --> B{Check}
  B -->|yes| C[Done]
  B -->|no| D[Retry]
  D --> B
`,
  plantuml: `' Sample PlantUML file
@startuml
Alice -> Bob: Hello
Bob --> Alice: Hi
@enduml
`,
  markdown: `# DiagramPad

\`\`\`mermaid
flowchart LR
  A --> B --> C
\`\`\`

Some text between diagrams.

\`\`\`mermaid
sequenceDiagram
  Alice->>Bob: Hello
  Bob-->>Alice: Hi
\`\`\`

\`\`\`plantuml
@startuml
Alice -> Bob: Hello
@enduml
\`\`\`
`,
};

function applyScheme(dark: boolean): void {
  const classes = document.documentElement.classList;
  classes.toggle("dark", dark);
  classes.toggle("light", !dark);
}

/** In-memory stand-in for Orca: one file, a debounced session without merge, recorded saves, settings in memory. */
export function createDevHost(kind: FileKind): EditorHost {
  const initial = window.__diagramPadDevInitial ?? SAMPLES[kind];
  let fileText = initial;
  let draft: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let changes = 0;
  const replaceHandlers = new Set<(text: string) => void>();
  const noticeHandlers = new Set<(notice: HostNotice) => void>();
  const typographyHandlers = new Set<(typography: Typography) => void>();
  const readOnly = window.__diagramPadDevReadOnly === true;

  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  applyScheme(media?.matches ?? false);
  media?.addEventListener("change", (event) => applyScheme(event.matches));

  const commit = () => {
    clearTimeout(timer);
    if (draft !== null) fileText = draft;
    draft = null;
  };

  const hooks: DevHooks = {
    getFileText: () => fileText,
    replaceFromOutside(text) {
      const conflicted = draft !== null;
      clearTimeout(timer);
      draft = null;
      fileText = text;
      if (conflicted) noticeHandlers.forEach((handler) => handler({ kind: "conflict" }));
      replaceHandlers.forEach((handler) => handler(text));
    },
    saved: [],
    saveResult: "saved",
    settings: { ...window.__diagramPadDevSettings },
    setTypography: (typography) => typographyHandlers.forEach((handler) => handler(typography)),
    changeCount: () => changes,
  };
  window.__diagramPadDev = hooks;

  return {
    initial,
    readOnly,
    change(text) {
      if (readOnly) return;
      changes++;
      draft = text;
      clearTimeout(timer);
      timer = setTimeout(commit, DEBOUNCE_MS);
    },
    flush: async () => commit(),
    onReplace(handler) {
      replaceHandlers.add(handler);
      return () => replaceHandlers.delete(handler);
    },
    onNotice(handler) {
      noticeHandlers.add(handler);
      return () => noticeHandlers.delete(handler);
    },
    async saveAs(request) {
      hooks.saved.push(request);
      return hooks.saveResult;
    },
    readSettings: async () => ({ ...hooks.settings }),
    async writeSetting(key, value) {
      hooks.settings[key] = value;
    },
    readTypography: async () => null,
    onTypography(handler) {
      typographyHandlers.add(handler);
      return () => typographyHandlers.delete(handler);
    },
  };
}
