// «Job-Room» never breaks at its hyphen (#509, UI/UX 5.12.2026): wherever the app renders the name, it stands in a
// span.nobr with white-space: nowrap, built at render time by nobr.js from text nodes, never from HTML. The catalog
// keeps its strings, and no U+2011 stands in for the hyphen. The browser part renders each place as its page does,
// in French at a narrow width, and checks the name stays on one line.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const NAME = "Job-Room";
const NON_BREAKING_HYPHEN = String.fromCharCode(0x2011);
// Meine Angaben is built from onboarding/src and shows no Job-Room.
const GENERATED = ["angaben.html"];
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find(candidate => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide, so the narrow page sits in a frame of its width.
const MIN_WINDOW_PX = 500;
const NARROW_PX = 380;
const SET_PREFIX = "texte:";

const read = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const pages = () => fs.readdirSync(SEITEN).filter(name => name.endsWith(".html") && !GENERATED.includes(name));

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

test("every page of the app loads nobr.js after dot-line.js and before app.js", () => {
  for (const name of pages()) {
    const html = read(name);
    const helper = html.indexOf('<script src="/nobr.js"></script>');
    assert.ok(helper > html.indexOf('<script src="/dot-line.js"></script>'), `${name} loads nobr.js after dot-line.js`);
    assert.ok(helper < html.indexOf('<script src="/app.js"></script>'), `${name} loads nobr.js before app.js`);
    assert.equal(html.split('<script src="/nobr.js"></script>').length, 2, `${name} loads nobr.js once`);
  }
});

test("the name keeps its plain hyphen everywhere, and .nobr does not wrap", () => {
  const sources = [...fs.readdirSync(SEITEN).map(name => path.join(SEITEN, name)),
    ...fs.readdirSync(SPRACHEN).map(name => path.join(SPRACHEN, name))].filter(file => /\.(js|html|css|json)$/.test(file));
  for (const file of sources) assert.ok(!fs.readFileSync(file, "utf8").includes(NON_BREAKING_HYPHEN), `${file} has no U+2011`);
  assert.match(read("stil.css"), /\.nobr \{ white-space: nowrap; \}/);
});

test("nobr.js builds the span from text nodes, never from HTML", () => {
  const source = read("nobr.js");
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.match(source, /createTextNode/);
});

// Runs in the page after its words are set: fills each place as the page script does, then measures every place.
const FILL = {
  uebersicht: `
    const t = (key, values) => Texte.text(key, "stelle-sie", values);
    const titel = (art, anzahl = 1) => UebersichtLogik.schrittText({ art }, anzahl, t).titel;
    put("rav-hinweis-text", HeuteLogic.ravText({ anzahl: 2, monat_iso: "2026-11", monat: "November", frist: "10.12." }, "stelle-sie"));
    put("karte-titel", titel("rav"));
    const row = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = titel("rav", 2);
    row.append(strong);
    document.getElementById("auch-liste").replaceChildren(row);
    show(strong);
    put("antwort-status", Texte.t("Der Job-Room wird geöffnet …"));
    return ["rav-hinweis-text", "rav-hinweis-knopf", "karte-titel", strong, "antwort-status"];`,
  bewerbung: `
    const t = (key, values) => Texte.text(key, "stelle-sie", values);
    const [titel, text] = BewerbungTexte.card("jobroom", { t, firma: "Muster AG" });
    put("naechster-titel", titel);
    put("naechster-text", text);
    const knopf = document.createElement("button");
    knopf.className = "btn btn--primary";
    knopf.textContent = Texte.t("Job-Room öffnen");
    document.getElementById("naechster-knoepfe").replaceChildren(knopf);
    show(knopf);
    put("rav-stand", Texte.t("Noch nicht im Job-Room eingetragen."));
    const heading = document.querySelector("#jobroom-teil h3");
    show(heading);
    return ["naechster-titel", "naechster-text", knopf, "rav-stand", "jobroom-oeffnen", heading];`,
};

const MEASURE = fill => `
(async () => {
  const show = node => { for (let n = node; n && n !== document.body; n = n.parentElement) { n.hidden = false;
    if (n.tagName === "DETAILS") n.open = true; } };
  const put = (id, text) => { const node = document.getElementById(id); node.textContent = text; show(node); };
  // The room on screen between the name and the visible character before and after it, on the same line, with the
  // number of spaces the text has there: one space must look like one space (UI/UX on #509).
  const gapsAround = node => {
    const chars = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) for (let at = 0; at < walker.currentNode.data.length; at += 1) chars.push([walker.currentNode, at]);
    const text = chars.map(([textNode, at]) => textNode.data[at]).join("");
    const box = index => { const range = document.createRange(); range.setStart(...chars[index]);
      range.setEnd(chars[index][0], chars[index][1] + 1); return range.getBoundingClientRect(); };
    const gap = (left, right) => { const [a, b] = [box(left), box(right)];
      return Math.abs(a.top - b.top) < 2 ? [{ spaces: right - left - 1, gap: b.left - a.right }] : []; };
    const found = [];
    for (let start = text.indexOf("${NAME}"); start >= 0; start = text.indexOf("${NAME}", start + 1)) {
      const end = start + "${NAME}".length - 1;
      let before = start - 1;
      while (before >= 0 && text[before] === " ") before -= 1;
      let after = end + 1;
      while (after < text.length && text[after] === " ") after += 1;
      if (before >= 0) found.push(...gap(before, start));
      if (after < text.length) found.push(...gap(end, after));
    }
    return found;
  };
  const spaceWidth = node => { const style = getComputedStyle(node); const context = document.createElement("canvas").getContext("2d");
    context.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily; return context.measureText(" ").width; };
  const places = (() => { ${fill} })().map(place => (typeof place === "string" ? document.getElementById(place) : place));
  await new Promise(resolve => setTimeout(resolve, 50));
  await document.fonts.ready;
  const measured = JSON.stringify(places.map(node => ({
    place: node.id || node.tagName, text: node.textContent,
    names: [...node.querySelectorAll(".nobr")].map(span => ({ text: span.textContent,
      whiteSpace: getComputedStyle(span).whiteSpace, lines: span.getClientRects().length })),
    gaps: gapsAround(node), space: spaceWidth(node),
  })));
  if (parent !== window) return parent.postMessage(measured, "*");
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = measured;
  document.body.append(out);
})();`;

const FRAME = width => `<!doctype html><body style="margin:0">
  <iframe src="page.html" style="border:0;width:${width}px;height:1400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

/** A page as one file: its styles inline with the fonts on disk, its words in `language`, the scripts named, then the filling. */
function pageHtml(page, styles, scripts, language) {
  const css = styles.map(read).join("\n").replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  const words = language === "de" ? "" : `Texte.setzeSprache(${JSON.stringify(language)}, ${JSON.stringify(catalogFor(language))});`;
  const code = ["texte.js", "nobr.js"].map(read).join("\n;\n") + `\n;${words}\n` + scripts.map(read).join("\n;\n");
  return read(`${page}.html`)
    .replace(/<link rel="stylesheet"[^>]*>\s*/g, "")
    .replace("</head>", () => `<style>${css}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</body>", () => `<script>${code}\n${MEASURE(FILL[page])}</script></body>`);
}

function measure(page, styles, scripts, language = "fr", width = NARROW_PX) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "jobroom-nobr-"));
  try {
    fs.writeFileSync(path.join(folder, "page.html"), pageHtml(page, styles, scripts, language));
    fs.writeFileSync(path.join(folder, "frame.html"), FRAME(width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},1400`, "--virtual-time-budget=5000", "--dump-dom",
      pathToFileURL(path.join(folder, "frame.html")).href], { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function assertWrapped(places) {
  for (const { place, text, names } of places) {
    const count = text.split(NAME).length - 1;
    assert.ok(count > 0, `${place} shows ${NAME}: «${text}»`);
    assert.equal(names.length, count, `${place}: each ${NAME} stands in a span.nobr («${text}»)`);
    for (const name of names) {
      assert.deepEqual(name, { text: NAME, whiteSpace: "nowrap", lines: 1 }, `${place}: ${NAME} on one line`);
    }
  }
  places.forEach(assertSpacing);
}

// UI/UX on #509: «Ouvrir  Job-Room» showed two spaces, as a flex button set a gap between the text and the span.
const SPACE_TOLERANCE_PX = 1.5;

function assertSpacing({ place, text, gaps, space }) {
  for (const { spaces, gap } of gaps) {
    assert.ok(Math.abs(gap - spaces * space) <= SPACE_TOLERANCE_PX,
      `${place}: ${spaces} space(s) next to ${NAME} look like ${spaces}, not ${(gap / space).toFixed(1)} («${text}»)`);
  }
}

const BUTTON_TEXTS = { de: "Job-Room öffnen", fr: "Ouvrir Job-Room", en: "Open Job-Room" };

test(`Heute wraps ${NAME} in its RAV box, its card, a Danach row and its status line, in French at ${NARROW_PX} px`,
  { skip: SKIP }, () => {
    const places = measure("uebersicht", ["stil.css", "heute.css"], ["dot-line.js", "uebersicht-logik.js", "heute-logic.js"]);
    assert.equal(places.length, 5);
    assertWrapped(places);
  });

test(`the application page wraps ${NAME} in its card, its button and the Job-Room panel, in French at ${NARROW_PX} px`,
  { skip: SKIP }, () => {
    const places = measure("bewerbung", ["stil.css", "unterlagen.css"], ["dot-line.js", "bewerbung-texte.js"]);
    assert.equal(places.length, 6);
    assertWrapped(places);
    assert.equal(places.find(found => found.place === "BUTTON").text, BUTTON_TEXTS.fr);
  });

for (const language of ["de", "en"]) {
  test(`in ${language}, the Job-Room button reads its catalog text with one space, and the panel too`, { skip: SKIP }, () => {
    const places = measure("bewerbung", ["stil.css", "unterlagen.css"], ["dot-line.js", "bewerbung-texte.js"], language);
    assertWrapped(places);
    assert.equal(places.find(found => found.place === "BUTTON").text, BUTTON_TEXTS[language]);
  });
}

test(`in German too, the RAV box on Heute keeps ${NAME} whole`, { skip: SKIP }, () => {
  const places = measure("uebersicht", ["stil.css", "heute.css"], ["dot-line.js", "uebersicht-logik.js", "heute-logic.js"], "de");
  assertWrapped(places);
});
