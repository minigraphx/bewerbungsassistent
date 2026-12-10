// Every button of a row on Firmen names its company for screen readers (#552, #523 review, WCAG 2.4.6, 4.1.2): the
// accessible name is the visible label first (2.5.3), then the company, in de, fr and en; the visible text stays.
// firmen.js runs against a small stand-in for the DOM and App; invented companies only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const logik = require("../seiten/firmen-logik.js");
const texte = require("../seiten/texte.js");

const SCRIPT = path.join(__dirname, "../seiten/firmen.js");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const LANGUAGES = ["de", "fr", "en"];
const HIDDEN = "visually-hidden";
// table-cards.js measures a laid-out page (tests/list_width_layout.test.cjs); this page without layout only calls it
const NO_LAYOUT = { update() {}, watch() {} };
const LINK = "https://www.kununu.com/ch/muster-industrie";

const el = (tag, attrs = {}, ...kinder) => ({ tag, attrs, kinder: kinder.flat().filter(k => k !== null && k !== undefined && k !== false) });
const isNode = knoten => typeof knoten === "object";
const text = knoten => (isNode(knoten) ? knoten.kinder.map(text).join("") : String(knoten));
const hidden = knoten => isNode(knoten) && String(knoten.attrs.class || "").split(" ").includes(HIDDEN);
/** What a sighted person reads on the control: its text without the visually hidden parts. */
const visible = knoten => (!isNode(knoten) ? String(knoten) : hidden(knoten) ? "" : knoten.kinder.map(visible).join(""));
/** The accessible name: aria-label if set, else the whole text content, hidden parts included. */
const accessibleName = knoten => knoten.attrs["aria-label"] ?? text(knoten);
const isAction = knoten => knoten.tag === "button" || (knoten.tag === "a" && String(knoten.attrs.class || "").split(" ").includes("btn"));
const actions = knoten => (!isNode(knoten) ? [] : [...(isAction(knoten) ? [knoten] : []), ...knoten.kinder.flatMap(actions)]);

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

function element(id) {
  return { id, textContent: "", value: "", placeholder: "", hidden: false, dataset: {}, kinder: [], classList: { toggle() {} },
           addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, showModal() {}, close() {},
           querySelector: () => null, replaceChildren(...kinder) { this.kinder = kinder; } };
}

/** The page drawn for `firmen`, with its list element; `extension` says whether the extension answers. */
async function page(firmen, { extension = true } = {}) {
  const elemente = new Map();
  global.document = {
    title: "", documentElement: { dataset: extension ? { bewerbungsbegleiterErweiterung: "1" } : {} },
    getElementById: id => elemente.get(id) || elemente.set(id, element(id)).get(id),
    querySelectorAll: () => [], querySelector: () => null,
  };
  global.window = {
    FirmenLogik: logik, KununuPruefen: { pruefe: async () => ({ geoeffnet: true }) }, DotLine: require("../seiten/dot-line.js"),
    TableCards: NO_LAYOUT, Texte: { ...texte, statusName: status => status },
    App: { el, senden: async () => ({}), holen: async () => ({ firmen, heute: "2026-11-09" }), textsatz: async () => "stelle-sie" },
  };
  global.CSS = { escape: value => value };
  delete require.cache[require.resolve(SCRIPT)];
  require(SCRIPT);
  await new Promise(fertig => setImmediate(fertig));
  return document.getElementById("liste");
}

const firma = (name, kununu, extra = {}) => ({ schluessel: name.toLowerCase().replace(/\W+/g, "-"), name, ort: "Bern",
  treffer: [{ id: "jobs-ch-1" }], bewerbungen: [], kununu, suche: `https://www.kununu.com/ch/search?q=${encodeURIComponent(name)}`,
  ...extra });

// One company in every state firmen.js draws actions for
const COMPANIES = [
  firma("Muster Industrie AG", null),
  firma("Beispiel Bau AG", { zustand: "zugeordnet", link: LINK }),
  firma("Testlogistik GmbH", { zustand: "fehler" }),
  firma("Probe Handel AG", { zustand: "nicht_gefunden" }),
  firma("Vorlage Technik AG", { zustand: "mehrere", kandidaten: [
    { name: "Vorlage Technik AG", ort: "Bern", bewertungen: 12, link: "https://www.kununu.com/ch/vorlage-technik" },
    { name: "Vorlage Technik Holding", ort: "Basel", link: "https://www.kununu.com/ch/vorlage-technik-holding" }] }),
  firma("Fiktiv Medien AG", { zustand: "gefunden", wert: 3.2, bewertungen: 57, geprueft_am: "2026-07-02", link: LINK, seite: "ch" }),
  firma("Erfunden Druck AG", { zustand: "gefunden", wert: 4.1, bewertungen: 40, geprueft_am: "2026-11-05", link: LINK, seite: "ch" },
    { ausgeschlossen: true }),
];

/** Every action of every row as { company, label, name }; a chooser row belongs to the company it chooses for. */
function rowActions(liste) {
  const byKey = new Map(COMPANIES.map(company => [company.schluessel, company.name]));
  return liste.kinder.flatMap(zeile => {
    const key = zeile.attrs["data-schluessel"] || String(zeile.attrs.id || "").replace(/^wahl-/, "");
    return actions(zeile).map(action => ({ company: byKey.get(key), label: visible(action).trim(), name: accessibleName(action) }));
  });
}

/** The page drawn in one language, then with the chooser of Vorlage Technik AG open, as firmen.js opens it. */
async function allActions(language, options) {
  texte.setzeSprache(language, language === "de" ? null : catalogFor(language));
  try {
    const liste = await page(COMPANIES, options);
    const drawn = rowActions(liste);
    const choose = actions(liste).find(action => visible(action) === texte.t("Passende wählen"));
    assert.ok(choose, `${language}: Passende wählen is drawn`);
    choose.attrs.onclick();
    await new Promise(fertig => setImmediate(fertig));
    return [...drawn, ...rowActions(liste)];
  } finally {
    texte.setzeSprache();
  }
}

for (const extension of [true, false]) {
  test(`every row button on Firmen is named by its label, then its company, in de, fr and en (extension ${extension ? "on" : "off"})`,
    async () => {
      for (const language of LANGUAGES) {
        const found = await allActions(language, { extension });
        const labels = new Set(found.map(action => action.label));
        for (const german of ["Prüfen", "Nochmals prüfen", "Neu prüfen", "Selbst zuordnen", "Passende wählen", "Wert selbst angeben",
          "Bei kununu suchen", "Bei kununu ansehen", "Zuordnen", "Abbrechen"]) {
          const label = language === "de" ? german : catalogFor(language).texte[german];
          assert.ok(labels.has(label), `${language}: «${label}» is among the buttons measured`);
        }
        const misses = found.filter(action => !action.company || !action.label || !action.name.startsWith(action.label)
          || !action.name.includes(action.company))
          .map(action => `${language} «${action.label}» of ${action.company}: named «${action.name}»`);
        assert.deepEqual(misses, []);
      }
    });
}

test("the visible label of a row button stays as it was, the company only in the hidden part", async () => {
  const found = await allActions("de");
  for (const action of found) assert.ok(!action.label.includes(action.company), `«${action.label}» shows no company`);
  const labels = found.map(action => action.label);
  for (const label of ["Selbst zuordnen", "Passende wählen", "Wert selbst angeben", "Zuordnen", "Abbrechen"]) {
    assert.ok(labels.includes(label), label);
  }
});
