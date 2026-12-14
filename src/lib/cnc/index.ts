import { build } from "./build";
import { lex } from "./lexer";
import type { CncParseResult } from "./model";
import { parse } from "./parser";
import type { Diagnostic, SourcePosition } from "../syntax";

export type * from "./model";

/** Offsets of each line start; `\r\n`, `\n` and a lone `\r` all end a line, as in CodeMirror. */
function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\r" && source[i + 1] === "\n") i++;
    if (c === "\n" || c === "\r") starts.push(i + 1);
  }
  return starts;
}

/**
 * Parses C&C source into a resolved model plus diagnostics (DSL 3-8).
 * Diagnostics are in source order. `model` is null when any error exists; with warnings only it is built.
 */
export function parseCnc(source: string): CncParseResult {
  const lexed = lex(source);
  const parsed = parse(lexed.tokens);
  const built = build(parsed.file);
  // Array.prototype.sort is stable: diagnostics at the same offset keep lexer, parser, model order.
  const raw = [...lexed.diagnostics, ...parsed.diagnostics, ...built.diagnostics].sort((a, b) => a.start - b.start);
  const starts = lineStarts(source);
  const at = (offset: number): SourcePosition => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - starts[lo] };
  };
  const diagnostics: Diagnostic[] = raw.map((d) => ({
    severity: d.severity,
    message: d.message,
    code: d.code,
    from: at(d.start),
    to: at(d.end),
  }));
  return { model: raw.some((d) => d.severity === "error") ? null : built.model, diagnostics };
}
