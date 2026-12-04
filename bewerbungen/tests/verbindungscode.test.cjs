// The code to connect the extension on Einstellungen and Einrichtung (#470, G137; docs/design/erweiterung-lokal.md,
// «Sichtbare Schritte» 16–18): the words in German, French and English as the design's table «Texte» has them, the
// code with its non-breaking hyphen, «Kopieren» without it, and what the box shows for each state. Codes invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const logik = require("../seiten/verbindungscode-logik.js");

const ROOT = path.join(__dirname, "..", "..");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const DESIGN = fs.readFileSync(path.join(ROOT, "docs", "design", "erweiterung-lokal.md"), "utf8");
const TEXTS = DESIGN.slice(DESIGN.indexOf("**Texte.** Wo «Sie» steht"), DESIGN.indexOf("**UI/UX-Entscheid (4.12.2026):**"));
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const HYPHEN = String.fromCharCode(0x2011);
const CODE = "ACD4F7KMXQ";

function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

function inLanguage(language, check) {
  if (language === "de") return check();
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

/**
 * The rows of the table «Texte» for steps 16–18, French with the non-breaking spaces the catalog adds, and «10 Minuten»
 * kept together as every duration of the app is (#336, G45); the table, like the catalog's French, writes no NBSP.
 */
function designRows() {
  const together = cell => cell.replace(/10 (Minuten|minutes)/g, `10${NBSP}$1`);
  return TEXTS.split("\n").filter(line => /^\| 1[678][ ,]/.test(line)).map(line => {
    const [label, de, fr, en] = line.split(" | ").map(cell => together(cell.replace(/^\| /, "").replace(/ \|$/, "")));
    const french = fr.replace(/«/g, `«${NBSP}`).replace(/»/g, `${NBSP}»`).replace(/ ([:?])/g, `${NBSP}$1`);
    return { label, de, fr: french, en };
  });
}

/** «wie Sie» takes the Sie row's cell, a leading «…» its first sentence. */
function filled(rows) {
  const sie = label => rows.find(row => row.label === label.replace(" du", " Sie"));
  return rows.map(row => {
    const out = { ...row };
    for (const language of ["de", "fr", "en"]) {
      if (row[language] === "wie Sie") out[language] = sie(row.label)[language];
      else if (row[language].startsWith("… ")) {
        const first = sie(row.label)[language];
        out[language] = first.slice(0, first.indexOf(". ") + 2) + row[language].slice(2);
      }
    }
    return out;
  });
}

function wordsIn(language, satz) {
  return inLanguage(language, () => {
    const words = logik.words(satz);
    return { ...words, connected: words.connected("{browser}") };
  });
}

test("every text of steps 16–18 stands word for word as the table «Texte» has it, in three languages", () => {
  const rows = filled(designRows());
  const ofRow = {
    "Code zum Verbinden anzeigen": ["show"], "Kopieren": ["copy"], "Kopiert.": ["copied"], "Neuer Code": ["newCode"],
    "Die Erweiterung in {browser} ist verbunden.": ["connected"], "Der Code ist abgelaufen.": ["expired"],
    "Oder mit einem Code verbinden:": ["setupOr"],
  };
  const bySet = { "16": "instruction", "17": "setupSame" };
  const checked = [];
  for (const row of rows) {
    const [step, form] = row.label.split(" ");
    const satz = form === "du" ? "stelle-du" : "stelle-sie";
    for (const language of ["de", "fr", "en"]) {
      const words = wordsIn(language, satz);
      if (form === "Sie" || form === "du") {
        if (step === "18") continue;  // the two sentences of step 18 make one text, checked below
        assert.equal(words[bySet[step]], row[language], `${row.label} ${language}`);
      } else if (step === "18") {
        continue;
      } else {
        const [key] = ofRow[row.de] ?? [];
        assert.ok(key, `the app shows «${row.de}»`);
        assert.equal(words[key], row[language], `${row.label} ${language}`);
      }
    }
    checked.push(row.label);
  }
  const twice = rows.find(row => row.label === "18");
  for (const form of ["Sie", "du"]) {
    const second = rows.find(row => row.label === `18 ${form}`);
    for (const language of ["de", "fr", "en"]) {
      const words = wordsIn(language, form === "du" ? "stelle-du" : "stelle-sie");
      assert.equal(words.twice, `${twice[language]} ${second[language]}`, `18 ${form} ${language}`);
    }
  }
  assert.equal(checked.length, 14, "the table has 14 rows for steps 16–18");
});

test("the code shows in two groups of five with a non-breaking hyphen, and «Kopieren» takes it without", () => {
  assert.equal(logik.shown(CODE), `ACD4F${HYPHEN}7KMXQ`);
  assert.equal(logik.copyValue(CODE), CODE);
  assert.equal(logik.copyValue(logik.shown(CODE)), CODE);
  assert.equal(logik.spoken(CODE), "A C D 4 F, 7 K M X Q");
});

test("the box shows the code while it counts, the connected browser, the end, or a double use", () => {
  const codes = [{ nummer: "a1", stand: "offen" }, { nummer: "b2", stand: "verbunden", browser: "edge" },
                 { nummer: "c3", stand: "abgelaufen" }, { nummer: "d4", stand: "doppelt" }, { nummer: "e5", stand: "ersetzt" }];
  assert.deepEqual(logik.view(codes, "a1"), { kind: "code" });
  assert.deepEqual(logik.view(codes, "b2"), { kind: "verbunden", browser: "Edge" });
  assert.deepEqual(logik.view(codes, "c3"), { kind: "abgelaufen" });
  assert.deepEqual(logik.view(codes, "d4"), { kind: "doppelt" });
  assert.deepEqual(logik.view(codes, "e5"), { kind: "abgelaufen" }, "another page showed a new code");
  assert.deepEqual(logik.view(codes, "zz"), { kind: "abgelaufen" }, "the app no longer knows it, say after a restart");
  assert.deepEqual(logik.view(null, "a1"), { kind: "code" }, "no answer keeps what the box shows");
});

test("the scripts set the code only as text, build the hyphen with String.fromCharCode and count down nothing", () => {
  for (const name of ["verbindungscode.js", "verbindungscode-logik.js"]) {
    const code = fs.readFileSync(path.join(SEITEN, name), "utf8");
    assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code), `${name} sets no HTML`);
    assert.ok(!code.includes(HYPHEN), `${name} holds no raw non-breaking hyphen`);
    assert.ok(!/location|history\.|document\.title|console\./.test(code), `${name} puts the code nowhere else`);
  }
  assert.ok(fs.readFileSync(path.join(SEITEN, "verbindungscode-logik.js"), "utf8").includes("String.fromCharCode(0x2011)"));
});
