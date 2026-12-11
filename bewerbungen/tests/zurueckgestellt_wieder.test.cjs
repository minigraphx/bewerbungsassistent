// A repost of a job set aside comes back (#484, G140): the new hit under Neu names the hit set aside with «Nicht jetzt»
// (`archiviert` {id, datum, note}); the old hit stays under «Nicht jetzt» and says it was advertised again. Every text
// word for word in de, fr and en, with the catalog in bewerbungen/sprachen/ as /uebersetzung.js hands it to the pages.
// French puts a no-break space before «:» and inside « ». What the app stores is tested in
// tests/test_set_aside_repost.py. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const W = require("../seiten/wieder-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before «:» and inside « »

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
const tr = (de, frText, en) => ({ de, fr: fr(frText), en: en.replaceAll("~", NBSP) });

const NEW_LINK = "https://www.jobs.ch/de/stellenangebote/detail/kw-5/";
const OLD = { id: "muster-alt", stelle: "Datenanalyst 80 %", firma: "Muster Mühle AG", ort: "Bern", portal: "jobs.ch",
  link: "https://www.jobs.ch/de/stellenangebote/detail/kw-1/", zustand: "archiviert", gefunden_am: "2026-10-12",
  entschieden_am: "2026-10-19", eigene_sterne: 3, bewertung: { note: 4.5, zusammenfassung: "Passt gut.", passt: [], haken: [] },
  wieder_ausgeschrieben: [{ datum: "2026-10-26", portal: "jobs.ch", link: NEW_LINK }] };
const NEW = { id: "muster-neu", stelle: "Datenanalyst 80 %", firma: "Muster Mühle AG", ort: "Bern", portal: "jobs.ch", link: NEW_LINK,
  zustand: "neu", gefunden_am: "2026-10-26", eigene_sterne: 3, archiviert: { id: "muster-alt", datum: "2026-10-19", note: 4.5 } };

// ---------- the words ----------

test("C: the chip of the new hit names the day it was set aside, with a short date, the same in every text set", async () => {
  assert.deepEqual(await inAll(() => W.setAsideChip(NEW)),
    tr("schon am 19.10. zurückgestellt", "déjà reportée le 19.10.", "previously set aside on 19.10."));
  assert.equal(W.setAsideChip(OLD), "", "the old hit itself has no chip");
});

test("C without a decision day still shows the chip, without a date", async () => {
  const undated = { ...NEW, archiviert: { id: "muster-alt" } };
  assert.deepEqual(await inAll(() => W.setAsideChip(undated)),
    tr("schon einmal zurückgestellt", "déjà reportée", "previously set aside"));
});

test("D and E: the notice says when and with which grade, the long date and the grade through Texte.notenText", async () => {
  const notice = satz => inAll(() => W.setAsideNotice(NEW, satz));
  const words = await notice("stelle-sie");
  assert.deepEqual({ de: words.de.title, fr: words.fr.title, en: words.en.title },
    tr("Schon einmal zurückgestellt", "Déjà reportée", "Set aside before"));
  assert.deepEqual({ de: words.de.text, fr: words.fr.text, en: words.en.text }, tr(
    "Am 19. Oktober mit «Nicht jetzt» zurückgestellt. Note der KI damals: 4.5.",
    "Reportée le 19~octobre avec «~Pas maintenant~». Note de l'IA à l'époque~: 4.5.",
    "Set aside on 19~October with “Not now”. The AI's grade then: 4.5."));
  assert.equal(words.de.id, "muster-alt");
  const first = await inAll(() => W.setAsideNotice({ ...NEW, archiviert: { id: "muster-alt", datum: "2026-12-01", note: 4 } }, "stelle-sie").text);
  assert.deepEqual(first, tr("Am 1. Dezember mit «Nicht jetzt» zurückgestellt. Note der KI damals: 4.",
    "Reportée le 1er~décembre avec «~Pas maintenant~». Note de l'IA à l'époque~: 4.",
    "Set aside on 1~December with “Not now”. The AI's grade then: 4."));
});

test("E without an old grade is only the first sentence", async () => {
  const ungraded = { ...NEW, archiviert: { id: "muster-alt", datum: "2026-10-19" } };
  assert.deepEqual(await inAll(() => W.setAsideNotice(ungraded, "stelle-sie").text), tr(
    "Am 19. Oktober mit «Nicht jetzt» zurückgestellt.", "Reportée le 19~octobre avec «~Pas maintenant~».",
    "Set aside on 19~October with “Not now”."));
  assert.equal(W.setAsideNotice(OLD, "stelle-sie"), null);
});

test("E without a decision day but with an old grade still names the grade", async () => {
  const undated = { ...NEW, archiviert: { id: "muster-alt", note: 4.5 } };
  assert.deepEqual(await inAll(() => W.setAsideNotice(undated, "stelle-sie").text), tr(
    "Note der KI damals: 4.5.", "Note de l'IA à l'époque~: 4.5.", "The AI's grade then: 4.5."));
});

test("F: the link to the earlier hit, with Lehrstelle for apprenticeships", async () => {
  const link = satz => inAll(() => W.setAsideNotice(NEW, satz).linkText);
  const job = tr("Frühere Stelle ansehen", "Voir l'offre d'avant", "See the earlier job");
  assert.deepEqual(await link("stelle-sie"), job);
  assert.deepEqual(await link("stelle-du"), job);
  assert.deepEqual(await link("lehrstelle-du"),
    tr("Frühere Lehrstelle ansehen", "Voir la place d'apprentissage d'avant", "See the earlier apprenticeship"));
});

test("H: a hit under «Nicht jetzt» with a recorded repost says so, with the new ad", async () => {
  assert.deepEqual(await inAll(() => W.archivedLine(OLD)), {
    de: { text: "Wieder ausgeschrieben am 26.10.", link: NEW_LINK, linkText: "Neues Inserat öffnen" },
    fr: { text: "Republiée le 26.10.", link: NEW_LINK, linkText: "Ouvrir la nouvelle annonce" },
    en: { text: "Advertised again on 26.10.", link: NEW_LINK, linkText: "Open the new ad" },
  });
  assert.equal(W.archivedLine({ ...OLD, zustand: "neu" }), null);
  assert.equal(W.archivedLine({ ...OLD, wieder_ausgeschrieben: [] }), null);
});

test("the texts are built without a raw no-break space in the code", () => {
  for (const file of ["wieder-logik.js", "treffer-wieder.js", "treffer.js"]) {
    assert.ok(!fs.readFileSync(path.join(SEITEN, file), "utf8").includes(NBSP), file);
  }
});

// ---------- treffer.js with treffer-wieder.js: the page itself, with a stand-in app ----------

const focused = { element: null };  // document.activeElement of the page under test

// Only the selectors the page asks a list for: `tag.class[attr="value"]`, every part optional.
function matches(node, selector) {
  const [, tag, cls, attr, value] = selector.match(/^(\w*)(?:\.([\w-]+))?(?:\[([\w-]+)="([^"]*)"\])?$/) || [];
  if (tag === undefined) throw new Error(`selector not supported here: ${selector}`);
  return (!tag || node.tag === tag) && (!cls || String(node.attrs?.class || "").split(" ").includes(cls))
    && (!attr || node.attrs?.[attr] === value);
}

function element(tag = "div", attrs = {}, children = []) {
  return {
    tag, attrs, children, hidden: false, disabled: false, textContent: "", value: "", dataset: {}, attributes: {}, scrolled: null,
    addEventListener() {}, setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; }, replaceChildren(...items) { this.children = items; },
    querySelector(selector) { return nodes({ children: this.children }).find(node => matches(node, selector)) ?? null; },
    contains(node) { return nodes(this).includes(node); },
    scrollIntoView(options) { this.scrolled = options ?? {}; }, focus() { focused.element = this; },
    getBoundingClientRect: () => ({ top: 0, bottom: 0 }),  // no layout: the detail counts as beside the list (#586)
    showModal() {}, close() {}, classList: { toggle() {}, add() {}, remove() {}, contains: name => String(attrs.class || "").split(" ").includes(name) },
  };
}

const textOf = node => (node && typeof node === "object"
  ? (node.children || []).flat().map(textOf).join("") || node.textContent || "" : String(node ?? ""));
const nodes = node => (node && typeof node === "object" ? [node, ...(node.children || []).flat().flatMap(nodes)] : []);
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };
const run = (file, context) => vm.runInContext(fs.readFileSync(path.join(SEITEN, file), "utf8"), context);

async function page({ hits = [OLD, NEW], hash = "#neu", satz = "stelle-sie" } = {}) {
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const selected = new Map();
  for (const id of ["lauf-box", "bewerten-box"]) $(id).hidden = true;
  focused.element = null;
  const listeners = { window: {}, document: {} };
  const listen = target => (type, handler) => { (listeners[target][type] ||= []).push(handler); };
  const fire = (target, type) => { for (const handler of listeners[target][type] || []) handler({ type }); };
  // suchbegriffe-start.js comes before treffer.js on the page: its hashchange handler runs first and, without evidence
  // in the address, has the list rendered once more, still in the tab before the change
  listen("window")("hashchange", () => fire("document", "suchbegriffe-beleg"));
  const frames = [];
  const tabs = ["neu", "uebernommen", "archiviert", "verworfen"].map(state => Object.assign(element("a"), { dataset: { zustand: state } }));
  const document = {
    get activeElement() { return focused.element; },
    title: "", getElementById: $, addEventListener: listen("document"), dispatchEvent() {},
    querySelectorAll: selector => (selector === "#reiter [data-zustand]" ? tabs : []),
    querySelector: selector => { if (!selected.has(selector)) selected.set(selector, element()); return selected.get(selector); },
    documentElement: { dataset: { bewerbungsbegleiterErweiterung: "1" } },
  };
  const window = {
    App: {
      holen: async pfad => {
        if (pfad === "/api/suche/liste") {
          return { treffer: structuredClone(hits), einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" },
            paket: 10, grenze: 30, art: satz === "lehrstelle-du" ? "lehrstelle" : "stelle", portale: ["jobs.ch"], gesuchte_berufe: [],
            hinweise: [], hinweis_ziele: {}, letzte_suche: null, region: null, sperrgrund: "", zeitraum: {}, heute: "2026-10-26" };
        }
        if (pfad === "/api/firmen") return { firmen: [], heute: "2026-10-26" };
        if (pfad === "/api/suche/alle-pruefen") throw new Error("Nicht erreichbar.");
        throw new Error(`unexpected ${pfad}`);
      },
      senden: async () => { throw new Error("nothing is sent"); },
      el: (tag, attrs, ...children) => element(tag, attrs || {}, children),
      status() {}, datum: String, beobachten() {}, textsatz: async () => satz,
    },
    TrefferLogik: require("../seiten/treffer-logik.js"), SuchlaufLogik: require("../seiten/suchlauf-logik.js"),
    TrefferZurListe: require("../seiten/treffer-zur-liste.js"),
    SucheAnzeige: require("../seiten/suche-anzeige.js"), DotLine: require("../seiten/dot-line.js"), Texte: texte,
    SidebarLogic: require("../seiten/sidebar-logic.js"),
    Meldungen: { zeige() {}, leere() {}, listenZeile: (doc, inhalt) => element("li", {}, [inhalt]) },
    FirmenLogik: { nachTreffer: () => new Map() }, TrefferFirma: { zeile: () => null, marke: () => null },
    WiederLogik: W, EntschiedenLogik: require("../seiten/entschieden-logik.js"),
    HakenAusschluss: { liste: () => null }, SuchbegriffeStart: { zeige() {}, ids: () => null }, Sidebar: { currency: Promise.resolve("CHF") },
    addEventListener: listen("window"), postMessage() {}, matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),  // #600: side by side, never --search-stacked
  };
  const location = { origin: "http://127.0.0.1:1", hash, pathname: "/treffer", search: "", href: "" };
  const context = vm.createContext({
    window, document, URLSearchParams, console, CustomEvent: class { constructor(type) { this.type = type; } },
    location, history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: callback => frames.push(callback),
  });
  run("treffer-wieder.js", context);
  run("treffer.js", context);
  await settle();
  const detail = () => $("detail").children.filter(Boolean);
  return {
    $, location, detail, document,
    currentTab: () => tabs.filter(tab => tab.attributes["aria-current"] === "page").map(tab => tab.dataset.zustand),
    // what the browser does when the address changes: every hashchange handler in the order the scripts registered
    // them, then the next frame
    hashChanged: () => {
      fire("window", "hashchange");
      for (const callback of frames.splice(0)) callback(0);
    },
    title: () => textOf(nodes({ children: detail() }).find(n => n.attrs?.id === "detail-titel")),
    row: () => textOf({ children: $("liste").children }),
    strong: () => nodes({ children: $("liste").children }).filter(n => n.tag === "strong").map(textOf),
    find: (predicate) => nodes({ children: detail() }).find(predicate),
    count: state => selected.get(`[data-zahl=${state}]`)?.textContent,
  };
}

// Click or Enter on a link, as the browser runs it: the page's handler, then, unless it prevented that, the link's own
// address; a changed address fires hashchange, and the page renders again.
async function activate(shown, link) {
  const before = shown.location.hash;
  const event = { type: "click", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  link.attrs.onclick(event);
  if (!event.defaultPrevented) shown.location.hash = link.attrs.href;
  await settle();
  if (shown.location.hash !== before) shown.hashChanged();
  await settle();
  return event;
}

test("the new hit's row carries chip C in its meta line, styled like «schon in Ihren Bewerbungen»", async () => {
  const shown = await inAll(async () => (await page()).strong());
  assert.ok(shown.de.includes("schon am 19.10. zurückgestellt"), shown.de);
  assert.ok(shown.fr.includes("déjà reportée le 19.10."), shown.fr);
  assert.ok(shown.en.includes("previously set aside on 19.10."), shown.en);
  assert.ok(shown.de.includes("Eigene: ★★★"), "the person's own stars came along");
});

test("the detail of the new hit has notice D/E above the decision, and F opens the old hit under «Nicht jetzt»", async () => {
  const shown = await page();
  const parts = shown.detail();
  const notice = parts.findIndex(part => part.attrs?.class === "notice" && textOf(part).startsWith("Schon einmal zurückgestellt"));
  const decision = parts.findIndex(part => part.attrs?.class === "decision");
  assert.ok(notice >= 0 && decision > notice, "the notice stands above the decision");
  assert.equal(textOf(parts[notice]),
    "Schon einmal zurückgestellt" + "Am 19. Oktober mit «Nicht jetzt» zurückgestellt. Note der KI damals: 4.5." + "Frühere Stelle ansehen");
  const link = shown.find(n => n.tag === "a" && textOf(n) === "Frühere Stelle ansehen");
  assert.equal(link.attrs.href, "#nicht-jetzt");
  await activate(shown, link);
  assert.equal(shown.location.hash, "#nicht-jetzt", "the address names the tab");
  assert.match(shown.row(), /Datenanalyst/);
  assert.ok(shown.find(n => n.attrs?.class === "decision" && textOf(n) === "ZurückholenPasst nicht"), "the old hit is in the detail");
  assert.deepEqual([shown.count("neu"), shown.count("archiviert")], ["1", "1"], "the old hit stays under «Nicht jetzt»");
});

// Set aside later than the old hit, so it is the first row under «Nicht jetzt»: F must not fall back to it.
const OTHER = { id: "muster-anders", stelle: "Projektleiter Daten", firma: "Beispiel Werke AG", ort: "Basel", portal: "jobs.ch",
  link: "https://www.jobs.ch/de/stellenangebote/detail/kw-9/", zustand: "archiviert", gefunden_am: "2026-10-20",
  entschieden_am: "2026-10-25", bewertung: { note: 4.5, zusammenfassung: "Passt.", passt: [], haken: [] } };

test("after F the old hit is selected and its row has focus, after the hashchange render, scrolled into view", async () => {
  const shown = await page({ hits: [OLD, NEW, OTHER] });
  const link = shown.find(n => n.tag === "a" && textOf(n) === "Frühere Stelle ansehen");
  const event = await activate(shown, link);
  assert.ok(event.defaultPrevented, "the page moves the address itself, the link does not follow on its own");
  assert.deepEqual(shown.currentTab(), ["archiviert"], "the «Nicht jetzt» tab is current");
  const rows = nodes({ children: shown.$("liste").children }).filter(n => matches(n, "button.hit"));
  assert.equal(rows.length, 2, "both hits under «Nicht jetzt» are listed");
  assert.match(textOf(rows[0]), /Projektleiter Daten/, "the other hit, set aside later, comes first");
  const current = rows.filter(n => n.attrs["aria-current"] === "true");
  assert.equal(current.length, 1, "one row is selected under «Nicht jetzt»");
  assert.match(textOf(current[0]), /Datenanalyst/, "the selected row is the old hit, not the first one");
  assert.equal(shown.title(), "Datenanalyst 80 %", "the detail shows the old hit");
  assert.equal(shown.document.activeElement, current[0], "focus is on the button of the row rendered last");
  // spread into this realm: the options object comes from the page's vm context, with its own Object prototype
  assert.deepEqual({ ...current[0].scrolled }, { block: "nearest" }, "the row is scrolled into view");
  const selectedRow = () => nodes({ children: shown.$("liste").children }).find(n => matches(n, 'button.hit[aria-current="true"]'));
  shown.hashChanged();
  await settle();
  assert.ok(shown.document.activeElement === selectedRow(), "focus on the row stays on the selected row through a later render (#537)");
  const sort = shown.$("sortierung");
  sort.focus();
  shown.hashChanged();
  await settle();
  assert.ok(shown.document.activeElement === sort, "focus moves only once after F: a later render leaves focus elsewhere where it is");
});

test("the old hit under «Nicht jetzt» shows H with the new ad", async () => {
  const shown = await inAll(async () => {
    const p = await page({ hash: "#nicht-jetzt" });
    const line = p.find(n => n.attrs?.class === "search__hint" && n.children.some(c => c && c.tag === "a"));
    return { text: textOf(line), href: line.children.find(c => c && c.tag === "a").attrs.href };
  });
  assert.deepEqual(shown, {
    de: { text: "Wieder ausgeschrieben am 26.10. Neues Inserat öffnen", href: NEW_LINK },
    fr: { text: "Republiée le 26.10. Ouvrir la nouvelle annonce", href: NEW_LINK },
    en: { text: "Advertised again on 26.10. Open the new ad", href: NEW_LINK },
  });
});

test("an apprenticeship's link says Lehrstelle", async () => {
  const shown = await page({ satz: "lehrstelle-du", hits: [{ ...OLD, art: "Lehrstelle" }, { ...NEW, art: "Lehrstelle" }] });
  assert.ok(shown.find(n => n.tag === "a" && textOf(n) === "Frühere Lehrstelle ansehen"));
});
