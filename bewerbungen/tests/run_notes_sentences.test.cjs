// A portal's run notes as codes (#547): the extension stores what happened in a run as `notizen`, and the page
// Stellen turns each code into its catalog sentence in the app language. German reads word for word as the line did
// when the extension stored German text; French and English carry no German word. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const anzeige = require("../seiten/suche-anzeige.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const PORTAL = "jobs.ch";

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

const lineOf = (language, portal, name = PORTAL, key = PORTAL, nachholen = {}) =>
  inLanguage(language, () => anzeige.problemZeilen({ [key]: { treffer: 0, neu: 0, problem: "", ...portal } }, [], nachholen, { [key]: name }));

// Each code with its line on Stellen: since #578 (UI/UX 10.12.2026) every line starts with its portal and no sentence
// names it again, «die Seite» stands in for it; the counted notes keep their words from #556, and since #557 a
// no-break space keeps a count with its word
const NB = String.fromCharCode(0xa0);
const BEFORE = [
  [{ code: "abgebrochen" }, "jobs.ch: Suche abgebrochen."],
  [{ code: "rueckfall" }, "jobs.ch: Die gründliche Suche ging diesmal nicht. Gefunden wurden nur Inserate, die den Suchbegriff genau so enthalten."],
  [{ code: "beruf-unbekannt", wert: "Beruf7" }, "jobs.ch: Den Beruf „Beruf7“ kennt die Seite nicht unter diesem Namen."],
  [{ code: "ort-unbekannt", wert: "Nordstadt" }, "jobs.ch: Den Ort „Nordstadt“ kennt die Seite nicht."],
  [{ code: "aeltere-app" }, "jobs.ch: Die Erweiterung ist neuer als die App und sucht darum diesmal nicht auf jobscout24. Nach dem nächsten Update der App geht es wieder."],
  [{ code: "unbekannt" }, "jobs.ch: Eine Suche hat nicht geklappt."],
  [{ code: "status", status: 503 }, "jobs.ch: Die Seite hat gerade ein Problem (Fehler 503)."],
  [{ code: "status", status: 429 }, "jobs.ch: Die Seite lässt gerade keine weiteren Anfragen zu (Fehler 429)."],
  [{ code: "spaeter", anzahl: 3 }, `jobs.ch: 3${NB}weitere neue Inserate kommen bei der nächsten Suche dran.`],
  [{ code: "ohne-text", anzahl: 1 }, `jobs.ch: 1${NB}Inserat ohne lesbaren Text.`],
  [{ code: "nicht-geladen", anzahl: 2 }, `jobs.ch: 2${NB}Inserate nicht geladen, sie kommen bei der nächsten Suche wieder.`],
  [{ code: "ausgesetzt" }, "jobs.ch: Die Seite liefert gerade für jede Suche dieselben Stellen. Die App sucht dort darum vorerst nicht; die anderen Portale suchen normal weiter."],
  [{ code: "seite-spaeter", anzahl: 4 }, `jobs.ch: 4${NB}Inserate kommen bei der nächsten Suche dran.`],
  [{ code: "ausgelassen", anzahl: 2, hoechstens: 10 }, `jobs.ch: 2${NB}Suchen ausgelassen (höchstens 10).`],
  [{ code: "nichts-gefunden" }, "jobs.ch: Hier wurden keine Stellen gefunden. Bitte im Browser die Seite mit den offenen Stellen öffnen und deren Adresse eintragen."],
  [{ code: "ohne-begriffe" }, "jobs.ch: Im Suchprofil fehlen Suchbegriffe für diese Adresse."],
  [{ code: "zugriff-fehlt" }, "jobs.ch: Zugriff fehlt. Eine Seite der Erweiterung fragt danach; nach dem Erlauben nochmals suchen."],
  [{ code: "anmeldung" }, "jobs.ch: Die Seite verlangt eine Anmeldung. Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen."],
  [{ code: "pruefung" }, "jobs.ch: Die Seite verlangt eine Prüfung (CAPTCHA). Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen."],
  [{ code: "weiterleitung", host: "anmelden.example" }, "jobs.ch: Die Seite leitet auf eine andere Seite weiter (anmelden.example), zum Beispiel zu einer Anmeldung. Die Suche dort hört hier auf. Ist das die richtige Seite, bitte deren Adresse eintragen."],
];

for (const [note, line] of BEFORE) {
  test(`de: the code ${note.code} reads word for word as ruled, its portal named once in front`, () => {
    assert.deepEqual(lineOf("de", { notizen: [note] }), [line]);
  });
}

const catalog = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
  .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));

for (const language of ["fr", "en"]) {
  test(`${language}: each code is its catalog sentence, filled in, with no German word`, async () => {
    const { germanIn } = await import("../../erweiterung/tests/german-words.mjs");
    for (const [note, german] of BEFORE) {
      const [line] = lineOf(language, { notizen: [note] });
      const sentence = german.replace(/^jobs\.ch: /, "");
      const key = Object.keys(catalog).find(k => k.replace(/\{(\w+)\}/g, (all, name) => (name === "portal" ? PORTAL : String(note[name] ?? (name === "code" ? note.status : all)))) === sentence);
      if (note.code !== "status") assert.ok(key, `${note.code}: no catalog key for ${sentence}`);
      assert.notEqual(line, german, `${language} ${note.code}`);
      assert.deepEqual(germanIn(line.replaceAll("Beruf7", "").replaceAll("Nordstadt", ""), language), [], `${language}: ${line}`);
    }
  });
}

test("the notes follow the reason sentence of a code and the app's own text, and the catch-up comes last", () => {
  const portal = { grund: "timeout", notizen: [{ code: "ohne-text", anzahl: 3 }], nicht_gesucht: true };
  assert.deepEqual(lineOf("de", portal, PORTAL, PORTAL, { [PORTAL]: "NACHHOLEN" }),
    [`jobs.ch: nicht durchsucht. Die Seite hat zu lange nicht geantwortet. 3${NB}Inserate ohne lesbaren Text. NACHHOLEN`]);
  assert.deepEqual(lineOf("de", { problem: "beispiel.ch: Das Guthaben reicht nicht.", notizen: [{ code: "seite-spaeter", anzahl: 2 }] }, "beispiel.ch", "beispiel.ch"),
    [`beispiel.ch: Das Guthaben reicht nicht. 2${NB}Inserate kommen bei der nächsten Suche dran.`]);
});

test("Job-Room is named Job-Room in front of the sentences of its notes", () => {
  assert.deepEqual(lineOf("de", { notizen: [{ code: "ausgesetzt" }] }, "Job-Room", "job-room"),
    ["Job-Room: Die Seite liefert gerade für jede Suche dieselben Stellen. Die App sucht dort darum vorerst nicht; die anderen Portale suchen normal weiter."]);
});

test("a code the page does not know gets the general sentence and never shows itself", () => {
  for (const language of ["de", "fr", "en"]) {
    const [line] = lineOf(language, { notizen: [{ code: "ganz-neuer-code" }] });
    assert.equal(line, lineOf(language, { notizen: [{ code: "unbekannt" }] })[0]);
    assert.ok(!line.includes("ganz-neuer-code"), line);
  }
});

test("jobscout24's notes still show when its problem is only the hints shown below", () => {
  const hint = "Für die PLZ 9999 kennt die App keinen Kanton.";
  const lines = inLanguage("de", () => anzeige.problemZeilen({ jobscout24: { treffer: 0, neu: 0, problem: hint, notizen: [{ code: "unbekannt" }] } }, [hint], {}, {}));
  assert.deepEqual(lines, ["jobscout24: Eine Suche hat nicht geklappt."]);
});

test("a portal with neither problem, code nor notes has no line", () => {
  assert.deepEqual(lineOf("de", { treffer: 4, neu: 1, notizen: [] }), []);
});

// UI/UX on #547 (Q1): in French a catalog sentence after «portal : » starts in lower case, unless its first word is a name
test("fr: a sentence after the portal's name starts in lower case, a name keeps its capital", () => {
  const { lowerFirst } = require("../seiten/portal-status.js");
  assert.equal(lowerFirst("Le site de jobs.ch ne répond pas."), "le site de jobs.ch ne répond pas.");
  assert.equal(lowerFirst("L'app ne répond pas."), "l'app ne répond pas.");
  assert.equal(lowerFirst("Job-Room ne répond pas."), "Job-Room ne répond pas.");
  assert.equal(lowerFirst("ORP ne répond pas."), "ORP ne répond pas.");
  for (const [note, start] of [[{ code: "unbekannt" }, "une recherche"], [{ code: "abgebrochen" }, "recherche annulée"],
    [{ code: "aeltere-app" }, "l'extension"], [{ code: "rueckfall" }, "la recherche approfondie"]]) {
    const [line] = lineOf("fr", { notizen: [note] });
    assert.ok(line.startsWith(`${PORTAL}${String.fromCharCode(0xa0)}: ${start}`), line);
  }
});

test("de and en: a sentence after the portal's name keeps its capital", () => {
  assert.deepEqual(lineOf("de", { notizen: [{ code: "unbekannt" }] }), ["jobs.ch: Eine Suche hat nicht geklappt."]);
  assert.deepEqual(lineOf("en", { notizen: [{ code: "unbekannt" }] }), ["jobs.ch: One search didn't work."]);
});
