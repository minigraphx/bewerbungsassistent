// #556 (UI/UX M1) on the page Stellen, laid out by a real browser (tests/list_page.cjs): the line of a portal with
// counted notes alone is a warning, the line of a portal whose search failed stays an error. Invented run only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./list_page.cjs");

// list_page.cjs leaves portal-status.js out; the problem lines need it
const PORTAL_STATUS = fs.readFileSync(path.join(__dirname, "..", "seiten", "portal-status.js"), "utf8");
const HIT = { id: "erfunden-a", firma: "Muster Beispiel AG", stelle: "Sachbearbeiter:in", ort: "Nordstadt", pensum: "80–100 %",
  portal: "ictjobs", link: "https://example.org/a", gefunden_am: "2026-12-09", zustand: "neu" };
const RUN = { datum: "2026-12-10", portale: {
  ictjobs: { treffer: 12, neu: 3, problem: "", notizen: [{ code: "spaeter", anzahl: 3 }, { code: "ohne-text", anzahl: 1 }] },
  "jobs.ch": { treffer: 0, neu: 0, problem: "", grund: "timeout", nicht_gesucht: true } } };  // not searched (#558)
const ANSWERS = { "/api/suche/liste": { treffer: [HIT], art: "stelle", heute: "2026-12-10", portal_namen: {},
    einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" }, paket: 10, grenze: 30,
    portale: ["ictjobs", "jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {}, region: null, sperrgrund: "",
    letzte_suche: RUN, zeitraum: {} },
  "/api/firmen": { firmen: [], heute: "2026-12-10" }, "*": {} };
const LEVELS = `
(async () => {
  for (let i = 0; i < 300 && !document.querySelector("#probleme li"); i++) await new Promise((r) => setTimeout(r, 10));
  report([...document.querySelectorAll("#probleme li")].map((li) => [li.querySelector(".status__text").textContent.split(":")[0],
    li.dataset.level || ""]));
})();`;

test("Stellen: counted notes alone are a warning, a failed search stays an error", { skip: SKIP }, () => {
  const levels = Object.fromEntries(measure({ page: "treffer.html", language: "de", width: 1100, answers: ANSWERS, script: LEVELS,
    before: PORTAL_STATUS }));
  // since #558 a portal not searched names itself first: «jobs.ch: nicht durchsucht. …»
  const failed = levels["jobs.ch"];
  assert.deepEqual(Object.keys(levels).length, 2, JSON.stringify(levels));
  assert.notEqual(levels.ictjobs, failed, JSON.stringify(levels));
  // Meldungen.listenZeile marks «hinweis» as warning, «fehler» as danger
  assert.deepEqual({ counted: levels.ictjobs, failed }, { counted: "warning", failed: "danger" }, JSON.stringify(levels));
});
