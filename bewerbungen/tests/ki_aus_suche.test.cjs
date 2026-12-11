// Suche einstellen without a switched-off AI feature (G134, #599): «Suche verbessern» off puts its line at «Was
// suchen» and takes «Suchbegriffe prüfen lassen» and «Gründe» away without a line of their own; «Weitere Seiten» off
// says so at its block; under «Aus» one line near the top. The page's scripts run on the stand-in DOM of fake_dom.cjs.
// Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runPage } = require("./ki_aus_page.cjs");
const DotLine = require("../seiten/dot-line.js");
const { aiState, inLanguage, LINK, spotText, pageText, LANGUAGES, SETS } = require("./ki_aus_cases.cjs");

const SCRIPTS = ["treffer-logik.js", "suchbegriffe-logik.js", "beruf-vorschlag.js", "ki-ausschluesse-logik.js",
  "ki-ausschluesse.js", "weitere-seiten.js", "suche-einstellen.js"];
const ESTIMATE = "/api/suchbegriffe/schaetzung";
const REASONS = "/api/suche/ki-ausschluesse";
const SITES = "/api/suche/weitere-seiten";
const AI_REQUESTS = [ESTIMATE, REASONS];

function routes(art) {
  return {
    "/api/suche/liste": { art, einstellungen: { auto_bewerten: false, zuschauen: false }, grenze: 50, portale: [],
      gesuchte_berufe: ["Datenanalyst"], gesuchte_schluessel: ["datenanalyst"] },
    "/api/suche/rahmen": { pensum: "", ausschluss: [], titel_ausschluss: [], titel_positiv: [] },
    "/api/firmen/ausgeschlossen": { firmen: [] },
    [ESTIMATE]: { verfuegbar: true, anzahl: 1, kosten: 0.02, waehrung: "CHF", minuten: 1 },
    [REASONS]: { anzahl: 5, mindestens: 3, kosten: 0.01, waehrung: "CHF" },
    [SITES]: { eigener_schluessel: true, max_seiten: 5, seiten: [] },
    "/api/suche/ertrag": { begriffe: [] },
  };
}

const STUBS = {
  DotLine,
  SucheAnzeige: { regionText: () => "", nischenText: () => "", nischenSchalter: () => false, nischenHinweis: () => "",
    zusammenfassung: () => [] },
  SucheRahmen: { zeige: () => {} },
  SucheErtrag: { zeige: () => {} },
  TitelfilterBeispiele: { begriffe: () => {}, beispiele: () => {} },
  Suchliste: { zeige: () => {}, portale: () => {}, pflicht: () => {}, gruppe: () => {} },
  PortalWahl: { zeige: () => {} },
  NichtGesucht: { zeige: () => {} },
  DoppeltGesucht: { lade: () => {} },
  OrteHinweise: { lade: () => {} },
  Einwilligung: { zeile: () => {} },
};

const open = (ki, { satz = "stelle-sie", art = "stelle" } = {}) =>
  runPage(SCRIPTS, { ki, satz, routes: routes(art), window: STUBS });

test("with every feature on, the page asks for the estimate and the reasons and shows all three", async () => {
  const page = await open(aiState("an"));
  for (const route of [...AI_REQUESTS, SITES]) assert.ok(page.asked.includes(route), route);
  assert.equal(page.$("vorschlag").hidden, false);
  assert.equal(page.$("pruefen-block").hidden, false);
  assert.equal(page.$("ki-aus-suche").hidden, true);
  assert.equal(page.$("ki-aus-seite").hidden, true);
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    test(`with «Suche verbessern» off its line stands at «Was suchen» and the AI buttons are gone (${language}, ${satz})`,
      () => inLanguage(language, async () => {
        const page = await open(aiState("benutzerdefiniert", ["suche"]), { satz });
        const slot = page.$("ki-aus-suche");
        assert.equal(slot.hidden, false);
        assert.equal(slot.textContent, `${spotText(language, "suche")} ${LINK[language]}`);
        assert.equal(slot.querySelector("a").getAttribute("href"), "/einstellungen#ki-funktion-suche");
        assert.equal(slot.querySelector("p").getAttribute("role"), null);
        assert.equal(page.$("vorschlag").hidden, true, "no box to ask the AI for terms");
        assert.equal(page.$("pruefen-block").hidden, true, "no «Suchbegriffe prüfen lassen», no cost line");
        assert.equal(page.$("ki-ausschluesse").hidden, true, "no «Gründe vorschlagen lassen»");
        for (const route of AI_REQUESTS) assert.ok(!page.asked.includes(route), `${route} is not asked`);
        assert.equal(page.document.querySelectorAll("p.ki-aus--spot").length, 1, "one line, not one per button");
        assert.equal(page.$("ki-aus-seite").hidden, true);
        assert.deepEqual(page.sent, []);
      }));

    test(`with «Weitere Seiten» off its block says so in place of the addresses (${language}, ${satz})`,
      () => inLanguage(language, async () => {
        const page = await open(aiState("benutzerdefiniert", ["weitere_seiten"]), { satz });
        const slot = page.$("ki-aus-weitere-seiten");
        assert.equal(page.$("weitere-seiten").hidden, false);
        assert.equal(slot.textContent, `${spotText(language, "weitere_seiten")} ${LINK[language]}`);
        assert.equal(slot.querySelector("a").getAttribute("href"), "/einstellungen#ki-funktion-weitere_seiten");
        assert.equal(page.$("seiten-mit-schluessel").hidden, true);
        assert.ok(!page.asked.includes(SITES));
        assert.equal(page.$("pruefen-block").hidden, false, "«Suche verbessern» is still on");
      }));

    test(`under «Aus» Suche einstellen has one line at the top and no spot shows anything (${language}, ${satz})`,
      () => inLanguage(language, async () => {
        const page = await open(aiState("aus"), { satz });
        const top = page.$("ki-aus-seite");
        assert.equal(top.hidden, false);
        assert.equal(top.textContent, `${pageText(language, ["suche", "weitere_seiten"])} ${LINK[language]}`);
        assert.equal(top.querySelector("a").getAttribute("href"), "/einstellungen#ki-verwenden");
        assert.equal(page.document.querySelectorAll("p.ki-aus--spot").length, 0);
        for (const id of ["vorschlag", "pruefen-block", "ki-ausschluesse", "weitere-seiten"]) {
          assert.equal(page.$(id).hidden, true, id);
        }
        for (const route of [...AI_REQUESTS, SITES]) assert.ok(!page.asked.includes(route), route);
        assert.deepEqual(page.sent, []);
      }));
  }
}

// /suchbegriffe sends to the AI as it opens; opened directly while the feature is off it must not
const TERMS_SCRIPTS = ["treffer-logik.js", "suchbegriffe-logik.js", "suchbegriffe.js"];
const TERMS_ROUTES = { "/api/suchbegriffe/hinweis": { verfuegbar: true, treffer: 12, seit: "2026-12-01" },
  "/api/suchbegriffe/vorschlag": { vorschlag: "v1", aenderungen: [], bisherige: {} } };
const openTerms = ki => runPage(TERMS_SCRIPTS, { ki, routes: TERMS_ROUTES,
  window: { SuchbegriffeGezaehlt: { zeige: () => {} }, SuchbegriffeSchalter: {}, Einwilligung: { zeile: () => {} } } });

test("/suchbegriffe with every feature on asks the AI for a proposal as it opens", async () => {
  const page = await openTerms(aiState("an"));
  assert.deepEqual(page.sent, ["/api/suchbegriffe/vorschlag"]);
  assert.equal(page.$("ki-aus-suche").hidden, true);
  assert.match(page.$("gesehen").textContent, /12 Treffer/);
});

test("/suchbegriffe opened with «Suche verbessern» off shows the line and sends nothing", async () => {
  const page = await openTerms(aiState("benutzerdefiniert", ["suche"]));
  assert.deepEqual(page.sent, []);
  assert.equal(page.$("ki-aus-suche").textContent, `${spotText("de", "suche")} ${LINK.de}`);
  assert.equal(page.$("ki-aus-suche").querySelector("a").getAttribute("href"), "/einstellungen#ki-funktion-suche");
  assert.equal(page.$("gesehen").textContent, "", "no «Die KI hat … angesehen» while it is off");
});

test("/suchbegriffe opened under «Aus» shows the page line and sends nothing", async () => {
  const page = await openTerms(aiState("aus"));
  assert.deepEqual(page.sent, []);
  assert.equal(page.$("ki-aus-seite").textContent, `${pageText("de", ["suche"])} ${LINK.de}`);
  assert.equal(page.$("ki-aus-suche").hidden, true);
  assert.equal(page.$("gesehen").textContent, "");
});

test("without an own key «Weitere Seiten» is left out of the page line, as on the card «KI-Funktionen»", async () => {
  const page = await open({ ...aiState("aus"), eigener_schluessel: false });
  assert.equal(page.$("ki-aus-seite").textContent, `${pageText("de", ["suche"])} ${LINK.de}`);
});
