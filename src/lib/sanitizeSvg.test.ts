import { expect, test } from "vitest";
import { sanitizeSvg as sanitizeDocument } from "./sanitizeSvg";

const sanitizeSvg = (svg: string): string => sanitizeDocument(new DOMParser().parseFromString(svg, "image/svg+xml"));

test("removes scripts, event handlers, javascript: links and external references", () => {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" onload="alert(1)">',
    "<script>alert(2)</script>",
    '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>',
    '<a href="javascript:alert(3)"><text onclick="alert(4)">A</text></a>',
    '<a xlink:href="https://example.com"><text>B</text></a>',
    '<image href="http://example.com/x.png" width="1" height="1"/>',
    '<image href="data:image/png;base64,AAAA" width="1" height="1"/>',
    '<use href="#shape"/><use xlink:href="#other"/>',
    '<a xmlns:x="http://www.w3.org/1999/xlink" x:href="javascript:alert(5)"><text>C</text></a>',
    '<set attributeName="href" to="javascript:alert(6)"/><animate attributeName="href" values="https://example.com"/>',
    '<style>@import url(https://example.com/a.css);</style><style>.keep{fill:red}</style>',
    '<rect style="fill:url(https://example.com/p.svg#a)" fill="url(#grad)"/><img src="https://example.com/t.png"/>',
    "<?plantuml-src SECRETSOURCE?>",
    '<meta http-equiv="refresh" content="0;url=https://example.com"/><unknown><text>gone</text></unknown>',
    '<a href="data:image/svg+xml,&lt;svg onload=1&gt;"><text>D</text></a>',
    '<rect style="background:image-set(&quot;https://example.com/i.png&quot; 1x)"/><rect style="background:\\75 rl(https://example.com/e)"/>',
    "</svg>",
  ].join("");
  const out = sanitizeSvg(svg);
  expect(out).not.toMatch(/<script|foreignObject|onload|onclick|javascript:|example\.com|<set|<animate/);
  expect(out).toContain('href="data:image/png;base64,AAAA"');
  expect(out).not.toContain("data:image/svg+xml");
  expect(out).toContain('href="#shape"');
  expect(out).toContain('xlink:href="#other"');
  expect(out).toContain(">A</text>");
  expect(out).toContain('viewBox="0 0 10 10"');
  expect(out).toContain(".keep{fill:red}");
  expect(out).toContain('fill="url(#grad)"');
  expect(sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url('#a')" style='clip-path:url( "#b")'/></svg>`)).toBe(
    `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url('#a')" style="clip-path:url( &quot;#b&quot;)"/></svg>`,
  );
  expect(out).not.toMatch(/@import|SECRETSOURCE|src=|<meta|<unknown|gone/);
});

test("keeps backslashes outside CSS and removes markup that could escape when re-parsed as HTML", () => {
  const out = sanitizeSvg(
    [
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="C:\\temp\\Foo"><title>C:\\temp</title></g>',
      "<title><style><!--</style><img src=x onerror=alert(1)>--></style></title>",
      "<style><![CDATA[</style><img src=x onerror=alert(2)>]]></style>",
      "<!-- </title><img onerror=alert(3)> -->",
      '<rect cursor="\\75 rl(https://example.com/c.png), auto" filter="\\75 rl(https://example.com/f.svg#a)"/></svg>',
    ].join(""),
  );
  expect(out).toContain('id="C:\\temp\\Foo"');
  expect(out).not.toMatch(/onerror|<!--|CDATA|<title><style|example\.com/);
  const host = document.createElement("div");
  host.innerHTML = out;
  expect(host.querySelector("img")).toBeNull();
});

test("elements inside <title> and <desc> cannot become HTML elements when re-parsed", () => {
  const out = sanitizeSvg(
    [
      '<svg xmlns="http://www.w3.org/2000/svg">',
      '<title>A <image srcset="https://evil.test/x.png" href="#a"/>label</title>',
      '<desc><a ping="https://evil.test/p" href="#b">more</a></desc>',
      "</svg>",
    ].join(""),
  );
  expect(out).toContain("<title>A label</title>");
  expect(out).toContain("<desc>more</desc>");
  const host = document.createElement("div");
  host.innerHTML = out;
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("[srcset]")).toBeNull();
  expect(host.querySelector("[ping]")).toBeNull();
});

test("rejects output that is not an SVG or is malformed", () => {
  expect(() => sanitizeSvg("<html></html>")).toThrow("did not return an SVG");
  expect(() => sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><text>a &undefined; b</text></svg>')).toThrow("malformed SVG");
});

const withLinks = (body: string): string =>
  sanitizeDocument(new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`, "image/svg+xml"), { links: true });

test.each(["https://example.com/a?b=1", "HTTP://example.com", "mailto:a@example.com", "docs/a.md", "#part"])("with links on, a link to %s stays", (href) => {
  expect(withLinks(`<a href="${href}"><text>x</text></a>`)).toContain(`href="${href}"`);
});

test.each(["javascript:alert(1)", " JavaScript:alert(1)", "java&#10;script:alert(1)", "&#1;javascript:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "blob:https://example.com/x"])(
  "with links on, a link to %j loses its address",
  (href) => {
    // An XML 1.0 parser refuses control characters such as &#1; outright, which is just as safe.
    let out = "";
    try {
      out = withLinks(`<a href="${href}"><text>x</text></a><a xlink:href="${href}"><text>y</text></a>`);
    } catch (error: unknown) {
      expect(String(error)).toContain("malformed");
    }
    expect(out).not.toContain("href=");
  },
);

test("with links on, only links may point outside: images, uses and scripts still may not", () => {
  const out = withLinks('<image href="https://example.com/i.png"/><use href="https://example.com/s.svg#a"/><script href="https://example.com/x.js"/><a href="https://ok.example" onclick="x()"><text>k</text></a>');
  expect(out).not.toMatch(/example\.com|<script|onclick/);
  expect(out).toContain("https://ok.example");
});

test("an animation stays only when all it moves is a line's dashes", () => {
  const svg = (body: string): string => sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><a><path d="M0 0"/>${body}</a></svg>`);
  expect(svg('<animate attributeName="stroke-dashoffset" from="900" to="0" dur="20" onbegin="x()"/>')).toMatch(/<animate attributeName="stroke-dashoffset" from="900" to="0" dur="20"\/>/);
  expect(svg('<animate attributeName="href" to="javascript:x()"/>')).not.toContain("animate");
  expect(svg('<animate to="javascript:x()"/>')).not.toContain("animate");
  // XML keeps both spellings, but the HTML parser Preview uses would take the first one.
  expect(svg('<animate attributename="href" attributeName="stroke-dashoffset" to="javascript:x()"/>')).not.toContain("animate");
});
