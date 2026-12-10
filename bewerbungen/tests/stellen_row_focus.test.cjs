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

// narrow: the width where list and detail stack and choosing a hit scrolls the page to the detail (stil.css, 900 px)
// reducedMotion: the person asked the system for less motion
async function page({ narrow = false, reducedMotion = false } = {}) {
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
    matchMedia: query => ({ matches: (narrow && query === "(max-width: 900px)") || (reducedMotion && query === "(prefers-reduced-motion: reduce)") }),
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
    detailTitle: () => document.getElementById("detail-titel"),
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

// #572 (WCAG 2.4.7, 2.4.11): where list and detail stack, choosing a hit scrolls the page to the detail, so focus
// follows to the detail's heading; above that width it stays on the row as #537 defines.
test("at a narrow width, choosing a hit moves focus to the heading of its detail", async () => {
  const shown = await page({ narrow: true });
  shown.rows()[1].focus();
  shown.rows()[1].click();
  await settle();
  const title = shown.detailTitle();
  assert.match(title.textContent, /Data Engineer/, "the detail shows the chosen hit");
  assert.equal(title.getAttribute("tabindex"), "-1", "the heading takes focus from the script, not from Tab");
  assert.ok(shown.document.activeElement === title, "focus is on the heading of the detail the page scrolled to");
});

test("at a wide width, choosing a hit leaves focus on its row, not on the detail", async () => {
  const shown = await page({ narrow: false });
  shown.rows()[2].focus();
  shown.rows()[2].click();
  await settle();
  assert.match(shown.detailTitle().textContent, /BI-Entwicklerin/);
  assert.ok(shown.document.activeElement === shown.selected(), "focus is on the selected row button");
});

test("at a narrow width, a row chosen by a click that did not focus it still moves focus to the heading", async () => {
  const shown = await page({ narrow: true });
  shown.rows()[2].click();
  await settle();
  assert.ok(shown.document.activeElement === shown.detailTitle(), "focus is on the heading of the chosen hit");
  assert.match(shown.detailTitle().textContent, /BI-Entwicklerin/);
});

test("the page scrolls to the detail smoothly, and at once when the person asked for less motion", async () => {
  for (const reducedMotion of [false, true]) {
    const shown = await page({ narrow: true, reducedMotion });
    const scrolls = [];
    shown.document.getElementById("detail").scrollIntoView = options => scrolls.push(options);
    shown.rows()[1].click();
    await settle();
    assert.deepEqual(scrolls.map(options => options.behavior), [reducedMotion ? "auto" : "smooth"], `reduced motion: ${reducedMotion}`);
  }
});

test("a render of the same hit while focus is on its heading puts focus on the new heading", async () => {
  const shown = await page({ narrow: true });
  shown.rows()[1].click();
  await settle();
  const old = shown.detailTitle();
  assert.ok(shown.document.activeElement === old);
  await shown.hashChanged();
  assert.ok(shown.detailTitle() !== old, "the render made a new heading");
  assert.ok(shown.document.activeElement === shown.detailTitle(), "focus is on the new heading of the same hit");
  assert.match(shown.detailTitle().textContent, /Data Engineer/);
});

test("a render while focus is inside the detail puts focus on the heading, at any width", async () => {
  const shown = await page({ narrow: false });
  shown.rows()[1].click();
  await settle();
  const link = shown.document.getElementById("detail").querySelector("a");
  link.focus();
  await shown.hashChanged();
  assert.ok(!link.isConnected, "the render replaced the link");
  assert.ok(shown.document.activeElement === shown.detailTitle(), "focus is on the heading, not on the page");
});

test("a render that leaves no detail puts focus from the detail on the active tab, never on the page", async () => {
  const shown = await page({ narrow: true });
  const tab = shown.document.createElement("a");
  tab.className = "tabs__tab";
  tab.dataset.zustand = "archiviert";
  // the page marks the active tab through "#reiter [data-zustand]", a descendant selector the stand-in does not have
  tab.setAttribute("aria-current", "page");
  shown.document.getElementById("reiter").append(tab);
  shown.rows()[1].click();
  await settle();
  shown.location.hash = "#nicht-jetzt";  // no hit is set aside, so the tab has no rows and no detail
  await shown.hashChanged();
  assert.equal(shown.rows().length, 0, "no rows under «Nicht jetzt»");
  assert.ok(shown.document.activeElement === tab, "focus is on the tab of the list now shown");
});

test("at a narrow width, a render while focus is elsewhere leaves focus there", async () => {
  const shown = await page({ narrow: true });
  shown.rows()[1].click();
  await settle();
  const sort = shown.document.getElementById("sortierung");
  sort.focus();
  await shown.hashChanged();
  assert.ok(shown.document.activeElement === sort, "the render does not pull focus to the detail");
});
