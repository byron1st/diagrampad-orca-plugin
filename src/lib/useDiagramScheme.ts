import { useSyncExternalStore } from "react";
import type { DiagramScheme } from "./diagramTheme";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const current = (): DiagramScheme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/** The scheme to draw diagrams in: Orca puts `dark` or `light` on the frame's `<html>` and switches it in place. */
export function useDiagramScheme(): DiagramScheme {
  return useSyncExternalStore(subscribe, current);
}
