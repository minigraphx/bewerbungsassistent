// No line of a «·» line ends in «·», on every page (#554, from the UI/UX check of #526): dot-line.js watches the whole
// page and hides a «·» whose next part starts a new line, as Heute does since #526. The «·» keeps its width, so hiding
// it changes no size and no line break, and its hidden comma stays for screen readers. Bewerbungen, Stellen, the page
// of an application (also with the tiles of its built documents, #595) and Firmen are laid out by a real browser (tests/list_page.cjs) with their own scripts at 1280,
// 760 and 380 px in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measureWidths } = require("./list_page.cjs");

const WIDTHS = [1280, 760, 380];
const NARROWEST = 380;
const LANGUAGES = ["de", "fr", "en"];
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const LONG_FIRM = "Fiktiv Versicherungsgesellschaft für Infrastruktur AG";
const LONG_PLACE = "Rapperswil-Jona";
const REPOST = [{ datum: "2026-12-04", portal: "jobs.ch", link: "https://www.jobs.ch/de/stellenangebote/detail/erfunden-1/" }];

const application = (id, firma, stelle, extra = {}) => ({ id, firma, stelle, ort: LONG_PLACE, status: "Bewerben", passung: 4.5,
  eingetragen_am: "2026-12-01", stand_geaendert_am: "2026-12-02", wieder_ausgeschrieben: REPOST, ...extra });
const APPLICATIONS = [
  application("planung", LONG_FIRM, "Projektleiter:in Netzplanung und Digitalisierung", { frist: "2026-12-20" }),
  application("daten", "Beispiel Energie AG", "Data Analyst"),
  application("logistik", "Muster Logistik und Lagerverwaltung GmbH", "Business Analyst"),
];
const hit = (id, firma, stelle) => ({ id, firma, stelle, ort: LONG_PLACE, pensum: "80–100 %", portal: "job-room",
  link: `https://www.job-room.ch/job-search/${id}`, gefunden_am: "2026-12-08", zustand: "neu",
  weitere: [{ portal: "jobs.ch", link: `https://www.jobs.ch/de/stellenangebote/detail/${id}/`, datum: "2026-12-07" }] });
const HITS = [hit("erfunden-a", LONG_FIRM, "Sachbearbeiter:in Finanzen und Controlling"),
  hit("erfunden-b", "Muster Logistik und Lagerverwaltung GmbH", "Disponent:in"), hit("erfunden-c", "Probe Handel AG", "Einkäufer:in")];
const company = (name, kununu) => ({ schluessel: name.toLowerCase().replace(/\W+/g, "-"), name, ort: LONG_PLACE,
  treffer: [{ id: `jobs-ch-${name.length}` }], bewerbungen: [], kununu,
  suche: `https://www.kununu.com/ch/search?q=${encodeURIComponent(name)}` });
const COMPANIES = [company(LONG_FIRM, { zustand: "gefunden", wert: 3.8, bewertungen: 214, geprueft_am: "2026-12-05" }),
  company("Muster Logistik und Lagerverwaltung GmbH", { zustand: "gefunden", wert: 4.1, bewertungen: 7, geprueft_am: "2026-12-05" })];
// The page of an application with built documents: one tile per PDF, each with its pages and how they were set
const documentsPage = (id, choice, pdfs, pages) => ({ page: "bewerbung.html", search: `?id=${id}`,
  answers: { "/api/bewerbung": { bewerbung: application(id, LONG_FIRM, "Data Engineer", { unterlagen: choice }), status: STAGES,
    portal_namen: { "job-room": "Job-Room" }, varianten: [], pdfs, pdf_stand: {}, seiten: pages, stellentext: "Inseratstext",
    hat_anschreiben: true, eigenes_anschreiben: false, kuerzungen: null, formular_abweichend: [],
    jobroom: { datum: null, arbeitgeber: LONG_FIRM, ergebnis: "offen" } },
  "/api/pruefung": { befunde: [] }, "/api/zertifikate": { verfuegbar: [], vorschlag: [], gewaehlt: null }, "*": {} } });

const PAGES = {
  Bewerbungen: { page: "bewerbungen.html", hash: "#alle",
    answers: { "/api/bewerbungen": { bewerbungen: APPLICATIONS, status: STAGES }, "/api/rav/auswahl": { sichtbar: false, bewerbungen: [] },
      "*": { bewerbungen: [] } } },
  Stellen: { page: "treffer.html",
    answers: { "/api/suche/liste": { treffer: HITS, art: "stelle", heute: "2026-12-10", portal_namen: { "job-room": "Job-Room" },
      einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" }, paket: 10, grenze: 30,
      portale: ["job-room"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {}, letzte_suche: null, region: null, sperrgrund: "",
      zeitraum: {} },
      "/api/firmen": { firmen: [], heute: "2026-12-10" }, "*": {} } },
  Bewerbung: { page: "bewerbung.html", search: "?id=planung",
    answers: { "/api/bewerbung": { bewerbung: APPLICATIONS[0], status: STAGES, portal_namen: { "job-room": "Job-Room" }, varianten: [],
      pdfs: {}, pdf_stand: {}, stellentext: "Inseratstext", hat_anschreiben: false, eigenes_anschreiben: false, kuerzungen: null,
      formular_abweichend: [], jobroom: { datum: null, arbeitgeber: LONG_FIRM, ergebnis: "offen" } },
      "/api/zertifikate": { verfuegbar: [], vorschlag: [], gewaehlt: null }, "*": {} } },
  Firmen: { page: "firmen.html", answers: { "/api/firmen": { firmen: COMPANIES, heute: "2026-12-10" }, "/api/suche/liste": { treffer: [] }, "*": {} } },
  // #595: the tiles of the built dossier, cover letter and CV under «Unterlagen erstellen und prüfen», with the lines
  // pruefung.jpg of the guide shows; the dossier's longer line wraps in every language at the narrowest width
  Dokumente: documentsPage("dokumente", "dossier", { dossier: "dossier.pdf", lebenslauf: "lebenslauf.pdf", anschreiben: "anschreiben.pdf" },
    { dossier: { seiten: 5, ausgleich: { letter: "slightly-tighter", cv: "tightest" } },
      lebenslauf: { seiten: 3, ausgleich: { cv: "tightest" } }, anschreiben: { seiten: 1, ausgleich: { letter: "slightly-tighter" } } }),
};
const TILE_PAGES = ["Dokumente"];
const TILES = 3;

// What app.js and portal-status.js give the page of an application, which the stand-in App of list_page.cjs leaves out
const MORE_APP = `
Object.assign(window.App, { status() {}, url: (route) => route, wahl: async () => null, kiEinrichten() {}, fragenLink: () => "#",
  alsBase64: async () => "", zeitpunkt: (value) => value || "", pdfAdresse: () => "#", letzteEntwuerfe: async () => [] });
window.PortalStatus = { missingReason: () => "" };`;

// Once the page's «·» lines are drawn and the fonts are in: each part that is shown, whether its «·» shows and whether
// the next part starts a new line; then the same places with every «·» shown again, as a page without the watcher has
// them. Waits are timers: animation frames do not reliably run in headless Chrome under a virtual time budget.
const LINE_ENDS = `
(async () => {
  const until = async (check) => { for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // drawn: the page's parts have stopped coming for a while (lists draw after their second answer)
  let seen = -1;
  let calm = 0;
  await until(() => { const now = document.querySelectorAll(".whole-part").length;
    calm = now > 0 && now === seen ? calm + 1 : 0; seen = now; return calm >= 10; });
  await document.fonts.ready;
  await pause(300);
  const shown = (node) => node.getClientRects().length > 0;
  const parts = [...document.querySelectorAll(".whole-part")].filter(shown);
  const startsLower = (part) => { const next = part.nextElementSibling;
    return Boolean(next && next.classList.contains("whole-part") && shown(next)
      && next.getBoundingClientRect().top >= part.getBoundingClientRect().bottom - 1); };
  const dotShown = (part) => { const dot = part.querySelector(':scope > [aria-hidden="true"]');
    return Boolean(dot) && getComputedStyle(dot).visibility !== "hidden"; };
  const places = () => parts.map((part) => { const b = part.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(","); })
    .concat([String(document.documentElement.scrollHeight)]);
  const ends = parts.filter(startsLower);
  const watched = places();
  const lineEnds = [...document.querySelectorAll(".whole-part--line-end")];
  lineEnds.forEach((part) => part.classList.remove("whole-part--line-end"));
  const without = places();
  const wrapsWithout = parts.filter(startsLower).length;
  lineEnds.forEach((part) => part.classList.add("whole-part--line-end"));
  report({ parts: parts.length, tiles: [...document.querySelectorAll(".doc-tile__note")].filter(shown).length,
    tileWraps: ends.filter((part) => part.closest(".doc-tile__note")).length, wraps: ends.length, wrapsWithout, sameLayout: JSON.stringify(watched) === JSON.stringify(without),
    endsInDot: ends.filter(dotShown).map((part) => part.textContent.trim().slice(0, 60)) });
})();`;

const measured = new Map();
function layouts(name, language) {
  const key = `${name}/${language}`;
  if (!measured.has(key)) {
    const setup = PAGES[name];
    measured.set(key, measureWidths({ ...setup, hash: `${setup.search || ""}${setup.hash || ""}`, language, widths: WIDTHS,
      script: LINE_ENDS, before: MORE_APP }));
  }
  return measured.get(key);
}

for (const name of Object.keys(PAGES)) {
  for (const language of LANGUAGES) {
    test(`${name} in ${language}: no «·» line ends in «·» at ${WIDTHS.join(", ")} px`, { skip: SKIP }, () => {
      layouts(name, language).forEach((layout, index) => {
        assert.ok(layout.parts > 0, `${name} draws «·» lines at ${WIDTHS[index]} px`);
        assert.deepEqual(layout.endsInDot, [], `${name} at ${WIDTHS[index]} px`);
      });
      const narrow = layouts(name, language)[WIDTHS.indexOf(NARROWEST)];
      assert.ok(narrow.wraps > 0, `at ${NARROWEST} px some «·» line of ${name} wraps, so the check has something to see`);
      if (TILE_PAGES.includes(name)) {
        layouts(name, language).forEach((layout, index) => {
          assert.equal(layout.tiles, TILES, `the ${TILES} tiles of ${name} show their pages at ${WIDTHS[index]} px`);
        });
        assert.ok(narrow.tileWraps > 0, `at ${NARROWEST} px a tile line of ${name} wraps, so the tiles are checked`);
      }
    });

    test(`${name} in ${language}: hiding the «·» changes no size and no line break`, { skip: SKIP }, () => {
      layouts(name, language).forEach((layout, index) => {
        assert.ok(layout.sameLayout, `${name} at ${WIDTHS[index]} px lays out the same with every «·» shown`);
        assert.equal(layout.wraps, layout.wrapsWithout, `${name} at ${WIDTHS[index]} px breaks its lines in the same places`);
      });
    });
  }
}
