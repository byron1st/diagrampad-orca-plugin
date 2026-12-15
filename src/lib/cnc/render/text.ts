// What XML 1.0 allows (Char production). With the u flag a lone surrogate counts as a code point outside the ranges, so it matches too.
// eslint-disable-next-line no-control-regex -- the control characters are the point
const XML_FORBIDDEN = /[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu;

/** Removes the characters XML 1.0 forbids (DSL `\b` and `\f` make U+0008 and U+000C), so the SVG stays well-formed. */
export function xmlSafe(text: string): string {
  return text.replace(XML_FORBIDDEN, "");
}

/** Text for one drawn line: XML-safe, each line break folded into one space. */
export function oneLine(text: string): string {
  return xmlSafe(text).replace(/\r\n|[\r\n]/g, " ");
}
