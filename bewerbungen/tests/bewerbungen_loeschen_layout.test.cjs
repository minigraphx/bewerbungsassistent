// The «×» column and the question of #516 laid out by a real browser (UI/UX ruling 6.12.2026, M1 and M4):
// bewerbungen.html with its own styles and fonts and its own scripts, the app's server replaced by invented rows,
// the page's words put in de, fr or en the way the server does (text nodes through the catalog).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const SET_PREFIX = "texte:";
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
const WIDE = 1280;
const NARROW = 560;  // below the 760 px container of the table, where each row is a card
const SUB_PIXEL = 0.5;
// Scripts that need the app's server or the sidebar's; the stand-in App below takes app.js's place
const LEFT_OUT = ["app.js", "sidebar.js", "sprachwahl.js", "portal-status.js"];

// Invented rows as in the screenshots of #516: a sent one, its unsent duplicate, a saved one, a rejected one
const REGISTER = [
  { id: "energie", firma: "Beispiel Energie AG", stelle: "Netzplaner:in", ort: "Bern", status: "Beworben", passung: 4.5,
    beworben_am: "2026-11-28", eingetragen_am: "2026-11-27", frist: "2026-12-05" },
  { id: "energie-2", firma: "Beispiel Energie AG", stelle: "Netzplaner:in", ort: "Bern", status: "Bewerben", passung: 4.5,
    eingetragen_am: "2026-12-06" },
  { id: "versicherung", firma: "Fiktiv Versicherung AG", stelle: "Data Analyst", ort: "Zürich", status: "Gemerkt", passung: 4,
    eingetragen_am: "2026-12-01" },
  { id: "bank", firma: "Muster Bank AG", stelle: "Business Analyst", ort: "Bern", status: "Absage", passung: 5,
    beworben_am: "2026-11-16", absage_am: "2026-11-22", eingetragen_am: "2026-11-11", rav_eingetragen_am: "2026-11-17" },
];
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];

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

// Before the page's scripts: the catalog, and an App that answers from REGISTER instead of the server
const standIn = (language) => `
window.Uebersetzung = ${language === "de" ? "undefined" : JSON.stringify(catalogFor(language))};
document.documentElement.lang = ${JSON.stringify(language)};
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
  holen: async (route) => route === "/api/bewerbungen" ? { bewerbungen: ${JSON.stringify(REGISTER)}, status: ${JSON.stringify(STAGES)} }
    : route === "/api/rav/auswahl" ? { sichtbar: false, bewerbungen: [] } : { bewerbungen: [] },
  senden: async () => ({}),
  beobachten() {},
  textsatz: async () => "stelle-sie",
  bestaetigen() {},
  datum: (iso) => (iso ? iso.split("-").reverse().join(".") : ""),
};`;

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

// Runs last: the list at rest, then with the question in the duplicate's row, measured against the table's frame
const MEASURE = `
(async () => {
  const until = async (check) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); };
  await until(() => document.querySelector('[data-loeschen="energie-2"]'));
  await document.fonts.ready;
  const box = (node) => node.getBoundingClientRect();
  const frame = box(document.getElementById("tabelle"));
  const inside = (node) => ({ text: node.textContent || node.getAttribute("aria-label"), left: box(node).left, right: box(node).right });
  const rest = { crosses: [...document.querySelectorAll(".row-delete")].map(inside), table: box(document.querySelector("#tabelle table")).right };
  document.querySelector('[data-loeschen="energie-2"]').click();
  await until(() => document.querySelector(".row-ask__group"));
  const row = document.querySelector(".row-ask").closest("tr");
  const asking = { crosses: [...document.querySelectorAll(".row-delete")].map(inside),
    buttons: [...row.querySelectorAll(".row-ask__buttons button")].map(inside), table: box(document.querySelector("#tabelle table")).right,
    rowBackground: getComputedStyle(row).backgroundColor,
    cellBackgrounds: [...row.children].map((cell) => getComputedStyle(cell).backgroundColor) };
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = JSON.stringify({ frameLeft: frame.left, frameRight: frame.right, pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"), rest, asking });
  document.body.append(out);
})();`;

/** bewerbungen.html as one file: styles inline with the fonts on disk, its scripts with the stand-in App. */
function pageHtml(language) {
  const html = read("bewerbungen.html");
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((found) => read(found[1])).join("\n")
    .replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map((found) => found[1])
    .filter((name) => !LEFT_OUT.includes(name));
  const inline = (code) => `<script>${code.replace(/<\/script/g, "<\\/script")}</script>`;
  const body = [inline(standIn(language)), ...scripts.flatMap((name) => [inline(read(name)), name === "texte.js" ? inline(TRANSLATE) : ""]),
    inline(MEASURE)].join("\n");
  return html.replace(/<link rel="stylesheet"[^>]*>\s*/g, "").replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>\s*/g, "").replace("</body>", () => `${body}</body>`);
}

function measure(language, width) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bewerbungen-loeschen-layout-"));
  try {
    const file = path.join(folder, "bewerbungen.html");
    fs.writeFileSync(file, pageHtml(language));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files", `--window-size=${width},1200`,
      "--virtual-time-budget=10000", "--dump-dom", `${pathToFileURL(file).href}#alle`], { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function assertInside(measured, items, what) {
  for (const item of items) {
    assert.ok(item.right <= measured.frameRight + SUB_PIXEL && item.left >= measured.frameLeft - SUB_PIXEL,
      `${what} «${item.text}» lies inside the table's frame (${item.left}–${item.right}, frame ${measured.frameLeft}–${measured.frameRight})`);
  }
}

for (const language of ["de", "fr", "en"]) {
  test(`${language} at ${WIDE} px: the table, every «×» and both buttons of the question fit the frame (M1)`, { skip: SKIP }, () => {
    const measured = measure(language, WIDE);
    assert.ok(measured.fonts, "DM Sans is loaded, as in the app");
    assert.ok(measured.pageWidth <= WIDE, `no horizontal scroll of the page (${measured.pageWidth} px)`);
    assert.equal(measured.rest.crosses.length, 2, "a «×» in each of the two unsent rows");
    assert.ok(measured.rest.table <= measured.frameRight + SUB_PIXEL, `the table fits its frame (${measured.rest.table} > ${measured.frameRight})`);
    assertInside(measured, measured.rest.crosses, "the «×»");
    assert.equal(measured.asking.buttons.length, 2, "«Löschen» and «Behalten» in the question");
    assert.ok(measured.asking.table <= measured.frameRight + SUB_PIXEL, "the table still fits while the row asks");
    assertInside(measured, measured.asking.buttons, "the button");
    assertInside(measured, measured.asking.crosses, "the «×»");
  });
}

test(`at ${NARROW} px the card that asks is tinted as one area, on the row and not per cell (M4)`, { skip: SKIP }, () => {
  const { asking } = measure("de", NARROW);
  const clear = (color) => color === "rgba(0, 0, 0, 0)" || color === "transparent";
  assert.ok(!clear(asking.rowBackground), `the row carries the danger tint (${asking.rowBackground})`);
  assert.ok(asking.cellBackgrounds.every(clear), `no cell paints its own tint (${asking.cellBackgrounds.join(", ")})`);
});
