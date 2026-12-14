import { expect, test } from "vitest";
import { oneLine, xmlSafe } from "./text";

test("xmlSafe keeps what XML 1.0 allows: tab, newlines, printable text, astral characters", () => {
  expect(xmlSafe("a\tb\nc\rd 한글 é 😀 \u{10FFFF}")).toBe("a\tb\nc\rd 한글 é 😀 \u{10FFFF}");
  expect(xmlSafe("퟿�")).toBe("퟿�");
});

test("xmlSafe drops C0 controls (DSL \\b and \\f make U+0008 and U+000C), DEL-adjacent noncharacters and U+FFFE/U+FFFF", () => {
  for (let code = 0; code < 0x20; code++) {
    const c = String.fromCharCode(code);
    const kept = code === 0x09 || code === 0x0a || code === 0x0d;
    expect(xmlSafe(`a${c}b`), `U+${code.toString(16)}`).toBe(kept ? `a${c}b` : "ab");
  }
  expect(xmlSafe("a￾b￿c")).toBe("abc");
});

test("xmlSafe drops lone surrogates but keeps a valid pair", () => {
  expect(xmlSafe("a\uD800b")).toBe("ab");
  expect(xmlSafe("a\uDC00b")).toBe("ab");
  expect(xmlSafe("a😀b")).toBe("a😀b");
  // A reversed pair is two lone surrogates.
  expect(xmlSafe("\uDE00\uD83D")).toBe("");
  expect(xmlSafe("a\uD83D")).toBe("a");
});

test("xmlSafe leaves markup characters alone; escaping is the serializer's job", () => {
  expect(xmlSafe(`]]> <script> & "q"`)).toBe(`]]> <script> & "q"`);
});

test("oneLine folds each line break kind into one space, and also drops forbidden characters", () => {
  expect(oneLine("a\nb")).toBe("a b");
  expect(oneLine("a\r\nb")).toBe("a b");
  expect(oneLine("a\rb")).toBe("a b");
  expect(oneLine("a\n\nb")).toBe("a  b");
  expect(oneLine("a\b\fb\nc")).toBe("ab c");
  expect(oneLine("")).toBe("");
});
