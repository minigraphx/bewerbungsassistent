// #558, from the UI/UX check of #547: on Stellen a portal's problem line is a warning unless the portal was not
// searched, as the popup does since #528 (erweiterung/lib/progress.js levelOf). The app learns «not searched» from the
// run (routes_search._portal_summary stores `nicht_gesucht`). A set-aside portal is a warning. Invented runs only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const texte = require("../seiten/texte.js");
const anzeige = require("../seiten/suche-anzeige.js");

function levelsOf(portals) {
  texte.setzeSprache();
  return Object.fromEntries(Object.keys(portals).map((name, index) => [name, anzeige.problemStufen(portals, [], {}, {})[index].stufe]));
}

const STATES = {
  "not-searched": [{ treffer: 0, neu: 0, problem: "", grund: "timeout", nicht_gesucht: true }, "fehler"],
  "cancelled-before-any-search": [{ treffer: 0, neu: 0, problem: "", notizen: [{ code: "abgebrochen" }], nicht_gesucht: true }, "fehler"],
  "stopped-after-hits": [{ treffer: 4, neu: 1, problem: "", grund: "timeout" }, "hinweis"],
  "searched-found-nothing-then-stopped": [{ treffer: 0, neu: 0, problem: "", grund: "seite-geaendert" }, "hinweis"],
  "own-problem-text": [{ treffer: 6, neu: 2, problem: "Das Guthaben reicht nicht." }, "hinweis"],
  "set-aside": [{ treffer: 0, neu: 0, problem: "", notizen: [{ code: "ausgesetzt" }] }, "hinweis"],
  "unknown-note": [{ treffer: 3, neu: 0, problem: "", notizen: [{ code: "unbekannt" }] }, "hinweis"],
  "counted-only": [{ treffer: 12, neu: 3, problem: "", notizen: [{ code: "spaeter", anzahl: 3 }] }, "hinweis"],
};

for (const [state, [portal, level]] of Object.entries(STATES)) {
  test(`Stellen: a portal's problem line is «${level}» when ${state}`, () => {
    assert.deepEqual(levelsOf({ "jobs.ch": portal }), { "jobs.ch": level });
  });
}

test("Stellen: each portal of one run gets its own level, in the order of the run", () => {
  const portals = { ictjobs: STATES["stopped-after-hits"][0], "jobs.ch": STATES["not-searched"][0], "beispiel.ch": STATES["own-problem-text"][0] };
  assert.deepEqual(anzeige.problemStufen(portals, [], {}, {}).map(({ stufe }) => stufe), ["hinweis", "fehler", "hinweis"]);
});

// UI/UX on #558 (coordinator): a run stored before the app kept the mark has none, so its lines are warnings, as the
// popup words a run without the list of searches; nothing is guessed from the counts
test("Stellen: a run stored without the mark shows every problem line as a warning", () => {
  const old = { "jobs.ch": { treffer: 0, neu: 0, problem: "", grund: "timeout" }, ictjobs: { treffer: 0, neu: 0, problem: "Fehler 500" } };
  assert.deepEqual(anzeige.problemStufen(old, [], {}, {}).map(({ stufe }) => stufe), ["hinweis", "hinweis"]);
});

// UI/UX on #558 (WCAG 1.4.1, the level is not colour alone): an error line starts with its portal and the popup's own
// words for a portal not searched (erweiterung/lib/run-words.js notSearched), then the reason; a warning line never
// says them. The app takes the words from its catalog, which the test holds to the popup's.
const fs = require("node:fs");
const path = require("node:path");
const CATALOG = path.join(__dirname, "..", "sprachen");
const NB = String.fromCharCode(0xa0);
const NOT_SEARCHED = { de: "jobs.ch: nicht durchsucht.", fr: `jobs.ch${NB}: pas parcouru.`, en: "jobs.ch: not searched." };
const WORDS = { de: "nicht durchsucht", fr: "pas parcouru", en: "not searched" };

function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = Object.fromEntries(Object.entries(entries).filter(([key]) => !key.startsWith("texte:"))
    .map(([key, entry]) => [key, entry[language]]));
  return { sprache: language, texte: texts, saetze: {} };
}

function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

for (const language of ["de", "fr", "en"]) {
  test(`${language}: an error line says the portal was not searched, a warning line never does`, () => {
    for (const [state, [portal, level]] of Object.entries(STATES)) {
      const [line] = inLanguage(language, () => anzeige.problemStufen({ "jobs.ch": portal }, [], {}, {}));
      if (level === "fehler") assert.ok(line.text.startsWith(`${NOT_SEARCHED[language]} `), `${state}: ${line.text}`);
      else assert.ok(!line.text.includes(WORDS[language]), `${state}: ${line.text}`);
    }
  });
}

test("the reason follows the words, without naming the portal again (#578)", () => {
  const [line] = inLanguage("de", () => anzeige.problemStufen({ "jobs.ch": STATES["not-searched"][0] }, [], {}, {}));
  assert.equal(line.text, "jobs.ch: nicht durchsucht. Die Seite hat zu lange nicht geantwortet.");
});

test("the app's words for a portal not searched are the popup's, in each language", async () => {
  const { runWords } = await import("../../erweiterung/lib/run-words.js");
  const entry = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))))[runWords("de").notSearched];
  assert.ok(entry, "the catalog has the popup's German words as a key");
  assert.deepEqual({ fr: entry.fr, en: entry.en }, { fr: runWords("fr").notSearched, en: runWords("en").notSearched });
});
