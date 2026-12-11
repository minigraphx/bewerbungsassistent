// Lists of «·» lines keep a small gap between their items (#596, UI/UX on #592): at 380 px an item runs to two or more
// lines, and without a gap the next item reads like a further line of the one before. The gap only adds room between
// items; where each line breaks stays the same. «Stand der Portale» (Suche einstellen), the question of «Alle ab Note …
// merken» (Stellen) and «Letzte Entwürfe» (the box beside an editor), each built by the page's own code and laid out
// by a real browser in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pageLayout = require("./page_layout.cjs");
const listPage = require("./list_page.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const WIDTH = 380;
const LANGUAGES = ["de", "fr", "en"];
const GAP_PX = 4;  // --space-1
const ROUNDING_PX = 1;
const SETTLE_MS = 300;
const SKIP = pageLayout.SKIP || listPage.SKIP;

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
const catalogFile = (name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"));
const suche = catalogFile("suche.json");
const rahmen = catalogFile("rahmen.json");

/** A text of a catalog in one language, its {names} filled in. */
function word(catalog, german, language, values = {}) {
  const text = language === "de" ? german : catalog[german][language];
  assert.ok(text, `the catalog has «${german}» in ${language}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

// Runs in the page: the room between the items of `list` and the lines of each item, once as styled and once with
// the items' margins taken away, to see that the gap moves no line break.
const MEASURE_LIST = `
  const measureList = (list) => {
    const lineTops = (item) => [...new Set([...item.querySelectorAll(".whole-part")]
      .flatMap((node) => [...node.getClientRects()].map((r) => Math.round(r.top - item.getBoundingClientRect().top))))];
    const items = [...list.children];
    const gaps = items.slice(1).map((item, i) => item.getBoundingClientRect().top - items[i].getBoundingClientRect().bottom);
    const lines = items.map(lineTops);
    for (const item of items) item.style.margin = "0";
    return { gaps, lines, plainLines: items.map(lineTops) };
  };`;

/** The parts of a row of «Stand der Portale», as SucheAnzeige.portalStand gives them. */
function portalRow(language, portal, state) {
  return [word(suche, "{portal}: {stand}", language, { portal, stand: state }),
    word(suche, "nächste Suche ab {datum}", language, { datum: "11.12.2026" })];
}

function portalRows(language) {
  return [portalRow(language, "jobscout24.ch", word(suche, "Problem bei der letzten Suche", language)),
    portalRow(language, "job-room", word(suche, "zuletzt {wann}", language, { wann: "08.12.2026" })),
    portalRow(language, "jobs.ch", word(suche, "zuletzt {wann}", language, { wann: "09.12.2026" }))];
}

function portalState(language) {
  return pageLayout.measure("suche-einstellen.html", WIDTH, `
    ${read("dot-line.js")}
    ${MEASURE_LIST}
    document.documentElement.lang = ${JSON.stringify(language)};
    document.getElementById("erweitert").open = true;
    document.getElementById("zeitfenster").hidden = false;
    const part = document.getElementById("zeitfenster-portale-teil");
    part.hidden = false;
    part.open = true;
    const list = document.getElementById("zeitfenster-portale");
    list.replaceChildren(...${JSON.stringify(portalRows(language))}.map((row) => el("li", {}, window.DotLine.render(row, el))));
    await new Promise((resolve) => setTimeout(resolve, ${SETTLE_MS}));
    report(measureList(list));`);
}

// The hits «Alle ab Note … merken» names; long enough that a row wraps in the dialog at 380 px
const GRADE_PREVIEW = { note: 4.5, anzahl: 3, treffer: [
  { id: "erfunden-a", stelle: "Sachbearbeiter:in Finanzen und Controlling", firma: "Fiktiv Versicherungsgesellschaft für Infrastruktur AG", note: 5.5 },
  { id: "erfunden-b", stelle: "Disponent:in", firma: "Muster Logistik und Lagerverwaltung GmbH", note: 5 },
  { id: "erfunden-c", stelle: "Einkäufer:in", firma: "Probe Handel AG", note: 4.5 }] };
const JOBS_ANSWERS = {
  "/api/suche/ab-note": GRADE_PREVIEW,
  "/api/suche/liste": { treffer: [], art: "stelle", heute: "2026-12-10", portal_namen: { "job-room": "Job-Room" },
    einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" }, paket: 10, grenze: 30,
    portale: ["job-room"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {}, letzte_suche: null, region: null, sperrgrund: "",
    zeitraum: {} },
  "/api/firmen": { firmen: [], heute: "2026-12-10" }, "*": {} };

function gradeQuestion(language) {
  return listPage.measure({ page: "treffer.html", language, width: WIDTH, answers: JOBS_ANSWERS, script: `
    ${MEASURE_LIST}
    document.getElementById("ab-note-knopf").click();
    await new Promise((resolve) => setTimeout(resolve, ${SETTLE_MS}));
    report(measureList(document.querySelector("#ab-note-text ul")));` });
}

// The newest drafts of a file; a description wraps at 380 px
const DRAFTS = { entwuerfe: [
  { zeit: "2026-12-10T16:42:00", beschreibung: "Berufserfahrung bei der Beispiel Energie AG ergänzt und die Projekte gekürzt", genutzt: true, genutzt_fuer: ["Beispiel Energie AG"] },
  { zeit: "2026-12-09T09:05:00", beschreibung: "Weiterbildungen nach Jahr geordnet und zwei Kurse zur Datenanalyse hinzugefügt", genutzt: false, genutzt_fuer: [] },
  { zeit: "2026-12-08T18:30:00", beschreibung: "", genutzt: false, genutzt_fuer: [] }] };
// A chosen data folder, or app.js leaves for the setup before the box is drawn
const APP_ANSWERS = { "/api/entwuerfe": DRAFTS, "/api/app/einrichtung": { eingerichtet: true } };

/** The catalog app.js reads through Texte.t, in the form the server hands a page. */
function pageCatalog(language) {
  const texte = Object.fromEntries(Object.entries(rahmen).filter(([key]) => !key.startsWith("texte:"))
    .map(([key, entry]) => [key, entry[language]]));
  return { sprache: language, texte, saetze: {} };
}

// app.js as the page loads it, with fetch answering every route from the test, then its box for one file; the box
// is drawn once its await returns.
function latestDrafts(language) {
  return pageLayout.measure("inhalte.html", WIDTH, `
    window.Uebersetzung = ${language === "de" ? "undefined" : JSON.stringify(pageCatalog(language))};
    document.documentElement.lang = ${JSON.stringify(language)};
    const answers = ${JSON.stringify(APP_ANSWERS)};
    window.fetch = async (address) => new Response(JSON.stringify(answers[String(address).split("?")[0]] || {}),
      { headers: { "Content-Type": "application/json" } });
    ${read("texte.js")}
    ${read("dot-line.js")}
    ${read("app.js")}
    ${MEASURE_LIST}
    const box = document.getElementById("verlauf");
    await window.App.letzteEntwuerfe(box, "lebenslauf/cv.yaml");
    report(measureList(box.querySelector("ul")));`);
}

const LISTS = { "«Stand der Portale»": portalState, "the question of «Alle ab Note … merken»": gradeQuestion,
  "«Letzte Entwürfe»": latestDrafts };

for (const [name, measureIn] of Object.entries(LISTS)) {
  for (const language of LANGUAGES) {
    test(`${name} in ${language} at ${WIDTH} px: ${GAP_PX} px between items, the same line breaks`, { skip: SKIP }, () => {
      const seen = measureIn(language);
      assert.ok(seen.lines.some((tops) => tops.length > 1), `an item wraps, so the gap has something to part (${JSON.stringify(seen.lines)})`);
      for (const gap of seen.gaps) {
        assert.ok(Math.abs(gap - GAP_PX) <= ROUNDING_PX, `${GAP_PX} px between two items (${JSON.stringify(seen.gaps)})`);
      }
      assert.deepEqual(seen.lines, seen.plainLines, "each item breaks where it would without the gap");
    });
  }
}
