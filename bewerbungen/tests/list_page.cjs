// A page with a list (bewerbungen.html, firmen.html) laid out by a real headless Chrome, for tests that measure it
// (#516, #544): the page with its own styles, fonts and scripts, the app's server replaced by the test's invented
// answers, the page's words put in de, fr or en the way the server does (text nodes through the catalog). Not a test.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { FONTS_IN } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const SET_PREFIX = "texte:";
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide: a narrower page is laid out in a frame of that width.
const MIN_WINDOW_PX = 500;
// Scripts that need the app's server or the sidebar's; the stand-in App below takes app.js's place
const LEFT_OUT = ["app.js", "sidebar.js", "sprachwahl.js", "portal-status.js"];

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");

function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter((name) => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map((name) => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) saetze[key.slice(SET_PREFIX.length)] = entry[language];
    else texte[key] = entry[language];
  }
  return { sprache: language, texte, saetze };
}

// Before the page's scripts: the catalog, `report` for the measured value, and an App that answers from `answers`
// by route, with the answer under "*" for any other route
const standIn = (language, answers, before) => `
window.Uebersetzung = ${language === "de" ? "undefined" : JSON.stringify(catalogFor(language))};
document.documentElement.lang = ${JSON.stringify(language)};
window.report = (value) => {
  const measured = JSON.stringify(value);
  if (parent !== window) return parent.postMessage(measured, "*");
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = measured;
  document.body.append(out);
};
window.App = {
  el(tag, attributes, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) {
      if (value === false || value === null || value === undefined) continue;
      if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value === true ? "" : value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
  },
  holen: async (route) => { const answers = ${JSON.stringify(answers)}; return answers[route.split("?")[0]] || answers["*"] || {}; },
  senden: async () => ({}),
  beobachten() {},
  textsatz: async () => "stelle-sie",
  bestaetigen() {},
  datum: (iso) => (iso ? iso.split("-").reverse().join(".") : ""),
};
${before}`;

// After texte.js: what the server does to a page in fr or en, put each text node and label through the catalog
const TRANSLATE = `
if (window.Uebersetzung) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue.trim();
    if (text) node.nodeValue = node.nodeValue.replace(text, Texte.t(text));
  }
  for (const node of document.querySelectorAll("[aria-label], [placeholder]")) {
    for (const name of ["aria-label", "placeholder"]) if (node.hasAttribute(name)) node.setAttribute(name, Texte.t(node.getAttribute(name)));
  }
}`;

const NARROW_FRAME = (page, width) => `<!doctype html><body style="margin:0">
  <iframe src="${page}" style="border:0;width:${width}px;height:1200px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

// One frame per width, each the page's viewport at that width; the measured values come back as one list in order
const FRAMES = (page, widths) => `<!doctype html><body style="margin:0">
  ${widths.map((width) => `<iframe src="${page}" style="display:block;border:0;width:${width}px;height:1200px"></iframe>`).join("\n")}
  <script>
    const frames = [...document.querySelectorAll("iframe")];
    const measured = frames.map(() => undefined);
    addEventListener("message", (e) => {
      measured[frames.findIndex((frame) => frame.contentWindow === e.source)] = JSON.parse(e.data);
      if (measured.includes(undefined)) return;
      const out = document.createElement("pre"); out.id = "measured"; out.textContent = JSON.stringify(measured);
      document.body.append(out);
    });
  </script></body>`;

/**
 * The page as one file: styles inline with the fonts on disk, its scripts with the stand-in App, `script` last, once
 * every face is in (#591).
 */
function pageHtml(page, language, answers, script, before) {
  const html = read(page);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((found) => read(found[1])).join("\n")
    .replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map((found) => found[1])
    .filter((name) => !LEFT_OUT.includes(name));
  const inline = (code) => `<script>${code.replace(/<\/script/g, "<\\/script")}</script>`;
  const body = [inline(standIn(language, answers, before)),
    ...scripts.flatMap((name) => [inline(read(name)), name === "texte.js" ? inline(TRANSLATE) : ""]), inline(`(async () => {${FONTS_IN}\n${script}\n})();`)].join("\n");
  return html.replace(/<link rel="stylesheet"[^>]*>\s*/g, "").replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>\s*/g, "").replace("</body>", () => `${body}</body>`);
}

/** Runs headless Chrome on `file` in a window `width` px wide and returns what the page wrote into pre#measured. */
function dumped(folder, file, width, suffix = "") {
  const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
    `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
    `--window-size=${Math.max(width, MIN_WINDOW_PX)},1200`, "--virtual-time-budget=10000", "--dump-dom",
    `${pathToFileURL(file).href}${suffix}`], { encoding: "utf8", timeout: 60000 });
  const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
  assert.ok(found, `the page measured nothing: ${run.stderr}`);
  return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
}

/** `page` with the stand-in server and `script` in a fresh folder, handed to `run(folder)`; the folder goes after. */
function inFolder({ page, language, answers, script, before = "" }, run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "list-page-"));
  try {
    fs.writeFileSync(path.join(folder, page), pageHtml(page, language, answers, script, before));
    return run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * What `script` hands to `report` for `page` with `hash` (like "#alle") in `language`, laid out `width` CSS px wide;
 * `before` runs ahead of the page's scripts.
 */
function measure(setup) {
  const { page, hash = "", width } = setup;
  return inFolder(setup, (folder) => {
    if (width >= MIN_WINDOW_PX) return dumped(folder, path.join(folder, page), width, hash);
    const file = path.join(folder, "frame.html");
    fs.writeFileSync(file, NARROW_FRAME(page + hash, width));
    return dumped(folder, file, width);
  });
}

/**
 * The same for each of `widths` in one browser, each width a frame of the page as for a narrow one, so a test of
 * several widths starts Chrome once (#544). The values come in the order of `widths`.
 */
function measureWidths(setup) {
  const { page, hash = "", widths } = setup;
  return inFolder(setup, (folder) => {
    const file = path.join(folder, "frames.html");
    fs.writeFileSync(file, FRAMES(page + hash, widths));
    return dumped(folder, file, Math.max(...widths));
  });
}

module.exports = { SKIP, measure, measureWidths };
