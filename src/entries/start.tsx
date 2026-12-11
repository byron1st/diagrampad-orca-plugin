import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import EditorApp from "../components/EditorApp";
import type { FileKind } from "../doc/blocks";
import { createHost } from "../host/orcaHost";
import { hostErrorCode, type EditorHost } from "../host/types";
import { DEFAULT_SETTINGS, parseSettings, type Settings } from "../lib/settings";
import type { Typography } from "../lib/typography";
import "../styles/workbench.css";
import "../styles/theme.css";
import "../styles/search.css";

async function loadSettings(host: EditorHost): Promise<Settings> {
  try {
    return parseSettings(await host.readSettings());
  } catch (cause: unknown) {
    console.error("[diagrampad] Failed to read settings; using the defaults", cause);
    return DEFAULT_SETTINGS;
  }
}

async function loadTypography(host: EditorHost): Promise<Typography | null> {
  try {
    return await host.readTypography();
  } catch (cause: unknown) {
    console.error("[diagrampad] Failed to read Orca's editor typography; using the mono font", cause);
    return null;
  }
}

/** Starts one custom editor; the entry (and so the manifest editor) fixes the file kind. */
export async function start(kind: FileKind): Promise<void> {
  const root = document.getElementById("root");
  if (!root) throw new Error("No #root element");
  const host = await createHost(kind);
  const [settings, typography] = await Promise.all([loadSettings(host), loadTypography(host)]);
  createRoot(root).render(
    <StrictMode>
      <EditorApp host={host} kind={kind} settings={settings} typography={typography} />
    </StrictMode>,
  );
}

/** Starts the editor; on failure logs the cause and leaves a message in the frame instead of a blank page. */
export function startOrReport(kind: FileKind): void {
  start(kind).catch((cause: unknown) => {
    console.error("[diagrampad] The editor failed to start", cause);
    const root = document.getElementById("root");
    if (!root) return;
    const message = document.createElement("p");
    message.className = "empty-state";
    message.setAttribute("role", "alert");
    message.textContent = `The editor couldn't open this file (${hostErrorCode(cause)}).`;
    root.replaceChildren(message);
  });
}
