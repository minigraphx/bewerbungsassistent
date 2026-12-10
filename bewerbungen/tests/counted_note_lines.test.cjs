// #556, from the UI/UX check of #547: on Stellen a portal's line made only of counted notes («3 weitere neue Inserate
// …») names its portal first, as a line of a search's note does, in de, fr and en. A line where a search failed keeps
// its form. Invented runs only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const anzeige = require("../seiten/suche-anzeige.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const COLON = { de: ":", fr: `${String.fromCharCode(0xa0)}:`, en: ":" };
const COUNTED = [{ code: "spaeter", anzahl: 3 }, { code: "ohne-text", anzahl: 1 }, { code: "nicht-geladen", anzahl: 2 },
  { code: "seite-spaeter", anzahl: 4 }, { code: "ausgelassen", anzahl: 2, hoechstens: 10 }];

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

const linesOf = (language, portals, names = {}) => inLanguage(language, () => anzeige.problemZeilen(portals, [], {}, names));
const run = (notizen, more = {}) => ({ treffer: 12, neu: 3, problem: "", notizen, ...more });
// a counted note's sentence alone, as the page words it in the language
const sentencesOf = (language, notizen) => inLanguage(language, () => require("../seiten/portal-status.js").notes(notizen, "x"));

for (const language of ["de", "fr", "en"]) {
  test(`${language}: a line of counted notes alone starts with its portal`, () => {
    for (const note of COUNTED) {
      const [line] = linesOf(language, { ictjobs: run([note]) });
      assert.equal(line, `ictjobs${COLON[language]} ${sentencesOf(language, [note])[0]}`, note.code);
    }
    const [two] = linesOf(language, { "jobs.ch": run([COUNTED[2], COUNTED[1]]) });
    assert.equal(two, `jobs.ch${COLON[language]} ${sentencesOf(language, [COUNTED[2], COUNTED[1]]).join(" ")}`);
  });

  test(`${language}: the portal is named as the app names it`, () => {
    const [line] = linesOf(language, { "job-room": run([COUNTED[0]]) }, { "job-room": "Job-Room" });
    assert.ok(line.startsWith(`Job-Room${COLON[language]} `), line);
  });

  // #578 (UI/UX 10.12.2026): a line where a search failed starts with its portal too and names it only there
  test(`${language}: a line where a search failed starts with its portal and names it once`, () => {
    const failed = { grund: "timeout", notizen: [COUNTED[1]] };
    const [line] = linesOf(language, { "jobs.ch": run(failed.notizen, { grund: failed.grund }) });
    assert.ok(line.startsWith(`jobs.ch${COLON[language]} `), line);
    assert.equal(line.split("jobs.ch").length, 2, line);
    const [query] = linesOf(language, { "jobs.ch": run([{ code: "unbekannt" }, COUNTED[0]]) });
    assert.equal(query.split(`jobs.ch${COLON[language]}`).length, 2, query);
  });
}

// UI/UX on #556 (M1): a line of counted notes alone is a warning, as in the popup since #528; a portal not searched
// stays an error. Since #558 the level goes by whether the portal was searched, so a searched one's failure is a warning
test("a line of counted notes alone is a warning, a portal not searched stays an error", () => {
  const portals = {
    ictjobs: run([COUNTED[0], COUNTED[1]]),
    "jobs.ch": { treffer: 0, neu: 0, problem: "", grund: "timeout", nicht_gesucht: true },
    jobscout24: run([{ code: "unbekannt" }, COUNTED[0]]),
  };
  const levels = inLanguage("de", () => anzeige.problemStufen(portals, [], {}, {}));
  assert.deepEqual(levels.map(({ stufe }) => stufe), ["hinweis", "fehler", "hinweis"]);
  assert.deepEqual(levels.map(({ text }) => text), linesOf("de", portals));
});

// UI/UX on #556 (M2): one ad is «Inserat», more are «Inserate»; fr and en were right already. Since #557 a no-break
// space keeps the count with its word in German too
test("de: one ad without readable text is «1 Inserat», two are «2 Inserate»", () => {
  assert.deepEqual(sentencesOf("de", [{ code: "ohne-text", anzahl: 1 }]), [`1${String.fromCharCode(0xa0)}Inserat ohne lesbaren Text.`]);
  assert.deepEqual(sentencesOf("de", [{ code: "ohne-text", anzahl: 2 }]), [`2${String.fromCharCode(0xa0)}Inserate ohne lesbaren Text.`]);
  assert.deepEqual(sentencesOf("fr", [{ code: "ohne-text", anzahl: 1 }]), [`1${String.fromCharCode(0xa0)}annonce sans texte lisible.`]);
  assert.deepEqual(sentencesOf("en", [{ code: "ohne-text", anzahl: 1 }]), [`1${String.fromCharCode(0xa0)}ad without readable text.`]);
});
