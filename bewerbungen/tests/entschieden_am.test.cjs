// The tabs «Nicht jetzt» and «Passt nicht» by the day a hit was decided (#492, G140): newest first, under «Diese Woche»,
// «Letzte Woche» and «Früher». A week is a calendar week from Monday to Sunday; «today» is the app's own day, which
// /api/suche/liste sends as `heute`, so the browser's clock and timezone never move a hit to another group. A hit without
// a day goes under «Früher». The headings word for word in de, fr and en, with the catalog in bewerbungen/sprachen/ as
// /uebersetzung.js hands it to the pages. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const logik = require("../seiten/treffer-logik.js");
const anzeige = require("../seiten/suche-anzeige.js");
const DotLine = require("../seiten/dot-line.js");
const sidebarLogic = require("../seiten/sidebar-logic.js");
const L = require("../seiten/suchlauf-logik.js");
const E = require("../seiten/entschieden-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";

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

async function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return await check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = async check => ({ de: await check(), fr: await inLanguage("fr", check), en: await inLanguage("en", check) });

const HEADINGS = {
  de: ["Diese Woche", "Letzte Woche", "Früher"],
  fr: ["Cette semaine", "La semaine dernière", "Plus tôt"],
  en: ["This week", "Last week", "Earlier"],
};

// ---------- the weeks, without DOM ----------

test("a week runs from Monday to Sunday: on a Sunday the Monday before is this week, the Sunday before last week", () => {
  const sunday = "2026-12-06";
  assert.equal(E.woche("2026-12-06", sunday), "diese-woche");
  assert.equal(E.woche("2026-11-30", sunday), "diese-woche", "Monday of the same week");
  assert.equal(E.woche("2026-11-29", sunday), "letzte-woche", "the Sunday before");
  assert.equal(E.woche("2026-11-23", sunday), "letzte-woche", "Monday of last week");
  assert.equal(E.woche("2026-11-22", sunday), "frueher");
  assert.equal(E.woche("2025-12-01", sunday), "frueher");
});

test("on a Monday only that day is this week, and the whole week before is last week", () => {
  const monday = "2026-11-30";
  assert.equal(E.woche("2026-11-30", monday), "diese-woche");
  assert.equal(E.woche("2026-11-29", monday), "letzte-woche");
  assert.equal(E.woche("2026-11-23", monday), "letzte-woche");
  assert.equal(E.woche("2026-11-22", monday), "frueher");
});

test("weeks count across months, the new year and a leap day", () => {
  assert.equal(E.woche("2026-12-28", "2027-01-01"), "diese-woche", "Friday 1.1.2027: the week began on Monday 28.12.");
  assert.equal(E.woche("2026-12-27", "2027-01-01"), "letzte-woche");
  assert.equal(E.woche("2026-12-21", "2027-01-01"), "letzte-woche");
  assert.equal(E.woche("2026-12-20", "2027-01-01"), "frueher");
  assert.equal(E.woche("2028-02-28", "2028-03-01"), "diese-woche", "Wednesday 1.3.2028: Monday is 28.2.");
  assert.equal(E.woche("2028-02-27", "2028-03-01"), "letzte-woche");
});

test("a hit without a day, or with one that is no date, goes under «Früher»", () => {
  for (const day of [undefined, null, "", "gestern", "2026-13-01", "2026-02-30", 20261206]) {
    assert.equal(E.woche(day, "2026-12-06"), "frueher", String(day));
  }
});

test("a day after today, as after a change of the clock, counts as this week", () => {
  assert.equal(E.woche("2026-12-09", "2026-12-06"), "diese-woche");
});

test("the hits come newest decision first, those without a day last, by the day they were found among equals", () => {
  const hits = [
    { id: "a", entschieden_am: "2026-11-20", gefunden_am: "2026-11-01" },
    { id: "b", gefunden_am: "2026-11-05" },
    { id: "c", entschieden_am: "2026-12-05", gefunden_am: "2026-11-02" },
    { id: "d", entschieden_am: "2026-12-05", gefunden_am: "2026-11-04" },
    { id: "e", gefunden_am: "2026-11-09" },
    { id: "f", entschieden_am: "2026-11-30", gefunden_am: "2026-11-03" },
  ];
  assert.deepEqual(E.geordnet(hits).map(h => h.id), ["d", "c", "f", "a", "e", "b"]);
  assert.deepEqual(hits.map(h => h.id), ["a", "b", "c", "d", "e", "f"], "the list given stays as it was");
});

test("the groups come in their order with their headings in de, fr and en, and an empty group is left out", async () => {
  const hits = [
    { id: "alt", entschieden_am: "2026-10-01" },
    { id: "neu", entschieden_am: "2026-12-04" },
    { id: "ohne" },
    { id: "letzte", entschieden_am: "2026-11-25" },
  ];
  const groups = await inAll(() => E.gruppen(hits, "2026-12-06").map(g => [g.name, g.titel, g.treffer.map(h => h.id)]));
  for (const language of ["de", "fr", "en"]) {
    assert.deepEqual(groups[language], [
      ["diese-woche", HEADINGS[language][0], ["neu"]],
      ["letzte-woche", HEADINGS[language][1], ["letzte"]],
      ["frueher", HEADINGS[language][2], ["alt", "ohne"]],
    ], language);
  }
  const noLastWeek = E.gruppen([{ id: "x", entschieden_am: "2026-12-01" }, { id: "y" }], "2026-12-06");
  assert.deepEqual(noLastWeek.map(g => g.titel), ["Diese Woche", "Früher"]);
  assert.deepEqual(E.gruppen([], "2026-12-06"), []);
});

test("only «Nicht jetzt» and «Passt nicht» are grouped by the day of the decision", () => {
  assert.deepEqual(["neu", "uebernommen", "archiviert", "verworfen"].map(E.gruppiert), [false, false, true, true]);
});

test("without the app's day the page takes the local day of this computer, as a date without time", () => {
  assert.equal(E.lokalerTag(new Date(2026, 11, 6, 23, 59)), "2026-12-06");
  assert.equal(E.lokalerTag(new Date(2027, 0, 1, 0, 0)), "2027-01-01");
});

// ---------- treffer.js: the tabs themselves, with a stand-in app ----------

const CODE = fs.readFileSync(path.join(SEITEN, "treffer.js"), "utf8");
const HIT = { stelle: "Datenanalyst", firma: "Muster AG", portal: "jobs.ch", link: "https://www.jobs.ch/x", gefunden_am: "2026-11-01",
  alter_tage: 1, bewertung: { note: 4.5, zusammenfassung: "Passt gut.", passt: [], haken: [] } };
const hit = (id, zustand, stelle, entschieden, note = 4.5) => ({ ...HIT, id, zustand, stelle, link: `https://www.jobs.ch/${id}`,
  bewertung: { ...HIT.bewertung, note }, ...(entschieden ? { entschieden_am: entschieden } : {}) });

function element(tag = "div", attrs = {}, children = []) {
  return {
    tag, attrs, children, hidden: false, disabled: false, textContent: "", value: "", dataset: {}, attributes: {},
    addEventListener() {},
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    replaceChildren(...items) { this.children = items; },
    scrollIntoView() {}, focus() {}, showModal() {}, close() {},
    getBoundingClientRect: () => ({ top: 0, bottom: 0 }),  // no layout: the detail counts as beside the list (#586)
    classList: { toggle() {}, add() {}, remove() {} },
  };
}

const textOf = node => (node && typeof node === "object"
  ? (node.children || []).flat().map(textOf).join("") || node.textContent || "" : String(node ?? ""));
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };

/** The page Stellen on one tab; `heute` is the app's day the list sends. */
async function page({ hits, hash, heute = "2026-12-06", sortierung = "note" }) {
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const selected = new Map();
  for (const id of ["lauf-box", "bewerten-box"]) $(id).hidden = true;
  const document = {
    title: "", getElementById: $, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {},
    querySelector: selector => { if (!selected.has(selector)) selected.set(selector, element()); return selected.get(selector); },
    documentElement: { dataset: { bewerbungsbegleiterErweiterung: "1" } },
  };
  const window = {
    App: {
      holen: async pfad => {
        if (pfad === "/api/suche/liste") {
          return { treffer: structuredClone(hits), heute,
            einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung },
            paket: 10, grenze: 30, art: "stelle", portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {},
            letzte_suche: null, region: null, sperrgrund: "", zeitraum: {} };
        }
        if (pfad === "/api/firmen") return { firmen: [], heute };
        if (pfad === "/api/suche/alle-pruefen") throw new Error("Nicht erreichbar.");
        if (pfad === "/api/angaben/offen") return { offen: false };
        throw new Error(`unexpected ${pfad}`);
      },
      senden: async () => ({}),
      el: (tag, attrs, ...children) => element(tag, attrs || {}, children),
      status() {}, datum: String, beobachten() {}, textsatz: async () => "stelle-sie",
    },
    TrefferLogik: logik, SuchlaufLogik: L, SucheAnzeige: anzeige, DotLine, Texte: texte, SidebarLogic: sidebarLogic,
    TrefferZurListe: require("../seiten/treffer-zur-liste.js"),
    EntschiedenLogik: E,
    Meldungen: { zeige() {}, leere() {}, listenZeile: (doc, inhalt) => element("li", {}, [inhalt]) },
    FirmenLogik: { nachTreffer: () => new Map() }, TrefferFirma: { zeile: () => null, marke: () => null },
    WiederLogik: require("../seiten/wieder-logik.js"),
    TrefferWieder: { zeile: () => null, zurueckgestellt: () => null, fokus() {}, vermittler: () => null, marke: () => "", gleicheInserate: () => null },
    HakenAusschluss: { liste: () => null },
    SuchbegriffeStart: { zeige() {}, ids: () => null }, Sidebar: { currency: Promise.resolve("CHF") },
    addEventListener() {}, postMessage() {}, matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),  // #600: side by side, never --search-stacked
  };
  const location = { origin: "http://127.0.0.1:1", hash, pathname: "/treffer", search: "", href: "" };
  vm.runInNewContext(CODE, {
    window, document, URLSearchParams, console, CustomEvent: class { constructor(type) { this.type = type; } },
    location, history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  });
  await settle();
  const list = () => $("liste").children.flat();
  return {
    $,
    /** The list as it reads: a heading as «## title», a hit as its title. */
    reads: () => list().map(node => (/^h[1-6]$/.test(node.tag) ? `## ${textOf(node)}`
      : textOf(node.children.find(c => c.attrs?.class === "hit__text")?.children[0]))),
    headings: () => list().filter(node => /^h[1-6]$/.test(node.tag)),
    /** The parts of each row's «·» line under the place, as DotLine got them. */
    metaParts: () => list().filter(node => node.tag === "button").map(row => {
      const meta = row.children.find(c => c?.attrs?.class === "hit__text").children.find(c => c?.attrs?.class === "hit__meta");
      return meta.children.flat().filter(part => part?.attrs?.class === "whole-part").map(part => textOf(part.children[0]));
    }),
  };
}

const SET_ASIDE = [
  hit("h1", "archiviert", "Vor drei Wochen", "2026-11-13", 6),
  hit("h2", "archiviert", "Ohne Tag", undefined, 5.5),
  hit("h3", "archiviert", "Am Freitag", "2026-12-04", 3),
  hit("h4", "archiviert", "Letzten Dienstag", "2026-11-24", 5),
  hit("h5", "archiviert", "Heute", "2026-12-06", 4),
  hit("h6", "neu", "Noch neu", undefined, 5),
];

test("«Nicht jetzt» lists its hits newest decision first under real headings, in de, fr and en", async () => {
  const shown = await inAll(async () => (await page({ hits: SET_ASIDE, hash: "#nicht-jetzt" })).reads());
  for (const language of ["de", "fr", "en"]) {
    const [thisWeek, lastWeek, earlier] = HEADINGS[language];
    assert.deepEqual(shown[language], [`## ${thisWeek}`, "Heute", "Am Freitag", `## ${lastWeek}`, "Letzten Dienstag",
      `## ${earlier}`, "Vor drei Wochen", "Ohne Tag"], language);
  }
  const headings = (await page({ hits: SET_ASIDE, hash: "#nicht-jetzt" })).headings();
  assert.deepEqual(headings.map(h => h.tag), ["h2", "h2", "h2"], "headings a screen reader finds, under the page's h1");
  assert.ok(headings.every(h => h.attrs.class === "search__group"), "styled as the group headings of the list");
});

test("«Passt nicht» is grouped the same way, and a group without hits has no heading", async () => {
  const hits = [hit("v1", "verworfen", "Diese Woche verworfen", "2026-12-02"), hit("v2", "verworfen", "Ohne Tag verworfen"),
    hit("v3", "archiviert", "Beiseite", "2026-12-03")];
  const shown = await page({ hits, hash: "#verworfen" });
  assert.deepEqual(shown.reads(), ["## Diese Woche", "Diese Woche verworfen", "## Früher", "Ohne Tag verworfen"]);
});

test("the groups follow the app's day, not the browser's clock", async () => {
  const monday = await page({ hits: SET_ASIDE, hash: "#nicht-jetzt", heute: "2026-12-07" });
  assert.deepEqual(monday.reads(), ["## Letzte Woche", "Heute", "Am Freitag", "## Früher", "Letzten Dienstag", "Vor drei Wochen", "Ohne Tag"]);
});

test("the order of the decision holds whatever order the person chose for Neu, and that choice is hidden here", async () => {
  for (const sortierung of ["note", "eigene", "datum"]) {
    const shown = await page({ hits: SET_ASIDE, hash: "#nicht-jetzt", sortierung });
    assert.deepEqual(shown.reads().filter(line => !line.startsWith("## ")), ["Heute", "Am Freitag", "Letzten Dienstag", "Vor drei Wochen", "Ohne Tag"]);
    assert.equal(shown.$("sortierung").hidden, true, sortierung);
    assert.equal(shown.$("sortierung-titel").hidden, true, sortierung);
  }
});

test("Neu and In Bewerbungen keep their order without headings, and show the choice of order", async () => {
  const hits = [hit("n1", "neu", "Note fünf", undefined, 5), hit("n2", "neu", "Note sechs", "2026-12-01", 6)];
  const shown = await page({ hits, hash: "#neu" });
  assert.deepEqual(shown.reads(), ["Note sechs", "Note fünf"]);
  assert.equal(shown.$("sortierung").hidden, false);
  assert.equal(shown.$("sortierung-titel").hidden, false);
  const saved = await page({ hits: [hit("u1", "uebernommen", "Gemerkt", "2026-12-04")], hash: "#in-bewerbungen" });
  assert.deepEqual(saved.reads(), ["Gemerkt"]);
});

test("in «Nicht jetzt» and «Passt nicht» the row says its date is the day the hit was found, in de, fr and en", async () => {
  const found = { de: "gefunden 2026-11-01", fr: "trouvée le 2026-11-01", en: "found on 2026-11-01" };
  const hits = [hit("a1", "archiviert", "Beiseite", "2026-12-04"), hit("v1", "verworfen", "Passt nicht", "2026-12-02")];
  for (const hash of ["#nicht-jetzt", "#verworfen"]) {
    const shown = await inAll(async () => (await page({ hits, hash })).metaParts());
    for (const language of ["de", "fr", "en"]) assert.deepEqual(shown[language], [["jobs.ch", found[language]]], `${hash} ${language}`);
  }
});

test("the Neu tab keeps the plain date in its rows", async () => {
  const shown = await inAll(async () => (await page({ hits: [hit("n1", "neu", "Neu")], hash: "#neu" })).metaParts());
  assert.deepEqual(shown, { de: [["jobs.ch", "2026-11-01"]], fr: [["jobs.ch", "2026-11-01"]], en: [["jobs.ch", "2026-11-01"]] });
});

test("the label of the order has the id the page hides it by", () => {
  const html = fs.readFileSync(path.join(SEITEN, "treffer.html"), "utf8");
  assert.match(html, /<label class="search__order" id="sortierung-titel" for="sortierung">Reihenfolge<\/label>/);
  assert.match(html, /<script src="\/entschieden-logik\.js"><\/script>\n(?:<script src="[^"]+"><\/script>\n)*<script src="\/treffer\.js">/,
    "loaded before treffer.js");
});
