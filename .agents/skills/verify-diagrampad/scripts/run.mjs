#!/usr/bin/env node
// Drives the editor started by launch.sh through one or more journey modules in real Chromium.
// Usage: node run.mjs EVIDENCE_DIR JOURNEY.mjs [JOURNEY.mjs ...]
//
// A journey module exports `default async function (ctx)`; see SKILL.md "Drive" for the ctx API.
// Every journey gets a fresh page. Any request outside 127.0.0.1/localhost or any uncaught page error fails it.
// Evidence per journey: <EVIDENCE_DIR>/<journey name>/{steps.json, console.txt, *.png, *.aria.yml, failure.png}.
import { chromium, expect } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [evidenceArg, ...journeys] = process.argv.slice(2);
if (!evidenceArg || journeys.length === 0) {
  console.error("usage: node run.mjs EVIDENCE_DIR JOURNEY.mjs [JOURNEY.mjs ...]");
  process.exit(2);
}
const evidence = resolve(evidenceArg);
const env = Object.fromEntries(
  readFileSync(join(evidence, "run.env"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(/=(.*)/s).slice(0, 2)),
);
const base = env.BASE_URL;

/** The dev host's recorded saves, with binary data reduced to its size and first bytes. */
const savedOf = (page) =>
  page.evaluate(() =>
    (window.__diagramPadDev?.saved ?? []).map(({ suggestedName, mimeType, data }) =>
      typeof data === "string"
        ? { suggestedName, mimeType, size: data.length, head: data.slice(0, 5) }
        : { suggestedName, mimeType, size: data.byteLength, head: String.fromCharCode(...new Uint8Array(data).slice(0, 8)) },
    ),
  );

const browser = await chromium.launch();
let failed = 0;
for (const journey of journeys) {
  const name = basename(journey).replace(/\.m?js$/, "");
  const dir = join(evidence, name);
  mkdirSync(dir, { recursive: true });
  const steps = [];
  const consoleLines = [];
  const external = [];
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") external.push(request.url());
  });
  page.on("console", (message) => consoleLines.push(`[${message.type()}] ${message.text()}`));
  page.on("pageerror", (error) => pageErrors.push(String(error)));

  const ctx = {
    page,
    expect,
    base,
    dir,
    /** Opens /<kind>.html with optional initial file text, read-only flag and settings, as the e2e helpers do. */
    async open(kind, options = {}) {
      await page.addInitScript((opts) => {
        if (opts.text !== undefined) window.__diagramPadDevInitial = opts.text;
        if (opts.readOnly) window.__diagramPadDevReadOnly = true;
        if (opts.settings) window.__diagramPadDevSettings = opts.settings;
      }, options);
      await page.goto(`${base}/${kind}.html`);
    },
    /** An outside write to the file (agent, git): Orca's onReplace path. */
    replaceFromOutside: (text) =>
      page.evaluate((next) => {
        if (!window.__diagramPadDev) throw new Error("dev host missing");
        window.__diagramPadDev.replaceFromOutside(next);
      }, text),
    /** The file text as the host holds it (written after the 200 ms debounce). */
    fileText: () => page.evaluate(() => window.__diagramPadDev?.getFileText() ?? ""),
    saved: () => savedOf(page),
    async shot(label) {
      const path = join(dir, `${label}.png`);
      await page.screenshot({ path });
      return path;
    },
    async aria(label, locator = page.locator("body")) {
      const path = join(dir, `${label}.aria.yml`);
      writeFileSync(path, await locator.ariaSnapshot());
      return path;
    },
    /** Records one user action and its observed result in steps.json. */
    async step(label, fn) {
      const started = Date.now();
      const result = await fn();
      steps.push({ label, ms: Date.now() - started, result: result ?? null });
      return result;
    },
  };

  let error = null;
  try {
    const mod = await import(pathToFileURL(resolve(journey)).href);
    await mod.default(ctx);
    if (pageErrors.length) throw new Error(`uncaught page errors: ${pageErrors.join(" | ")}`);
    if (external.length) throw new Error(`requests outside localhost: ${external.join(", ")}`);
  } catch (caught) {
    error = caught;
    await page.screenshot({ path: join(dir, "failure.png") }).catch(() => {});
  }
  writeFileSync(join(dir, "steps.json"), JSON.stringify({ journey: resolve(journey), base, ok: !error, error: error ? String(error.stack ?? error) : null, external, steps }, null, 2));
  writeFileSync(join(dir, "console.txt"), consoleLines.join("\n"));
  await context.close();
  console.log(`${error ? "FAIL" : "ok  "} ${name}${error ? `: ${String(error.message ?? error).split("\n")[0]}` : ""} -> ${dir}`);
  if (error) failed++;
}
await browser.close();
process.exit(failed ? 1 : 0);
