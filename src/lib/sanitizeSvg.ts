// Only drawing elements stay, plus the one animation isDashAnimation allows. Anything else (script, foreignObject,
// set/animate that rewrite an href, or HTML names such as meta that the HTML parser would lift out of the <svg> when
// Preview inserts it) is removed with its content.
const ALLOWED_ELEMENTS = new Set([
  "svg", "g", "defs", "title", "desc", "a", "rect", "line", "path", "polygon", "polyline", "ellipse", "circle", "text",
  "tspan", "image", "use", "symbol", "marker", "clipPath", "mask", "pattern", "style", "linearGradient", "radialGradient",
  "stop", "filter", "feGaussianBlur", "feOffset", "feBlend", "feColorMatrix", "feFlood", "feComposite", "feMerge",
  "feMergeNode", "feDropShadow",
]);

const CSS_ATTRIBUTES = new Set(["style", "fill", "stroke", "filter", "mask", "clip-path", "cursor", "marker-start", "marker-mid", "marker-end"]);

// A url() that does not point inside the document (url(#id) is a gradient or marker reference).
const EXTERNAL_URL = /url\((?!\s*['"]?\s*#)/i;
// CSS that can load something: an external url(), @import, image-set() (which takes bare strings), and any escape,
// which could spell those out. Checked on <style> and on attributes the browser parses as CSS; other attributes only
// need EXTERNAL_URL, so a backslash in an id or tooltip (a Windows path in a label) stays.
const EXTERNAL_CSS = new RegExp(`${EXTERNAL_URL.source}|@import|image-set\\s*\\(|\\\\`, "i");

/** Only in-document references (#id) and an <image>'s inline data may stay; anything else could load or navigate. */
function isSafeReference(el: Element, value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith("#") || (el.localName === "image" && /^data:image\//i.test(trimmed));
}

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** A link the reader has to click, to a web page, a mail address or a relative path. URL reads the value as a browser does. */
function isSafeLink(el: Element, value: string): boolean {
  return el.localName === "a" && URL.canParse(value, "https://relative.invalid") && LINK_PROTOCOLS.has(new URL(value, "https://relative.invalid").protocol);
}

/**
 * Mermaid's moving edges animate stroke-dashoffset. Every spelling of attributeName counts: XML tells them apart, while
 * the HTML parser that Preview uses would keep the first one.
 */
function isDashAnimation(el: Element): boolean {
  const targets = [...el.attributes].filter((attr) => attr.localName.toLowerCase() === "attributename");
  return el.localName === "animate" && targets.length > 0 && targets.every((attr) => attr.value === "stroke-dashoffset");
}

/**
 * Strips scripts, event handlers and links or images that point outside the SVG from renderer output, so showing or
 * exporting it never runs code or makes a network request. `links` keeps the links an author may write in the diagram
 * (Mermaid's `click … href`). The parsed document is changed in place; the result is its markup.
 */
export function sanitizeSvg(doc: Document, { links = false }: { links?: boolean } = {}): string {
  const root = doc.documentElement;
  // The parser does not throw: it reports the error in a parsererror element (inside the partial document in Chrome).
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("The renderer returned malformed SVG");
  if (root.nodeName !== "svg") throw new Error("The renderer did not return an SVG");
  for (const el of root.querySelectorAll("*")) if (!ALLOWED_ELEMENTS.has(el.localName) && !isDashAnimation(el)) el.remove();
  // <title> and <desc> are HTML integration points: when Preview re-parses the markup as HTML, elements inside them
  // become HTML elements (<image srcset=…> turns into <img srcset=…>) whose attributes the checks below do not cover.
  // They only hold text, so their element children go.
  for (const el of root.querySelectorAll("title, desc")) if (el.childElementCount > 0) el.replaceChildren(el.textContent ?? "");
  // A <style> belongs to the svg or its defs; one inside <title> or <text> could, once Preview re-parses the markup as
  // HTML, end early and turn the rest into live elements.
  for (const el of root.querySelectorAll("style")) {
    if (EXTERNAL_CSS.test(el.textContent ?? "") || !["svg", "defs"].includes(el.parentElement?.localName ?? "")) el.remove();
  }
  // Comments and CDATA are serialized raw, so they could hide markup that the HTML parser reads differently. PlantUML
  // also embeds the source it was given (with the injected theme style) as <?plantuml-src …?>; exports keep only the
  // drawing.
  const raw = doc.createNodeIterator(root, NodeFilter.SHOW_PROCESSING_INSTRUCTION | NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_CDATA_SECTION);
  const remove: Node[] = [];
  for (let node = raw.nextNode(); node; node = raw.nextNode()) remove.push(node);
  for (const node of remove) node.parentNode?.removeChild(node);
  for (const el of [root, ...root.querySelectorAll("*")]) {
    for (const attr of [...el.attributes]) {
      // localName, so a link under any namespace prefix (xlink:href, x:href) is checked.
      const name = attr.localName.toLowerCase();
      const external = (name === "href" || name === "src") && !isSafeReference(el, attr.value) && !(links && isSafeLink(el, attr.value));
      if (name.startsWith("on") || external || (CSS_ATTRIBUTES.has(name) ? EXTERNAL_CSS : EXTERNAL_URL).test(attr.value)) {
        el.removeAttributeNode(attr);
      }
    }
  }
  return new XMLSerializer().serializeToString(root);
}

/** Removes the images that are not inline data from `doc` and returns their addresses, so the caller can say what is missing. */
export function removeExternalImages(doc: Document): string[] {
  const removed: string[] = [];
  for (const image of doc.querySelectorAll("image")) {
    const external = [...image.attributes].find((attr) => attr.localName === "href" && !isSafeReference(image, attr.value));
    if (!external) continue;
    removed.push(external.value);
    image.remove();
  }
  return removed;
}
