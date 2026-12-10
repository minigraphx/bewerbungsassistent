// Suche einstellen names a portal as the rest of the app does (#553, #524, the #513 map): «Job-Room», never the key
// «job-room». The caption of a limited term, the empty searches and the places of the yield, the closed region card and
// the «Nur» blocks of Suchbegriffe prüfen take the names from `portal_namen` of their route; a quoted «Nur» line keeps
// its German word (UI/UX ruling M3), and a portal without a name of its own stays as given. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const DotLine = require("../seiten/dot-line.js");
const SuchlisteLogik = require("../seiten/suchliste-logik.js");
const SucheErtragLogik = require("../seiten/suche-ertrag-logik.js");
const SucheRahmenLogik = require("../seiten/suche-rahmen-logik.js");
const SuchbegriffeLogik = require("../seiten/suchbegriffe-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const NAMES = { "job-room": "Job-Room" };
const LANGUAGES = ["de", "fr", "en"];
const nb = value => value.replaceAll("~", NBSP);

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

function inLanguage(language, check) {
  if (language === "de") texte.setzeSprache();
  else texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = check => Object.fromEntries(LANGUAGES.map(language => [language, inLanguage(language, check)]));

test("the caption of a limited term names job-room as Job-Room in every language", () => {
  const limited = { portale: ["jobs.ch", "job-room"], aus: false, ausgeschaltet: ["job-room"] };
  assert.deepEqual(inAll(() => SuchlisteLogik.portalTeile(limited, NAMES)), {
    de: ["nur jobs.ch, Job-Room", "Job-Room ausgeschaltet"],
    fr: ["seulement jobs.ch, Job-Room", "Job-Room désactivé"],
    en: ["only jobs.ch, Job-Room", "Job-Room switched off"] });
  const both = { portale: ["job-room", "ictjobs"], aus: false, ausgeschaltet: ["job-room", "ictjobs"] };
  assert.deepEqual(SuchlisteLogik.zusatzTeile(both, ["Informatik"], "", NAMES),
    ["nur Job-Room, ictjobs", "Job-Room, ictjobs ausgeschaltet", "Pflichtbezug: Informatik"]);
});

test("a portal without a name of its own, or a page without names, keeps the key", () => {
  const limited = { portale: ["jobs.ch", "job-room"], aus: false, ausgeschaltet: [] };
  assert.deepEqual(SuchlisteLogik.portalTeile(limited), ["nur jobs.ch, job-room"]);
  assert.deepEqual(SuchlisteLogik.portalTeile({ portale: ["jobscout24"], aus: true }, NAMES), ["nur jobscout24", "ausgeschaltet"]);
});

test("an empty search and a place of the yield name Job-Room in every language", () => {
  const empty = { begriff: "Lernbegleiter", portal: "job-room", suchen: 3, laeufe: 3 };
  assert.deepEqual(inAll(() => SucheErtragLogik.leerZeile(empty, NAMES)), {
    de: "„Lernbegleiter“ auf Job-Room: 3 Suchen in 3 Suchläufen, kein Treffer.",
    fr: nb("«~Lernbegleiter~» sur Job-Room~: 3 recherches en 3 séries de recherches, aucun résultat."),
    en: "“Lernbegleiter” on Job-Room: 3 searches in 3 search runs, no result." });
  assert.deepEqual(inAll(() => SucheErtragLogik.ortName({ portal: "job-room", ort: "AG" }, NAMES)),
    { de: "Job-Room, Kanton AG", fr: "Job-Room, canton AG", en: "Job-Room, canton AG" });
  assert.equal(SucheErtragLogik.ortName({ portal: "job-room", ort: "AG, SO" }, NAMES), "Job-Room, Kantone AG, SO");
  assert.equal(SucheErtragLogik.ortName({ portal: "job-room", ort: "" }, NAMES), "Job-Room, ohne Ort");
  assert.equal(SucheErtragLogik.ortName({ portal: "jobs.ch", ort: "Aarau" }, NAMES), "jobs.ch, Aarau");
});

test("the closed region card names a portal by its name", () => {
  const places = [{ portal: "job-room", orte: ["Aarau"] }, { portal: "jobs.ch", orte: ["Olten"] }];
  assert.deepEqual(inAll(() => SucheRahmenLogik.proPortalText(places, NAMES)), {
    de: ["Job-Room: Aarau", "jobs.ch: Olten"], fr: [nb("Job-Room~: Aarau"), nb("jobs.ch~: Olten")],
    en: ["Job-Room: Aarau", "jobs.ch: Olten"] });
});

test("a «Nur» block after the AI's proposal keeps the German word and names Job-Room, in the profile's order", () => {
  const answer = { nischen: [], nur_zeilen: [{ portale: ["jobs.ch", "job-room"], begriffe: ["Didaktik"] }], portal_namen: NAMES };
  const names = inAll(() => SuchbegriffeLogik.endstandZeilen(answer).map(line => line.name));
  assert.deepEqual(names, { de: ["Nur jobs.ch, Job-Room"], fr: ["Nur jobs.ch, Job-Room"], en: ["Nur jobs.ch, Job-Room"] });
  const source = fs.readFileSync(path.join(SEITEN, "suchbegriffe-logik.js"), "utf8");
  assert.match(source, /nurZeile = .*kein UI-Text: a quoted profile line, German on purpose/, "the line says why it stays German");
});

// The pages hand the names of their route to the words

function element(tag = "div", attrs = {}, kinder = []) {
  return {
    tag, attrs, kinder, textContent: "", value: "", hidden: false, disabled: false, className: "", dataset: {},
    classList: { toggle() {} },
    addEventListener() {},
    replaceChildren(...neu) { this.kinder = neu; },
    get children() { return this.kinder; },
    setAttribute(name, value) { this.attrs = { ...this.attrs, [name]: String(value) }; },
  };
}
const el = (tag, attrs = {}, ...kinder) => element(tag, attrs || {}, kinder.flat().filter(k => k !== null && k !== undefined && k !== false));
const text = node => (node && typeof node === "object" ? (node.kinder && node.kinder.length ? node.kinder.map(text).join("")
  : node.textContent || "") : String(node ?? ""));

function run(names, window) {
  const elements = new Map();
  const $ = id => elements.get(id) || elements.set(id, element("div", { id })).get(id);
  const document = { getElementById: $, addEventListener() {}, dispatchEvent() {}, documentElement: { lang: "de", dataset: {} } };
  const full = { Texte: texte, DotLine, SucheErtragLogik, SucheRahmenLogik, Meldungen: { isInputRejection: () => false },
                 App: { el, senden: async () => ({}), status() {} }, ...window };
  const context = { window: full, document, console, CustomEvent: class {}, setTimeout: () => 0, clearTimeout: () => {} };
  vm.createContext(context);
  for (const name of names) vm.runInContext(fs.readFileSync(path.join(SEITEN, name), "utf8"), context);
  return { $, window: full };
}

test("the yield page names Job-Room in its empty searches and its places", () => {
  const page = run(["suche-ertrag.js"], { Suchliste: { ertrag() {} } });
  page.window.SucheErtrag.zeige({ art: "stelle", laeufe: 3, begriffe: [{ begriff: "Lernbegleiter" }], ohne_angabe: 0,
    leer: [{ begriff: "Lernbegleiter", portal: "job-room", suchen: 3, laeufe: 3 }],
    orte: [{ portal: "job-room", ort: "AG", suchen: 1, treffer: 0 }], portal_namen: NAMES }, "stelle-sie");

  assert.equal(text(page.$("ertrag-leer-liste").kinder[0]), "„Lernbegleiter“ auf Job-Room: 3 Suchen in 3 Suchläufen, kein Treffer.");
  assert.match(text(page.$("orte-ertrag-liste").kinder[0]), /^Job-Room, Kanton AG:/);
});

test("the region card names a portal of the frame by its name", () => {
  const page = run(["suche-rahmen.js"], {});
  page.window.SucheRahmen.zeige({ werte: {}, orte_pro_portal: [{ portal: "job-room", orte: ["Aarau"] }], portal_namen: NAMES },
    false, [], 0);

  assert.equal(text(page.$("portale-orte-text")), "Job-Room: Aarau");
});

test("Suche einstellen hands the names of the list to the captions of the terms", () => {
  const source = fs.readFileSync(path.join(SEITEN, "suche-einstellen.js"), "utf8");
  assert.match(source, /Suchliste\.portale\(daten\.begriff_portale, daten\.portal_namen\)/);
});
