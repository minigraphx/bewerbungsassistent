// Stellen keeps the keyboard on the list (#537, WCAG 2.4.3): choosing a hit re-renders the list, so the row that was
// clicked is gone. Focus goes to the row of the chosen hit (button.hit[aria-current="true"]) and stays on that row
// through later renders, such as the one after a change of the address. treffer.js runs on the stand-in DOM of
// fake_dom.cjs with a stand-in app; in the browser Enter or Space on a row button is the same click. Invented data only.
// Elements are compared with === in assert.ok: a failing assert.equal would print the whole stand-in page.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SELECTED = 'button.hit[aria-current="true"]';

const hit = (id, stelle, firma) => ({ id, stelle, firma, ort: "Bern", portal: "jobs.ch", zustand: "neu", gefunden_am: "2026-10-26",
  link: `https://www.jobs.ch/de/stellenangebote/detail/${id}/` });
const HITS = [hit("beispiel-a", "Datenanalystin", "Beispiel Versicherung AG"), hit("muster-b", "Data Engineer", "Muster Logistik AG"),
  hit("exempel-c", "BI-Entwicklerin", "Exempel Bank AG")];

async function page() {
  const document = createDocument();
  document.documentElement.dataset.bewerbungsbegleiterErweiterung = "1";
  for (const state of ["neu", "uebernommen", "archiviert", "verworfen"]) {
    const count = document.createElement("span");
    count.setAttribute("data-zahl", state);
    document.body.append(count);
  }
  const listeners = {};
  const frames = [];
  const window = {
    App: {
      holen: async pfad => {
        if (pfad === "/api/suche/liste") {
          return { treffer: structuredClone(HITS), einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" },
            paket: 10, grenze: 30, art: "stelle", portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {},
            letzte_suche: null, region: null, sperrgrund: "", zeitraum: {}, heute: "2026-10-26" };
        }
        if (pfad === "/api/firmen") return { firmen: [], heute: "2026-10-26" };
        throw new Error(`not reached in this test: ${pfad}`);
      },
      senden: async () => { throw new Error("nothing is sent"); },
      el: elOf(document), status() {}, datum: String, beobachten() {}, textsatz: async () => "stelle-sie",
    },
    TrefferLogik: require("../seiten/treffer-logik.js"), SuchlaufLogik: require("../seiten/suchlauf-logik.js"),
    SucheAnzeige: require("../seiten/suche-anzeige.js"), DotLine: require("../seiten/dot-line.js"), Texte: require("../seiten/texte.js"),
    SidebarLogic: require("../seiten/sidebar-logic.js"), WiederLogik: require("../seiten/wieder-logik.js"),
    EntschiedenLogik: require("../seiten/entschieden-logik.js"),
    Meldungen: { zeige() {}, leere() {}, listenZeile: () => document.createElement("li") },
    FirmenLogik: { nachTreffer: () => new Map() }, TrefferFirma: { zeile: () => null, marke: () => null },
    HakenAusschluss: { liste: () => null }, SuchbegriffeStart: { zeige() {}, ids: () => null }, Sidebar: { currency: Promise.resolve("CHF") },
    addEventListener: (type, handler) => { (listeners[type] ||= []).push(handler); }, postMessage() {},
    matchMedia: () => ({ matches: false }),
  };
  const location = { origin: "http://127.0.0.1:1", hash: "#neu", pathname: "/treffer", search: "", href: "" };
  const context = vm.createContext({
    window, document, location, URLSearchParams, console, CustomEvent: class { constructor(type) { this.type = type; } },
    history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: callback => frames.push(callback),
  });
  for (const file of ["treffer-wieder.js", "treffer.js"]) vm.runInContext(fs.readFileSync(path.join(SEITEN, file), "utf8"), context);
  await settle();
  const liste = document.getElementById("liste");
  return {
    document, location,
    rows: () => liste.querySelectorAll("button.hit"),
    selected: () => liste.querySelector(SELECTED),
    // what the browser does when the address changes: every hashchange handler, then the next frame
    hashChanged: async () => {
      for (const handler of listeners.hashchange || []) handler({ type: "hashchange" });
      for (const callback of frames.splice(0)) callback(0);
      await settle();
    },
  };
}

test("clicking a row leaves focus on the row of the chosen hit, which the list just rendered", async () => {
  const shown = await page();
  const before = shown.rows();
  assert.equal(before.length, 3, "three hits under Neu");
  before[1].focus();
  before[1].click();
  await settle();
  const selected = shown.selected();
  assert.match(selected.textContent, /Data Engineer/, "the second hit is chosen");
  assert.ok(shown.document.activeElement === selected, "focus is on the selected row button");
  assert.ok(selected.isConnected, "the focused row is on the page, not the one the render removed");
});

test("a row chosen by a click that did not focus it (as Safari does with the mouse) still gets focus", async () => {
  const shown = await page();
  shown.rows()[2].click();
  await settle();
  assert.match(shown.selected().textContent, /BI-Entwicklerin/);
  assert.ok(shown.document.activeElement === shown.selected(), "focus is on the selected row button");
});

test("after a hashchange render, focus that was on the selected row is on the selected row again", async () => {
  const shown = await page();
  shown.rows()[1].click();
  await settle();
  const old = shown.selected();
  await shown.hashChanged();
  assert.ok(shown.selected() !== old, "the render made new rows");
  assert.ok(shown.document.activeElement === shown.selected(), "focus followed to the new row of the same hit");
  assert.match(shown.selected().textContent, /Data Engineer/);
});

test("a render while focus is elsewhere on the page leaves focus where it is", async () => {
  const shown = await page();
  const sort = shown.document.getElementById("sortierung");
  sort.focus();
  await shown.hashChanged();
  assert.ok(shown.document.activeElement === sort, "the list does not take focus from the sort");
});

test("after a tab change by its link, focus stays on the tab", async () => {
  const shown = await page();
  shown.rows()[1].click();
  await settle();
  const tab = shown.document.createElement("a");
  tab.className = "tabs__tab";
  shown.document.body.append(tab);
  tab.focus();
  shown.location.hash = "#nicht-jetzt";
  await shown.hashChanged();
  assert.ok(shown.document.activeElement === tab, "the tab keeps focus, the list of the new tab does not take it");
});
