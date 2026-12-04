// The Store package (#410, G133), steps 3 and 12 of «Sichtbare Schritte» in docs/design/erweiterung-lokal.md:
// no folder to load by hand, the app opened in the browser that has the extension, and Claude Desktop only once set up.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const einrichtung = require("../seiten/einrichtung-logik.js");
const einstellungen = require("../seiten/einstellungen-logik.js");
const Texte = require("../seiten/texte.js");

const PAGES = path.join(__dirname, "..", "seiten");
const read = name => fs.readFileSync(path.join(PAGES, name), "utf8");
const catalog = name => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "sprachen", name), "utf8"));
const NBSP = String.fromCharCode(0xa0);
const FOUND = [{ wert: "chrome", gefunden: true }, { wert: "edge", gefunden: false }, { wert: "firefox", gefunden: true }];

const BOTH = [{ wert: "edge", gefunden: true }, { wert: "chrome", gefunden: true }];

test("in the package «Klappt es nicht?» offers the installed Chrome and Edge instead of the folder", () => {
  assert.deepEqual(einrichtung.handWeg({ paket: true }, FOUND, "andere"), { paket: true, browser: ["chrome"] });
  assert.deepEqual(einrichtung.handWeg({ paket: true }, BOTH, "andere"), { paket: true, browser: ["chrome", "edge"] },
    "Chrome first, as the ruling names them");
  assert.deepEqual(einrichtung.handWeg({ paket: true }, null, "andere"), { paket: true, browser: [] }, "no list, no button");
});

test("the browser this page is open in gets no button of its own", () => {
  assert.deepEqual(einrichtung.handWeg({ paket: true }, BOTH, "chrome"), { paket: true, browser: ["edge"] });
  assert.deepEqual(einrichtung.handWeg({ paket: true }, BOTH, "edge"), { paket: true, browser: ["chrome"] });
});

test("in Edge without Chrome no button is left", () => {
  assert.deepEqual(einrichtung.handWeg({ paket: true }, [{ wert: "edge", gefunden: true }], "edge"), { paket: true, browser: [] });
});

test("an unknown browser of the page shows both installed browsers", () => {
  assert.deepEqual(einrichtung.handWeg({ paket: true }, BOTH, "andere"), { paket: true, browser: ["chrome", "edge"] });
  assert.deepEqual(einrichtung.handWeg({ paket: true }, BOTH), { paket: true, browser: ["chrome", "edge"] });
});

test("outside the package the steps with the folder stay", () => {
  assert.deepEqual(einrichtung.handWeg({ ordner: "/erfunden/erweiterung", version: "0.4.0" }, FOUND, "chrome"), { paket: false, browser: [] });
  assert.deepEqual(einrichtung.handWeg(null, FOUND, "chrome"), { paket: false, browser: [] });
});

const brands = (...names) => names.map(brand => ({ brand, version: "158" }));
const UA_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0";
const UA_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const UA_FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";

test("the page's browser comes from the brands, or from «Edg/» in the user agent", () => {
  assert.equal(einrichtung.seitenBrowser(brands("Chromium", "Google Chrome", "Not.A/Brand"), UA_CHROME), "chrome");
  assert.equal(einrichtung.seitenBrowser(brands("Chromium", "Microsoft Edge", "Not.A/Brand"), UA_EDGE), "edge");
  assert.equal(einrichtung.seitenBrowser(undefined, UA_EDGE), "edge");
});

test("Firefox, Safari and other Chromium browsers count as unknown", () => {
  assert.equal(einrichtung.seitenBrowser(undefined, UA_FIREFOX), "andere");
  assert.equal(einrichtung.seitenBrowser(brands("Chromium", "Opera", "Not.A/Brand"), `${UA_CHROME} OPR/120.0.0.0`), "andere");
  assert.equal(einrichtung.seitenBrowser(undefined, UA_CHROME), "andere", "without brands a Chrome user agent proves nothing");
});

test("the setup page has a place for step 3 inside «Klappt es nicht?», hidden until the package asks for it", () => {
  const html = read("einrichtung.html");
  const hand = html.slice(html.indexOf('id="erweiterung-hand"'), html.indexOf("</details>", html.indexOf('id="erweiterung-hand"')));
  assert.match(hand, /<div id="erweiterung-paket" class="setup__paket" hidden>/);
  assert.match(hand, /<p id="erweiterung-paket-text"><\/p>/, "body size and the normal colour, no grey hint");
  assert.match(hand, /id="erweiterung-paket-browser"/);
  assert.match(hand, /id="erweiterung-hand-hinweis"/, "the hint about loading by hand can be hidden");
  const js = read("einrichtung.js");
  assert.match(js, /handWeg\(/);
  assert.match(js, /seitenBrowser\(navigator\.userAgentData\?\.brands, navigator\.userAgent\)/);
  assert.match(js, /"erweiterung\.paket-anderer-browser"/);
  assert.match(js, /\/api\/app\/browser\/oeffnen/);
});

test("the button row of step 3 keeps the same gap above as below, to «Oder mit einem Code verbinden:»", () => {
  const css = read("stil.css");
  assert.match(css, /\.connect-code-or \{ margin: var\(--space-3\) 0 var\(--space-2\); \}/);
  assert.match(css, /\.setup__paket > \.btn-row \{ margin-top: var\(--space-3\); \}/);
  assert.match(css, /\.setup__paket > p \{ margin: 0; color: var\(--text\); \}/);
});

test("step 3 speaks with Sie and with du", () => {
  assert.equal(Texte.text("erweiterung.paket-anderer-browser", "stelle-sie"),
    "Die Erweiterung gibt es für Chrome und Edge. Haben Sie sie in einem anderen Browser hinzugefügt als diese Seite, öffnen Sie die App dort:");
  assert.equal(Texte.text("erweiterung.paket-anderer-browser", "stelle-du"),
    "Die Erweiterung gibt es für Chrome und Edge. Hast du sie in einem anderen Browser hinzugefügt als diese Seite, öffne die App dort:");
});

test("step 3 is in French and English, with the space French puts before a colon", () => {
  const entry = catalog("einrichtung.json")["texte:erweiterung.paket-anderer-browser"];
  assert.ok(entry, "the text set has its translations");
  for (const satz of ["sie", "du"]) {
    assert.ok(entry.fr[satz].endsWith(NBSP + ":"), `fr ${satz}`);
    assert.ok(entry.en[satz].endsWith(":"), `en ${satz}`);
  }
});

const STEP_12 = "Claude Desktop ist auf diesem Computer noch nicht eingerichtet. Bitte Claude Desktop einmal öffnen und wieder schliessen; danach geht es hier.";

test("without a settings file of Claude Desktop the button stays visible, disabled, with the words of step 12", () => {
  assert.deepEqual(einstellungen.desktopKnopf({ desktop_fehlt: true, desktop_eingetragen: false, desktop_veraltet: false }),
    { text: "In Claude Desktop eintragen", eintragen: true, gesperrt: true, stand: STEP_12 });
});

test("with the file the button works as before", () => {
  assert.deepEqual(einstellungen.desktopKnopf({ desktop_fehlt: false, desktop_eingetragen: false, desktop_veraltet: false }),
    { text: "In Claude Desktop eintragen", eintragen: true, gesperrt: false, stand: "" });
  assert.deepEqual(einstellungen.desktopKnopf({ desktop_eingetragen: true, desktop_veraltet: false }),
    { text: "Aus Claude Desktop entfernen", eintragen: false, gesperrt: false,
      stand: "Eingetragen. Claude Desktop einmal ganz beenden und neu öffnen." });
  assert.deepEqual(einstellungen.desktopKnopf({ desktop_eingetragen: true, desktop_veraltet: true }),
    { text: "Eintrag in Claude Desktop erneuern", eintragen: true, gesperrt: false,
      stand: "Der Eintrag zeigt auf einen alten Ort der App." });
});

test("the locked button is described by its sentence, about 8 px below it", () => {
  const html = read("einstellungen.html");
  assert.match(html, /<button type="button" id="abo-desktop" aria-describedby="abo-desktop-stand"><\/button>/);
  assert.match(html, /<p class="hilfe" id="abo-desktop-stand"><\/p>/);
  assert.match(read("einstellungen.css"), /#abo-desktop-stand:not\(:empty\) \{ margin-top: var\(--space-2\); \}/);
});

test("the page asks again when it gets the focus back, and uses the button's state", () => {
  const js = read("claude-abo.js");
  assert.match(js, /desktopKnopf\(/);
  assert.match(js, /addEventListener\("focus"/);
  assert.match(js, /\.disabled = /);
});

test("step 12 is in French and English, for the page and for the refusal of the app", () => {
  const entry = catalog("einstellungen.json")[STEP_12];
  assert.ok(entry, "step 12 has its translations");
  assert.match(entry.fr, /Claude Desktop/);
  assert.match(entry.en, /Claude Desktop/);
  assert.ok(!entry.fr.includes(" ;") && !entry.fr.includes(" :"), "French spaces only as non-breaking");
});
