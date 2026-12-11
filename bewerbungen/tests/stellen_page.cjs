// The page Stellen (treffer.js) on the stand-in DOM of fake_dom.cjs with a stand-in app, for tests of focus and
// announcements (#537, #572, #573). Not a test file itself. Invented data only.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SELECTED = 'button.hit[aria-current="true"]';
const NARROW = "(max-width: 900px)";
const LESS_MOTION = "(prefers-reduced-motion: reduce)";

const hit = (id, stelle, firma) => ({ id, stelle, firma, ort: "Bern", portal: "jobs.ch", zustand: "neu", gefunden_am: "2026-10-26",
  link: `https://www.jobs.ch/de/stellenangebote/detail/${id}/` });
const HITS = [hit("beispiel-a", "Datenanalystin", "Beispiel Versicherung AG"), hit("muster-b", "Data Engineer", "Muster Logistik AG"),
  hit("exempel-c", "BI-Entwicklerin", "Exempel Bank AG")];

const UNDO = "/api/suche/entscheid/rueckgaengig";
const TAKE_OVER = "/api/suche/uebernehmen";

/** What the server answers to a move: the hit in its new state, as /api/suche/verwerfen and /uebernehmen do. */
function moved(stored, pfad, body, query) {
  const target = pfad === "/api/suche/uebernehmen" ? "uebernommen" : body.nach;
  const next = stored.map(one => (one.id === query.id
    ? { ...one, zustand: target, ...(target === "uebernommen" ? { bewerbung_id: `b-${one.id}`, stand: "Gemerkt" } : {}) } : one));
  return { stored: next, answer: next.find(one => one.id === query.id) };
}

/**
 * narrow: the width where list and detail stack (stil.css, 900 px); reducedMotion: the person asked for less motion.
 * detailRect: where the detail stands against the list's column, which starts at 0 (#586); hash: the tab to open.
 * `said` records every status message with the element it went to.
 */
async function page({ narrow = false, reducedMotion = false, hits = HITS, hold = false, detailRect = null, hash = "#neu",
  ki = undefined, satz = "stelle-sie", art = "stelle" } = {}) {
  const document = createDocument();
  if (detailRect) document.getElementById("detail").rect = detailRect;
  document.documentElement.dataset.bewerbungsbegleiterErweiterung = "1";
  for (const state of ["neu", "uebernommen", "archiviert", "verworfen"]) {
    const count = document.createElement("span");
    count.setAttribute("data-zahl", state);
    document.body.append(count);
  }
  const listeners = {};
  const frames = [];
  const said = [];
  const sent = [];
  const timers = [];
  let stored = structuredClone(hits);
  // hold: each answer of the server waits until the test calls release()
  const waiting = [];
  const release = async () => { for (const resolve of waiting.splice(0)) resolve(); await settle(); };
  // #588: what «Rückgängig» gets back: the hit as it was (default), `changed` for an application no longer untouched,
  // or an error with its status, as App.senden throws it
  const decisions = new Map();
  let undoOutcome = "restore";
  function undone(token) {
    if (undoOutcome instanceof Error) throw undoOutcome;
    if (undoOutcome === "changed") return { geaendert: true };
    const { before, removed } = decisions.get(token);
    stored = stored.map(one => (one.id === before.id ? before : one));
    return { treffer: structuredClone(before), bewerbung_entfernt: removed };
  }
  const failure = (status, message) => Object.assign(new Error(message), { status });
  // #599: every GET the page asks for, and each time it asks for the hint on search terms
  const asked = [];
  const termHints = [];
  const window = {
    App: {
      holen: async pfad => {
        asked.push(pfad);
        if (pfad === "/api/ki/status" && ki !== undefined) return structuredClone(ki);
        if (pfad === "/api/suche/liste") {
          return { treffer: structuredClone(stored), einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" },
            paket: 10, grenze: 30, art, portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {},
            letzte_suche: null, region: null, sperrgrund: "", zeitraum: {}, heute: "2026-10-26" };
        }
        if (pfad === "/api/firmen") return { firmen: [], heute: "2026-10-26" };
        throw new Error(`not reached in this test: ${pfad}`);
      },
      senden: async (pfad, body, query) => {
        sent.push([pfad, body, query]);
        if (hold) await new Promise(resolve => waiting.push(resolve));
        if (pfad === UNDO) return undone(body.token);
        const before = stored.find(one => one.id === query.id);
        const result = moved(stored, pfad, body, query);
        stored = result.stored;
        // #588: each decision's answer carries the token of its «Rückgängig», as routes_decision_undo gives it
        const token = `entscheid-${decisions.size + 1}`;
        decisions.set(token, { before: structuredClone(before), removed: pfad === TAKE_OVER });
        return { ...structuredClone(result.answer), rueckgaengig: token };
      },
      el: elOf(document), status() {}, datum: String, beobachten() {}, textsatz: async () => satz,
    },
    TrefferLogik: require("../seiten/treffer-logik.js"), TrefferRueckgaengig: require("../seiten/treffer-rueckgaengig.js"),
    TrefferZurListe: require("../seiten/treffer-zur-liste.js"),
    SuchlaufLogik: require("../seiten/suchlauf-logik.js"),
    SucheAnzeige: require("../seiten/suche-anzeige.js"), DotLine: require("../seiten/dot-line.js"), Texte: require("../seiten/texte.js"),
    SidebarLogic: require("../seiten/sidebar-logic.js"), WiederLogik: require("../seiten/wieder-logik.js"),
    EntschiedenLogik: require("../seiten/entschieden-logik.js"),
    Meldungen: {
      zeige(element, inhalt, stufe = "", optionen = {}) {
        element.replaceChildren(...[inhalt].flat().filter(part => part !== null && part !== undefined && part !== ""));
        if (element.textContent) said.push({ element, text: element.textContent, stufe, bleiben: Boolean(optionen.bleiben),
          closable: optionen.schliessbar !== false });
      },
      leere(element) { element.replaceChildren(); },
      listenZeile: () => document.createElement("li"),
    },
    FirmenLogik: { nachTreffer: () => new Map() }, TrefferFirma: { zeile: () => null, marke: () => null },
    HakenAusschluss: { liste: () => null },
    SuchbegriffeStart: { zeige: kind => termHints.push(kind), ids: () => null }, Sidebar: { currency: Promise.resolve("CHF") },
    addEventListener: (type, handler) => { (listeners[type] ||= []).push(handler); }, postMessage() {},
    matchMedia: query => ({ matches: (narrow && query === NARROW) || (reducedMotion && query === LESS_MOTION) }),
  };
  const location = { origin: "http://127.0.0.1:1", hash, pathname: "/treffer", search: "", href: "" };
  const context = vm.createContext({
    window, document, location, URLSearchParams, console, CustomEvent: class { constructor(type) { this.type = type; } },
    // a timer runs only when the test says: the words of the line after a decision come with wordsCome()
    history: { replaceState() {} }, setTimeout: (callback, ms) => timers.push({ callback, ms }), clearTimeout() {},
    setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: callback => frames.push(callback),
  });
  // with `ki` the page gets the scripts for switched-off AI features (#599) and that answer to GET /api/ki/status
  const aiScripts = ki === undefined ? [] : ["ki-verwenden-logik.js", "ki-funktion-aus-logik.js", "ki-funktion-aus.js"];
  for (const file of [...aiScripts, "treffer-wieder.js", "treffer.js"]) {
    vm.runInContext(fs.readFileSync(path.join(SEITEN, file), "utf8"), context);
  }
  await settle();
  const liste = document.getElementById("liste");
  const detail = document.getElementById("detail");
  return {
    document, location, said, sent, release, asked, termHints,
    /** #588: «Rückgängig» from now on answers so: "restore", "changed", or failure(status, message). */
    undoAnswers: outcome => { undoOutcome = outcome; },
    failure,
    /** The hit as the stand-in app stores it now. */
    storedHit: id => structuredClone(stored.find(one => one.id === id)),
    /** The moment after a decision when its line gets its words (TrefferLogik.DECISION_WORDS_MS). */
    wordsCome: async () => {
      const due = timers.filter(timer => timer.ms === window.TrefferLogik.DECISION_WORDS_MS);
      timers.splice(0, timers.length, ...timers.filter(timer => !due.includes(timer)));
      for (const timer of due) timer.callback();
      await settle();
    },
    rows: () => liste.querySelectorAll("button.hit"),
    selected: () => liste.querySelector(SELECTED),
    detailTitle: () => document.getElementById("detail-titel"),
    /** The button of the detail's decision with this label. */
    decisionButton: label => detail.querySelectorAll("button").find(button => button.textContent === label) || null,
    // what the browser does when the address changes: every hashchange handler, then the next frame
    /** What the browser does when the window changes size: every resize handler (#586). */
    resized: async () => {
      for (const handler of listeners.resize || []) handler({ type: "resize" });
      await settle();
    },
    hashChanged: async () => {
      for (const handler of listeners.hashchange || []) handler({ type: "hashchange" });
      for (const callback of frames.splice(0)) callback(0);
      await settle();
    },
  };
}

module.exports = { HITS, SELECTED, hit, page };
