// A page of the app laid out by a real headless Chrome, for tests that measure what the styles do (#522): the page's own
// HTML and styles without its scripts, the fonts from disk, then a script of the test that builds what it needs and
// reports a JSON value. Not a test file itself.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide: a narrower page is laid out in a frame of that width.
const MIN_WINDOW_PX = 500;
// Tall enough that a page is measured whole; a test of what fits on screen passes its own height
const WINDOW_HEIGHT_PX = 2400;
const VIRTUAL_TIME_MS = 5000;
// The dumped page holds the test's inline script; a page with all its scripts and a catalog runs past the default 1 MB
const DUMP_BUFFER_BYTES = 64 * 1024 * 1024;
// A class that stands in for :hover, which a page without a pointer never gets
const HOVER_CLASS = "hover-probe";

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");

// Runs in the page before the test's script: `el` builds an element, `report` hands the measured value out.
const HELPERS = `
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
  const report = (value) => {
    const measured = JSON.stringify(value);
    if (parent !== window) return parent.postMessage(measured, "*");
    const out = document.createElement("pre");
    out.id = "measured";
    out.textContent = measured;
    document.body.append(out);
  };`;

// #591: the fonts load from disk in real time while the virtual clock runs ahead, so a face that swapped in after a
// test scrolled moved the page by scroll anchoring (#587). Every face of the styles is in before the test's script,
// including weights the page does not use yet but the test's own elements may; a person never acts before that.
const FONTS_IN = `
  await Promise.all([...document.fonts].map((face) => face.load().catch(() => face)));
  await document.fonts.ready;`;

const NARROW_FRAME = (page, width) => `<!doctype html><body style="margin:0">
  <iframe src="${page}" style="border:0;width:${width}px;height:2400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

/**
 * The page as one file: its own styles inline with the fonts on disk, no page scripts, the test's script last.
 * Every :hover rule also applies to elements with the class hover-probe, so a test can read hovered styles.
 */
function pageHtml(page, script) {
  const html = read(page);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)">/g)].map((found) => read(found[1]))
    .join("\n").replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  const hovered = styles.replace(/:hover\b/g, `.${HOVER_CLASS}`);
  return html
    .replace(/<link rel="stylesheet"[^>]*>\s*/g, "")
    .replace("</head>", () => `<style>${styles}\n${hovered}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</body>", () => `<script>(async () => {${HELPERS}\n${FONTS_IN}\n${script}\n})();</script></body>`);
}

/**
 * What the test's script reports for `page` laid out `width` px wide, in a window `height` px tall, within `budget` ms of
 * virtual time (timers run at once, so a test can let a long timeout pass).
 */
function measure(page, width, script, { height = WINDOW_HEIGHT_PX, budget = VIRTUAL_TIME_MS } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "page-layout-"));
  try {
    fs.writeFileSync(path.join(folder, page), pageHtml(page, script));
    const narrow = width < MIN_WINDOW_PX;
    const file = path.join(folder, narrow ? "frame.html" : page);
    if (narrow) fs.writeFileSync(file, NARROW_FRAME(page, width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},${height}`, `--virtual-time-budget=${budget}`, "--dump-dom", pathToFileURL(file).href],
    { encoding: "utf8", timeout: 60000, maxBuffer: DUMP_BUFFER_BYTES });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `${page} measured nothing: ${run.stderr}`);
    // A page script that keeps running (nobr.js) may wrap words of the report in spans; its own «<» comes as &lt;
    return JSON.parse(found[1].replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

module.exports = { SKIP, HOVER_CLASS, FONTS_IN, measure };
