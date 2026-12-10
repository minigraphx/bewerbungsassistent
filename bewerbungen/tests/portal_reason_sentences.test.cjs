// A portal's reason as a code (#520, 0.4.0 design review M3): the extension reports `grund` beside `problem`, and the
// page Stellen turns it into one catalog sentence in the app language; an unknown code gets the general sentence, and
// no raw reason text of the extension stands in the line. German, French and English; invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const status = require("../seiten/portal-status.js");
const anzeige = require("../seiten/suche-anzeige.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const PORTAL = "jobs.ch";
const UNKNOWN = "ganz-neuer-grund";

// The sentences of the UI/UX ruling of 10.12.2026 (#578), word for word: «die Seite» stands in for the portal, which
// the line names once in front. French keeps its no-break space before the semicolon and lowers only the first part.
const REASONS = {
  de: {
    timeout: "Die Seite hat zu lange nicht geantwortet.",
    "seite-geaendert": "Die Seite hat sich verändert; die App konnte dort nicht fertig suchen.",
    unknown: "Die Suche hat nicht geklappt.",
  },
  fr: {
    timeout: "Le site a mis trop de temps à répondre.",
    "seite-geaendert": `Le site a changé${NBSP}; l'app n'a pas pu y terminer la recherche.`,
    unknown: "La recherche n'a pas abouti.",
  },
  en: {
    timeout: "The site took too long to respond.",
    "seite-geaendert": "The site has changed; the app could not finish searching there.",
    unknown: "The search didn't work.",
  },
};
const COLON = { de: ":", fr: `${NBSP}:`, en: ":" };
/** The line of `portal` with the reason as its first part, as Stellen shows it. */
const lineOf = (language, kind, portal = PORTAL) => {
  const reason = REASONS[language][kind];
  return `${portal}${COLON[language]} ${language === "fr" ? reason[0].toLowerCase() + reason.slice(1) : reason}`;
};
const SENTENCES = Object.fromEntries(Object.keys(REASONS).map(language =>
  [language, Object.fromEntries(Object.keys(REASONS[language]).map(kind => [kind, lineOf(language, kind)]))]));
const CODES = { timeout: "timeout", "seite-geaendert": "seite-geaendert", unknown: UNKNOWN };
// German words of a reason that must never reach a French or English line
const GERMAN = ["Seite", "Suche", "Treffer", "verändert", "geklappt", "geantwortet", "gefunden", "nicht", "lädt"];

function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const failed = (grund, extra = {}) => ({ treffer: 0, neu: 0, problem: "", grund, ...extra });

for (const language of ["de", "fr", "en"]) {
  for (const [kind, code] of Object.entries(CODES)) {
    test(`${language}: the code for ${kind} is its catalog sentence, without the portal`, () => {
      assert.equal(inLanguage(language, () => status.reasonSentence(code)), REASONS[language][kind]);
    });

    test(`${language}: Stellen shows the sentence for ${kind} as the portal's problem line, the catch-up only when not searched`, () => {
      const lines = inLanguage(language, () => anzeige.problemZeilen({ [PORTAL]: failed(code) }, [], {}, { [PORTAL]: PORTAL }));
      assert.deepEqual(lines, [SENTENCES[language][kind]]);
      const warning = inLanguage(language, () => anzeige.problemZeilen({ [PORTAL]: failed(code) }, [], { [PORTAL]: "NACHHOLEN" }, {}));
      assert.deepEqual(warning, [SENTENCES[language][kind]]);
      const error = inLanguage(language, () => anzeige.problemZeilen({ [PORTAL]: failed(code, { nicht_gesucht: true }) }, [],
        { [PORTAL]: "NACHHOLEN" }, {}));
      assert.ok(error[0].endsWith(` ${REASONS[language][kind]} NACHHOLEN`), error[0]);
    });
  }
}

test("a further site gets the same sentence under its own name, in every language", () => {
  const site = "beispielseite.ch";
  for (const language of ["de", "fr", "en"]) {
    for (const [kind, code] of Object.entries(CODES)) {
      const lines = inLanguage(language, () => anzeige.problemZeilen({ [site]: failed(code) }, [], {}, {}));
      assert.deepEqual(lines, [lineOf(language, kind, site)]);
    }
  }
});

test("Job-Room is named Job-Room in front of the sentence", () => {
  const lines = inLanguage("de", () => anzeige.problemZeilen({ "job-room": failed("timeout") }, [], {}, { "job-room": "Job-Room" }));
  assert.deepEqual(lines, ["Job-Room: Die Seite hat zu lange nicht geantwortet."]);
});

test("in French and English no German word of a reason stands in the line, for each code and an unknown one", () => {
  for (const language of ["fr", "en"]) {
    for (const code of Object.values(CODES)) {
      const [line] = inLanguage(language, () => anzeige.problemZeilen({ [PORTAL]: failed(code) }, [], {}, {}));
      for (const word of GERMAN) assert.ok(!line.includes(word), `${language} ${code}: ${line}`);
    }
  }
});

test("a code that is not a code, like a raw reason text, gets the general sentence and never shows itself", () => {
  const raw = "Die Seite lädt nicht.";
  for (const language of ["de", "fr", "en"]) {
    const [line] = inLanguage(language, () => anzeige.problemZeilen({ [PORTAL]: failed(raw) }, [], {}, {}));
    assert.equal(line, SENTENCES[language].unknown);
  }
});

test("other notes of the run stay after the reason sentence, as before", () => {
  const portal = failed("timeout", { problem: "3 Inserate ohne lesbaren Text." });
  const [line] = inLanguage("de", () => anzeige.problemZeilen({ [PORTAL]: portal }, [], {}, {}));
  assert.equal(line, `${SENTENCES.de.timeout} 3 Inserate ohne lesbaren Text.`);
});

test("a portal without code keeps the line it had", () => {
  const lines = inLanguage("de", () => anzeige.problemZeilen({ [PORTAL]: { treffer: 1, neu: 0, problem: "jobs.ch: Antwort 503" } }, [], {}, {}));
  assert.deepEqual(lines, ["jobs.ch: Die Seite hat gerade ein Problem (Fehler 503)."]);
  assert.deepEqual(anzeige.problemZeilen({ [PORTAL]: { treffer: 4, neu: 1, problem: "" } }, [], {}, {}), []);
});
