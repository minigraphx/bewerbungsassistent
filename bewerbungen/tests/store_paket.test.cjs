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

test("in the package «Klappt es nicht?» offers the installed Chrome and Edge instead of the folder", () => {
  assert.deepEqual(einrichtung.handWeg({ paket: true }, FOUND), { paket: true, browser: ["chrome"] });
  assert.deepEqual(einrichtung.handWeg({ paket: true }, [{ wert: "edge", gefunden: true }, { wert: "chrome", gefunden: true }]),
    { paket: true, browser: ["chrome", "edge"] }, "Chrome first, as the ruling names them");
  assert.deepEqual(einrichtung.handWeg({ paket: true }, null), { paket: true, browser: [] }, "no list, no button");
});

test("outside the package the steps with the folder stay", () => {
  assert.deepEqual(einrichtung.handWeg({ ordner: "/erfunden/erweiterung", version: "0.4.0" }, FOUND), { paket: false, browser: [] });
  assert.deepEqual(einrichtung.handWeg(null, FOUND), { paket: false, browser: [] });
});

test("the setup page has a place for step 3 inside «Klappt es nicht?», hidden until the package asks for it", () => {
  const html = read("einrichtung.html");
  const hand = html.slice(html.indexOf('id="erweiterung-hand"'), html.indexOf("</details>", html.indexOf('id="erweiterung-hand"')));
  assert.match(hand, /<div id="erweiterung-paket" hidden>/);
  assert.match(hand, /id="erweiterung-paket-text"/);
  assert.match(hand, /id="erweiterung-paket-browser"/);
  assert.match(hand, /id="erweiterung-hand-hinweis"/, "the hint about loading by hand can be hidden");
  const js = read("einrichtung.js");
  assert.match(js, /handWeg\(/);
  assert.match(js, /"erweiterung\.paket-anderer-browser"/);
  assert.match(js, /\/api\/app\/browser\/oeffnen/);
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
