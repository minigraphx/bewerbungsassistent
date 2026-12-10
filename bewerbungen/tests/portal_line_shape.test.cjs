// #578, UI/UX ruling of 10.12.2026: every portal line on Stellen starts with its portal, «{portal}: » + first part +
// the rest, and no sentence after it names the portal again. The first part is «nicht durchsucht.» on an error, the
// count head for a portal a reason code stopped after hits, otherwise the first reason sentence. Only an error line
// carries the catch-up sentence. In French only the first part after «portal : » is lower-cased. Invented runs only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const anzeige = require("../seiten/suche-anzeige.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const NB = String.fromCharCode(0xa0);
const NAMES = { "job-room": "Job-Room" };
const CATCH_UP = "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach.";

function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = Object.fromEntries(Object.entries(entries).filter(([key]) => !key.startsWith("texte:"))
    .map(([key, entry]) => [key, entry[language]]));
  return { sprache: language, texte: texts, saetze: {} };
}

/** The one line of a run with a single portal, in the language, with the catch-up sentence the app would hand over. */
function lineOf(language, key, summary, catchUp = "") {
  texte.setzeSprache(language, catalogFor(language));
  try {
    const lines = anzeige.problemStufen({ [key]: { neu: 0, problem: "", ...summary } }, [], catchUp ? { [key]: catchUp } : {}, NAMES);
    assert.equal(lines.length, 1);
    return lines[0];
  } finally {
    texte.setzeSprache();
  }
}

const CASES = [
  ["a warning with a count after a timeout", "ictjobs", { treffer: 4, neu: 1, grund: "timeout" }, "hinweis", {
    de: `ictjobs: 4${NB}Treffer, dann hat die Seite zu lange nicht geantwortet.`,
    fr: `ictjobs${NB}: 4${NB}résultats, puis le site a mis trop de temps à répondre.`,
    en: `ictjobs: 4${NB}results, then the site took too long to respond.`,
  }],
  ["a warning with one hit after the site changed", "ictjobs", { treffer: 1, neu: 1, grund: "seite-geaendert" }, "hinweis", {
    de: `ictjobs: 1${NB}Treffer, dann hat sich die Seite verändert; die App konnte dort nicht fertig suchen.`,
    fr: `ictjobs${NB}: 1${NB}résultat, puis le site a changé${NB}; l'app n'a pas pu y terminer la recherche.`,
    en: `ictjobs: 1${NB}result, then the site changed; the app could not finish searching there.`,
  }],
  ["a warning with a count after another reason", "ictjobs", { treffer: 9, neu: 0, grund: "unbekannt" }, "hinweis", {
    de: `ictjobs: 9${NB}Treffer, dann ging die Suche nicht weiter.`,
    fr: `ictjobs${NB}: 9${NB}résultats, puis la recherche s'est arrêtée.`,
    en: `ictjobs: 9${NB}results, then the search stopped.`,
  }],
  ["a warning without hits", "jobs.ch", { treffer: 0, grund: "timeout" }, "hinweis", {
    de: "jobs.ch: Die Seite hat zu lange nicht geantwortet.",
    fr: `jobs.ch${NB}: le site a mis trop de temps à répondre.`,
    en: "jobs.ch: The site took too long to respond.",
  }],
  ["an error with the catch-up sentence", "jobs.ch", { treffer: 0, grund: "timeout", nicht_gesucht: true }, "fehler", {
    de: `jobs.ch: nicht durchsucht. Die Seite hat zu lange nicht geantwortet. ${CATCH_UP}`,
    fr: `jobs.ch${NB}: pas parcouru. Le site a mis trop de temps à répondre. ${CATCH_UP}`,
    en: `jobs.ch: not searched. The site took too long to respond. ${CATCH_UP}`,
  }],
  ["Job-Room with an unknown occupation", "job-room", { treffer: 3, notizen: [{ code: "beruf-unbekannt", wert: "Beispielberuf" }] }, "hinweis", {
    de: "Job-Room: Den Beruf „Beispielberuf“ kennt die Seite nicht unter diesem Namen.",
    fr: `Job-Room${NB}: le site ne connaît pas le métier «${NB}Beispielberuf${NB}» sous ce nom.`,
    en: "Job-Room: The site does not know the occupation “Beispielberuf” by this name.",
  }],
  ["a status note with hits and no count head", "jobscout24", { treffer: 7, neu: 2, notizen: [{ code: "status", status: 500 }] }, "hinweis", {
    de: "jobscout24: Die Seite hat gerade ein Problem (Fehler 500).",
    fr: `jobscout24${NB}: le site a un problème en ce moment (erreur 500).`,
    en: "jobscout24: The site is having a problem right now (error 500).",
  }],
  ["a status in the problem text with hits", "jobs.ch", { treffer: 2, problem: "jobs.ch: Antwort 404" }, "hinweis", {
    de: "jobs.ch: Die Seite hat die Adresse nicht gefunden (Fehler 404).",
    fr: `jobs.ch${NB}: le site n'a pas trouvé la page (erreur 404).`,
    en: "jobs.ch: The site couldn't find the page (error 404).",
  }],
  ["two sentences, French lower case only after the colon", "jobs.ch", { treffer: 0, grund: "timeout", notizen: [{ code: "status", status: 429 }] }, "hinweis", {
    de: "jobs.ch: Die Seite hat zu lange nicht geantwortet. Die Seite lässt gerade keine weiteren Anfragen zu (Fehler 429).",
    fr: `jobs.ch${NB}: le site a mis trop de temps à répondre. Le site n'accepte plus de demandes pour l'instant (erreur 429).`,
    en: "jobs.ch: The site took too long to respond. The site isn't accepting more requests right now (error 429).",
  }],
  ["a note of one search", "jobs.ch", { treffer: 3, notizen: [{ code: "abgebrochen" }] }, "hinweis", {
    de: "jobs.ch: Suche abgebrochen.",
    fr: `jobs.ch${NB}: recherche annulée.`,
    en: "jobs.ch: Search cancelled.",
  }],
];

for (const [state, key, summary, level, lines] of CASES) {
  for (const language of ["de", "fr", "en"]) {
    test(`${language}: ${state}`, () => {
      const catchUp = level === "fehler" ? CATCH_UP : "";
      assert.deepEqual(lineOf(language, key, summary, catchUp), { text: lines[language], stufe: level });
    });
  }
}

test("the count head counts the run's hits, not the new ones", () => {
  const { text } = lineOf("de", "ictjobs", { treffer: 6, neu: 2, grund: "timeout" });
  assert.ok(text.startsWith(`ictjobs: 6${NB}Treffer, `), text);
});

for (const language of ["de", "fr", "en"]) {
  test(`${language}: a warning line never carries the catch-up sentence, an old run without the mark included`, () => {
    const { text, stufe } = lineOf(language, "jobs.ch", { treffer: 0, grund: "timeout" }, CATCH_UP);
    assert.equal(stufe, "hinweis");
    assert.ok(!text.includes(CATCH_UP), text);
  });

  test(`${language}: each line names its portal once`, () => {
    for (const [state, key, summary] of CASES) {
      const name = NAMES[key] || key;
      const { text } = lineOf(language, key, summary);
      assert.equal(text.split(name).length - 1, 1, `${state}: ${text}`);
    }
  });
}
