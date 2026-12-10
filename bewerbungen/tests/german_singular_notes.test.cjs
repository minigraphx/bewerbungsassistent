// #557, from the UI/UX check of #547: on Stellen the German run notes use the singular for one, and a no-break space
// joins the number to the word after it, as French and English already do. Invented counts only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const status = require("../seiten/portal-status.js");

const NBSP = String.fromCharCode(0xa0);
const CATALOG = path.join(__dirname, "..", "sprachen");

function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = Object.fromEntries(Object.entries(entries).filter(([key]) => !key.startsWith("texte:"))
    .map(([key, entry]) => [key, entry[language]]));
  return { sprache: language, texte: texts, saetze: {} };
}

function sentenceIn(language, note) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return status.notes([note], "jobs.ch");
  } finally {
    texte.setzeSprache();
  }
}

const GERMAN = [
  ["spaeter", {}, `1${NBSP}weiteres neues Inserat kommt bei der nächsten Suche dran.`,
    `2${NBSP}weitere neue Inserate kommen bei der nächsten Suche dran.`],
  ["ohne-text", {}, `1${NBSP}Inserat ohne lesbaren Text.`, `2${NBSP}Inserate ohne lesbaren Text.`],
  ["nicht-geladen", {}, `1${NBSP}Inserat nicht geladen, es kommt bei der nächsten Suche wieder.`,
    `2${NBSP}Inserate nicht geladen, sie kommen bei der nächsten Suche wieder.`],
  ["seite-spaeter", {}, `1${NBSP}Inserat kommt bei der nächsten Suche dran.`, `2${NBSP}Inserate kommen bei der nächsten Suche dran.`],
  ["ausgelassen", { hoechstens: 10 }, `1${NBSP}Suche ausgelassen (höchstens 10).`, `2${NBSP}Suchen ausgelassen (höchstens 10).`],
];

for (const [code, more, one, two] of GERMAN) {
  test(`de: ${code} reads in the singular for one and in the plural for two, number and word kept together`, () => {
    assert.deepEqual(sentenceIn("de", { code, anzahl: 1, ...more }), [one]);
    assert.deepEqual(sentenceIn("de", { code, anzahl: 2, ...more }), [two]);
  });
}

// fr and en had it right before (#547); the German keys change, so their entries must still be found
for (const language of ["fr", "en"]) {
  test(`${language}: each counted note keeps its own words for one and for two`, () => {
    for (const [code, more] of GERMAN) {
      for (const anzahl of [1, 2]) {
        const [sentence] = sentenceIn(language, { code, anzahl, ...more });
        assert.ok(sentence.startsWith(`${anzahl}${NBSP}`), `${code} ${anzahl}: ${sentence}`);
        assert.doesNotMatch(sentence, /Inserat|Suche/, `${code} ${anzahl}: ${sentence}`);
      }
    }
  });
}

// Widened by #579: the same holds for the ads that could not be loaded for rating on Stellen and the new hits on Heute
const trefferLogik = require("../seiten/treffer-logik.js");
const uebersichtLogik = require("../seiten/uebersicht-logik.js");

function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

test("de: Stellen says one ad could not be loaded in the singular, two in the plural", () => {
  assert.equal(inLanguage("de", () => trefferLogik.nichtGeladenText(1)), `1${NBSP}Inserat liess sich nicht laden.`);
  assert.equal(inLanguage("de", () => trefferLogik.nichtGeladenText(2)), `2${NBSP}Inserate liessen sich nicht laden.`);
  assert.equal(inLanguage("en", () => trefferLogik.nichtGeladenText(1)), "1 ad could not be loaded.");
  assert.equal(inLanguage("fr", () => trefferLogik.nichtGeladenText(2)), "Impossible de charger 2 annonces.");
});

test("de: Heute offers one new hit in the singular, two in the plural", () => {
  assert.equal(inLanguage("de", () => uebersichtLogik.neueTrefferTitel(1)), `1${NBSP}neuen Treffer ansehen`);
  assert.equal(inLanguage("de", () => uebersichtLogik.neueTrefferTitel(2)), `2${NBSP}neue Treffer ansehen`);
  assert.equal(inLanguage("en", () => uebersichtLogik.neueTrefferTitel(1)), "View 1 new result");
  assert.equal(inLanguage("fr", () => uebersichtLogik.neueTrefferTitel(2)), "Voir 2 nouveaux résultats");
});

// The sweep: no German text of the app counts one with a plural noun, with a plain or a no-break space
test("no German text in the catalog reads «1 Inserate», «1 Suchen» or «1 neue Treffer»", () => {
  const plural = /(?<![\d.,])1[ \u00a0](?:Inserate|Suchen|neue Treffer|weitere neue Inserate)\b/;
  const keys = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .flatMap(name => Object.keys(JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))).map(key => `${name}: ${key}`));
  assert.ok(keys.length > 100, "the sweep would pass on an empty catalog");
  assert.deepEqual(keys.filter(key => plural.test(key)), []);
});
