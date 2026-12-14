import type { SourcePosition } from "../syntax";
import type { CncParseResult } from "./model";

/** Test support only; no entry imports this. `parseCnc` always fills every field that `Diagnostic` leaves optional. */
export type Pos = { line: number; column: number };
export type Placed = { code: string; severity: "error" | "warning"; message: string; from: Pos; to: Pos };

function pos(p: SourcePosition | undefined, what: string): Pos {
  if (p?.column === undefined) throw new Error(`diagnostic without ${what}`);
  return { line: p.line, column: p.column };
}

/** The result's diagnostics with `code`, `from` and `to` guaranteed, so a test can read them without narrowing. */
export function placed(result: CncParseResult): Placed[] {
  return result.diagnostics.map((d) => {
    if (d.code === undefined) throw new Error("diagnostic without a code");
    return { code: d.code, severity: d.severity, message: d.message, from: pos(d.from, "from"), to: pos(d.to, "to") };
  });
}
