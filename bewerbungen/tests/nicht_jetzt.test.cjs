// «Nicht jetzt» beside «Passt nicht» (#483, G142, G143): a hit that fits, but not now, is set aside and stored as
// «archiviert». Every text of Stellen and Firmen about it word for word in de, fr and en, with the catalog in
// bewerbungen/sprachen/ as /uebersetzung.js hands it to the pages; the moves the page sends; the tabs and their counts.
// French puts a no-break space before «:» and inside « ». Invented data only.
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
const M = require("../seiten/merken-ab-note-logik.js");
const F = require("../seiten/firmen-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before «:» and inside « »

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

async function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return await check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = async check => ({ de: await check(), fr: await inLanguage("fr", check), en: await inLanguage("en", check) });
const tr = (de, frText, en) => ({ de, fr: fr(frText), en });

/** The tabs of a page in their order, each as its name, its label without the count and the state it counts. */
function tabs(page) {
  const html = fs.readFileSync(path.join(SEITEN, page), "utf8");
  return [...html.matchAll(/<a class="tabs__tab"[^>]*data-reiter="([^"]+)"[^>]*>([^<]*)(?:<span class="num" data-zahl="([^"]+)")?/g)]
    .map(([, name, label, counted]) => [name, label.trim(), counted || ""]);
}

const ORDER = [["neu", "Neu", "neu"], ["in-bewerbungen", "In Bewerbungen", "uebernommen"], ["nicht-jetzt", "Nicht jetzt", "archiviert"],
  ["verworfen", "Passt nicht", "verworfen"], ["firmen", "Firmen", ""]];

// ---------- the words ----------

test("the tab «Nicht jetzt» stands between In Bewerbungen and Passt nicht, on Stellen and on Firmen, and counts its hits", () => {
  assert.deepEqual(tabs("treffer.html"), ORDER);
  assert.deepEqual(tabs("firmen.html"), ORDER);
  const html = fs.readFileSync(path.join(SEITEN, "treffer.html"), "utf8");
  assert.match(html, /<a class="tabs__tab" href="#nicht-jetzt" data-reiter="nicht-jetzt" data-zustand="archiviert">/);
  assert.match(fs.readFileSync(path.join(SEITEN, "firmen.html"), "utf8"), /<a class="tabs__tab" href="\/treffer#nicht-jetzt" data-reiter="nicht-jetzt">/);
  assert.equal(logik.reiterAus("#nicht-jetzt"), "archiviert");
  assert.equal(logik.reiterName("archiviert"), "nicht-jetzt");
});

test("the button and the tab reuse the catalog's «Nicht jetzt»", async () => {
  assert.deepEqual(await inAll(() => texte.t("Nicht jetzt")), tr("Nicht jetzt", "Pas maintenant", "Not now"));
});

test("hint A says what «Nicht jetzt» does, the same for Sie and du, with Lehrstelle for apprenticeships", async () => {
  const hint = satz => inAll(() => texte.text("suche.nicht-jetzt-hinweis", satz));
  const job = tr("Nicht jetzt: Die Stelle passt, es geht aber gerade nicht. Wird sie neu ausgeschrieben, zeigt die App sie wieder.",
    "Pas maintenant~: l'offre convient, mais ce n'est pas le moment. Si elle est republiée, l'app la montre à nouveau.",
    "Not now: the job fits, but the timing does not. If it is advertised again, the app brings it back.");
  assert.deepEqual(await hint("stelle-sie"), job);
  assert.deepEqual(await hint("stelle-du"), job);
  assert.deepEqual(await hint("lehrstelle-du"), tr(
    "Nicht jetzt: Die Lehrstelle passt, es geht aber gerade nicht. Wird sie neu ausgeschrieben, zeigt die App sie wieder.",
    "Pas maintenant~: la place d'apprentissage convient, mais ce n'est pas le moment. Si elle est republiée, l'app la montre à nouveau.",
    "Not now: the apprenticeship fits, but the timing does not. If it is advertised again, the app brings it back."));
});

test("caption B says what the hits under «Nicht jetzt» are and how one comes back", async () => {
  const caption = satz => inAll(() => texte.text("suche.nicht-jetzt", satz));
  const jobs = tr("Stellen, die passen, für die es gerade nicht ging. Wird eine neu ausgeschrieben, steht sie wieder unter Neu.",
    "Des offres qui conviennent, mais pas au bon moment. Si l'une est republiée, elle revient dans Nouvelles.",
    "Jobs that fit, but not at the right time. If one is advertised again, it comes back under New.");
  assert.deepEqual(await caption("stelle-sie"), jobs);
  assert.deepEqual(await caption("stelle-du"), jobs);
  assert.deepEqual(await caption("lehrstelle-du"), tr(
    "Lehrstellen, die passen, für die es gerade nicht ging. Wird eine neu ausgeschrieben, steht sie wieder unter Neu.",
    "Des places d'apprentissage qui conviennent, mais pas au bon moment. Si l'une est republiée, elle revient dans Nouvelles.",
    "Apprenticeships that fit, but not at the right time. If one is advertised again, it comes back under New."));
});

test("the empty tab says there is nothing yet", async () => {
  assert.deepEqual(await inAll(() => anzeige.leer("archiviert", true, "")),
    { de: { titel: "Hier steht noch nichts.", text: "" }, fr: { titel: "Rien ici pour l'instant.", text: "" },
      en: { titel: "Nothing here yet.", text: "" } });
});

test("saving all from a grade leaves the hits under «Nicht jetzt» and «Passt nicht» as they are", async () => {
  assert.deepEqual(await inAll(() => M.bestaetigung({ anzahl: 1, note: 4.5, treffer: [] }).nachsatz), tr(
    "Treffer ohne Note und solche, die schon gemerkt sind oder unter «Nicht jetzt» oder «Passt nicht» stehen, bleiben, wie sie sind.",
    "Les résultats sans note et ceux déjà mis de côté ou dans «~Pas maintenant~» ou «~Ne convient pas~» restent tels quels.",
    "Unrated results and those already saved or under “Not now” or “Does not fit” stay as they are."));
});

test("a company whose hits are all set aside says «nicht jetzt» on Firmen, a mix the plain count", async () => {
  const one = [{ zustand: "archiviert" }];
  const two = [{ zustand: "archiviert" }, { zustand: "archiviert" }];
  assert.deepEqual(await inAll(() => F.trefferText(one)), tr("1 Treffer, nicht jetzt", "1 résultat, pas maintenant", "1 result, not now"));
  assert.deepEqual(await inAll(() => F.trefferText(two)), tr("2 Treffer, nicht jetzt", "2 résultats, pas maintenant", "2 results, not now"));
  const mix = [{ zustand: "archiviert" }, { zustand: "verworfen" }];
  assert.deepEqual(await inAll(() => F.trefferText(mix)), tr("2 Treffer", "2 résultats", "2 results"));
  assert.deepEqual(await inAll(() => F.trefferText([{ zustand: "verworfen" }])),
    tr("1 Treffer, passt nicht", "1 résultat, ne convient pas", "1 result, does not fit"), "all under «Passt nicht» stays");
});

// ---------- treffer.js: the page itself, with a stand-in app ----------

const CODE = fs.readFileSync(path.join(SEITEN, "treffer.js"), "utf8");
const HIT = { id: "h1", stelle: "Datenanalyst", firma: "Muster AG", portal: "jobs.ch", link: "https://www.jobs.ch/x", zustand: "neu",
  gefunden_am: "2026-11-01", alter_tage: 1, bewertung: { note: 4.5, zusammenfassung: "Passt gut.", passt: [], haken: [] } };

function element(tag = "div", attrs = {}, children = []) {
  const handlers = {};
  return {
    tag, attrs, children, hidden: false, disabled: false, textContent: "", value: "", dataset: {}, attributes: {},
    addEventListener(type, handler) { handlers[type] = handler; },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    replaceChildren(...items) { this.children = items; },
    prepend(...items) { this.children = [...items, ...this.children]; }, before() {}, after() {},
    scrollIntoView() {}, focus() {}, showModal() {}, close() {},
    getBoundingClientRect: () => ({ top: 0, bottom: 0 }),  // no layout: the detail counts as beside the list (#586)
    classList: { toggle() {}, add() {}, remove() {} },
  };
}

const textOf = node => (node && typeof node === "object"
  ? (node.children || []).flat().map(textOf).join("") || node.textContent || "" : String(node ?? ""));
const nodes = node => (node && typeof node === "object" ? [node, ...(node.children || []).flat().flatMap(nodes)] : []);
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };

/** The page Stellen in the language set at the time; `sent` records each POST, `said` each status message. */
async function page({ hits = [HIT], art = "stelle", satz = "stelle-sie", hash = "#neu" } = {}) {
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const selected = new Map();
  for (const id of ["lauf-box", "bewerten-box"]) $(id).hidden = true;
  const said = [];
  const sent = [];
  let stored = structuredClone(hits);
  const document = {
    title: "", getElementById: $, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {},
    querySelector: selector => { if (!selected.has(selector)) selected.set(selector, element()); return selected.get(selector); },
    documentElement: { dataset: { bewerbungsbegleiterErweiterung: "1" } },
  };
  const window = {
    App: {
      holen: async pfad => {
        if (pfad === "/api/suche/liste") {
          return { treffer: structuredClone(stored), einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" },
            paket: 10, grenze: 30, art, portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {},
            letzte_suche: null, region: null, sperrgrund: "", zeitraum: {} };
        }
        if (pfad === "/api/firmen") return { firmen: [], heute: "2026-11-02" };
        if (pfad === "/api/suche/alle-pruefen") throw new Error("Nicht erreichbar.");
        if (pfad === "/api/angaben/offen") return { offen: false };
        throw new Error(`unexpected ${pfad}`);
      },
      senden: async (pfad, body, query) => {
        sent.push(JSON.parse(JSON.stringify([pfad, body, query])));  // out of the page's realm, so deepEqual compares values
        const target = body.zurueck ? "neu" : body.nach || "verworfen";
        stored = stored.map(hit => (hit.id === query.id ? { ...hit, zustand: target } : hit));
        return stored.find(hit => hit.id === query.id);
      },
      el: (tag, attrs, ...children) => element(tag, attrs || {}, children),
      status() {}, datum: String, beobachten() {}, textsatz: async () => satz,
    },
    TrefferLogik: logik, SuchlaufLogik: L, SucheAnzeige: anzeige, DotLine, Texte: texte, SidebarLogic: sidebarLogic,
    TrefferZurListe: require("../seiten/treffer-zur-liste.js"),
    Meldungen: { zeige: (where, inhalt) => { const text = textOf({ children: [inhalt].flat() }); if (text) said.push(text); }, leere() {},
      listenZeile: (doc, inhalt) => element("li", {}, [inhalt]) },
    FirmenLogik: { nachTreffer: () => new Map() }, TrefferFirma: { zeile: () => null, marke: () => null },
    WiederLogik: require("../seiten/wieder-logik.js"), EntschiedenLogik: require("../seiten/entschieden-logik.js"),
    TrefferWieder: { zeile: () => null, zurueckgestellt: () => null, fokus() {}, vermittler: () => null, marke: () => "", gleicheInserate: () => null },
    HakenAusschluss: { liste: () => null },
    SuchbegriffeStart: { zeige() {}, ids: () => null }, Sidebar: { currency: Promise.resolve("CHF") },
    addEventListener() {}, postMessage() {}, matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),  // #600: side by side, never --search-stacked
  };
  const location = { origin: "http://127.0.0.1:1", hash, pathname: "/treffer", search: "", href: "" };
  vm.runInNewContext(CODE, {
    window, document, URLSearchParams, console, CustomEvent: class { constructor(type) { this.type = type; } },
    // only the words of the line after a decision (#573) come, at once; no other timer runs
    location, history: { replaceState() {} }, setTimeout: (callback, ms) => (ms === logik.DECISION_WORDS_MS ? callback() : 0),
    clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  });
  await settle();
  const decision = () => nodes({ children: $("detail").children }).find(n => n.attrs?.class === "decision");
  const buttons = () => nodes(decision()).filter(n => ["button", "a"].includes(n.tag));
  return {
    $, said, sent,
    decision,
    labels: () => buttons().map(textOf),
    classes: () => buttons().map(b => b.attrs.class),
    hints: () => nodes(decision()).filter(n => n.attrs?.class === "search__hint").map(textOf),
    click: async label => {
      const button = buttons().find(b => textOf(b) === label);
      assert.ok(button, `no button ${label}`);
      await button.attrs.onclick();
      await settle();
    },
    count: state => selected.get(`[data-zahl=${state}]`)?.textContent,
    row: () => textOf({ children: $("liste").children }),
  };
}

const HINT_A = "Nicht jetzt: Die Stelle passt, es geht aber gerade nicht. Wird sie neu ausgeschrieben, zeigt die App sie wieder.";

test("a new hit has the decision row in its order, the two ways aside in one style, and hint A under it", async () => {
  const shown = await inAll(async () => {
    const p = await page();
    return { labels: p.labels(), classes: p.classes(), hints: p.hints() };
  });
  assert.deepEqual(shown.de.labels, ["Bewerbung vorbereiten", "Merken", "Nicht jetzt", "Passt nicht"]);
  assert.deepEqual(shown.fr.labels, ["Préparer la candidature", "Mettre de côté", "Pas maintenant", "Ne convient pas"]);
  assert.deepEqual(shown.en.labels, ["Prepare application", "Save", "Not now", "Does not fit"]);
  assert.deepEqual(shown.de.classes, ["btn btn--primary", "btn", "btn", "btn"]);
  assert.deepEqual(shown.de.hints, [HINT_A]);
  assert.deepEqual(shown.fr.hints, [fr("Pas maintenant~: l'offre convient, mais ce n'est pas le moment. Si elle est republiée, l'app la montre à nouveau.")]);
  assert.deepEqual(shown.en.hints, ["Not now: the job fits, but the timing does not. If it is advertised again, the app brings it back."]);
  const apprenticeship = await page({ art: "lehrstelle", satz: "lehrstelle-du" });
  assert.deepEqual(apprenticeship.hints(), [HINT_A.replace("Die Stelle", "Die Lehrstelle")]);
});

test("«Nicht jetzt» moves a new hit at once, the line says so (#573), and the tab counts follow", async () => {
  const shown = await page();
  assert.deepEqual([shown.count("neu"), shown.count("archiviert"), shown.count("verworfen")], ["1", "0", "0"]);
  await shown.click("Nicht jetzt");
  assert.deepEqual(shown.sent, [["/api/suche/verwerfen", { nach: "archiviert" }, { id: "h1" }]]);
  assert.deepEqual(shown.said, ["«Datenanalyst, Muster AG» steht jetzt unter «Nicht jetzt»."], "only the line of #573");
  assert.deepEqual([shown.count("neu"), shown.count("archiviert"), shown.count("verworfen")], ["0", "1", "0"]);
  assert.doesNotMatch(shown.row(), /Datenanalyst/, "the hit left the tab Neu");
});

test("«Passt nicht» on a new hit moves it to «Passt nicht»", async () => {
  const shown = await page();
  await shown.click("Passt nicht");
  assert.deepEqual(shown.sent, [["/api/suche/verwerfen", { nach: "verworfen" }, { id: "h1" }]]);
  assert.deepEqual([shown.count("neu"), shown.count("archiviert"), shown.count("verworfen")], ["0", "0", "1"]);
});

test("a hit under «Nicht jetzt» offers Zurückholen and Passt nicht, with caption B and no hint", async () => {
  const shown = await page({ hits: [{ ...HIT, zustand: "archiviert" }], hash: "#nicht-jetzt" });
  assert.match(shown.row(), /Datenanalyst/);
  assert.deepEqual(shown.labels(), ["Zurückholen", "Passt nicht"]);
  assert.deepEqual(shown.hints(), []);
  assert.equal(shown.$("reiter-erklaerung-nicht-jetzt").hidden, false, "caption B shows");
  assert.equal(shown.$("reiter-erklaerung-passt-nicht").hidden, true);
  await shown.click("Passt nicht");
  assert.deepEqual(shown.sent.at(-1), ["/api/suche/verwerfen", { nach: "verworfen" }, { id: "h1" }]);
  assert.deepEqual([shown.count("archiviert"), shown.count("verworfen")], ["0", "1"]);
  const back = await page({ hits: [{ ...HIT, zustand: "archiviert" }], hash: "#nicht-jetzt" });
  await back.click("Zurückholen");
  assert.deepEqual(back.sent, [["/api/suche/verwerfen", { nach: "neu" }, { id: "h1" }]]);
  assert.deepEqual([back.count("neu"), back.count("archiviert")], ["1", "0"]);
});

test("a hit under «Passt nicht» offers Zurückholen and Nicht jetzt, with hint A", async () => {
  const shown = await page({ hits: [{ ...HIT, zustand: "verworfen" }], hash: "#verworfen" });
  assert.deepEqual(shown.labels(), ["Zurückholen", "Nicht jetzt"]);
  assert.deepEqual(shown.hints(), [HINT_A]);
  await shown.click("Nicht jetzt");
  assert.deepEqual(shown.sent, [["/api/suche/verwerfen", { nach: "archiviert" }, { id: "h1" }]]);
  assert.deepEqual(shown.said, ["«Datenanalyst, Muster AG» steht jetzt unter «Nicht jetzt»."], "only the line of #573");
  assert.deepEqual([shown.count("archiviert"), shown.count("verworfen")], ["1", "0"]);
  const back = await page({ hits: [{ ...HIT, zustand: "verworfen" }], hash: "#verworfen" });
  await back.click("Zurückholen");
  assert.deepEqual(back.sent, [["/api/suche/verwerfen", { nach: "neu" }, { id: "h1" }]]);
});

test("caption B shows under «Nicht jetzt» even when the tab is empty, and only there", async () => {
  const empty = await page({ hits: [], hash: "#nicht-jetzt" });
  assert.equal(empty.$("reiter-erklaerung-nicht-jetzt").hidden, false);
  assert.equal(empty.$("leer-titel").textContent, "Hier steht noch nichts.");
  for (const hash of ["#neu", "#in-bewerbungen", "#verworfen"]) {
    assert.equal((await page({ hash })).$("reiter-erklaerung-nicht-jetzt").hidden, true, hash);
  }
  const html = fs.readFileSync(path.join(SEITEN, "treffer.html"), "utf8");
  assert.match(html, /<p id="reiter-erklaerung-nicht-jetzt" class="search__caption" data-text="suche.nicht-jetzt" hidden>Stellen, die passen, für die es gerade nicht ging\. Wird eine neu ausgeschrieben, steht sie wieder unter Neu\.<\/p>/);
});

// ---------- stellen-reiter.js: the tabs on Firmen ----------

test("the tabs on Firmen count the hits under «Nicht jetzt» too", async () => {
  const counts = new Map();
  const tabs = { dataset: { zaehlen: "ja" }, querySelector: selector => { if (!counts.has(selector)) counts.set(selector, { textContent: "" }); return counts.get(selector); } };
  const hits = [{ zustand: "neu" }, { zustand: "archiviert" }, { zustand: "archiviert" }, { zustand: "verworfen" }];
  const window = { App: { holen: async () => ({ treffer: hits }) }, TrefferLogik: logik };
  vm.runInNewContext(fs.readFileSync(path.join(SEITEN, "stellen-reiter.js"), "utf8"),
    { window, document: { getElementById: () => tabs, addEventListener() {} } });
  await settle();
  assert.deepEqual(Object.fromEntries([...counts].map(([selector, node]) => [selector, node.textContent])), {
    '[data-zahl="neu"]': "1", '[data-zahl="uebernommen"]': "0", '[data-zahl="archiviert"]': "2", '[data-zahl="verworfen"]': "1" });
});
