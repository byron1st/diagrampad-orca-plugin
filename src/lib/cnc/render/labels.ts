import type { CncComponent, CncConnector, CncPort, CncRole } from "../model";
import { oneLine } from "./text";

/**
 * The strings that are drawn, in one place: `graph.ts` measures exactly these and `svg.ts` draws them, so a box is
 * never sized for text other than the text in it.
 */

/** A component's title, and its `«stereotype»` when it has one. */
export function componentText(c: CncComponent): { title: string; stereotype: string | null } {
  return { title: oneLine(c.title), stereotype: c.stereotype === null ? null : `«${oneLine(c.stereotype)}»` };
}

/** The text in a connector's pill. */
export function connectorText(c: CncConnector): string {
  return oneLine(c.header);
}

/** The name beside a port's ■. */
export function portText(p: CncPort): string {
  return oneLine(p.title);
}

/** The name beside a role's ○: `×N` follows it when two or more attachments end on it. */
export function roleText(role: CncRole): string {
  return oneLine(role.attachmentCount >= 2 ? `${role.title} ×${role.attachmentCount}` : role.title);
}
