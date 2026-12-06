// How the app speaks of the Job-Room (#523, 0.4.0 design review S2): French says «dans Job-Room», never «sur Job-Room»;
// the application page and the card on Heute explain the entry with the same sentences, and only the page offers to
// copy the details one by one; the line under the step Festhalten says the entry is still open.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const BewerbungLogik = require("../seiten/bewerbung-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);

function catalogEntries() {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  return files.flatMap(name => Object.entries(JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8")))
    .map(([key, entry]) => ({ file: name, key, entry })));
}

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const texts = {};
  const sets = {};
  for (const { key, entry } of catalogEntries()) {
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

/** Every string under a value, also inside the Sie and du forms of a text set. */
const strings = value => typeof value === "string" ? [value]
  : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

const EXPLANATION = {
  de: {
    sie: "Die Erweiterung füllt den Eintrag im Job-Room aus. Anmelden und speichern machen Sie selbst.",
    du: "Die Erweiterung füllt den Eintrag im Job-Room aus. Anmelden und speichern machst du selbst.",
  },
  fr: {
    sie: "L'extension remplit l'entrée dans Job-Room. Vous vous connectez et enregistrez vous-même.",
    du: "L'extension remplit l'entrée dans Job-Room. Tu te connectes et enregistres toi-même.",
  },
  en: {
    sie: "The extension fills in the entry in Job-Room. You sign in and save it yourself.",
    du: "The extension fills in the entry in Job-Room. You sign in and save it yourself.",
  },
};
const COPY_ONE_BY_ONE = {
  de: { sie: "Oder kopieren Sie die Angaben einzeln.", du: "Oder kopiere die Angaben einzeln." },
  fr: { sie: "Ou copiez les informations une par une.", du: "Ou copie les informations une par une." },
  en: { sie: "Or copy the details one by one.", du: "Or copy the details one by one." },
};
const SETS = { sie: "stelle-sie", du: "stelle-du" };
const LANGUAGES = ["de", "fr", "en"];

test("no French value of the catalog says «sur Job-Room»", () => {
  const found = catalogEntries()
    .filter(({ entry }) => strings(entry?.fr).some(text => /\bsur Job-Room/.test(text)))
    .map(({ file, key }) => `${file}: ${key}`);
  assert.deepEqual(found, []);
});

test("the application page explains the Job-Room entry, then offers to copy the details one by one", () => {
  for (const language of LANGUAGES) {
    for (const [form, set] of Object.entries(SETS)) {
      const shown = inLanguage(language, () => texte.text("bewerbung.jobroom", set));
      assert.equal(shown, `${EXPLANATION[language][form]} ${COPY_ONE_BY_ONE[language][form]}`, `${language} ${form}`);
    }
  }
});

// UI/UX ruling 7.12.2026: the card keeps its first sentence, then the shared explanation and nothing else
const NOT_ENTERED = {
  de: "Beworben, aber noch nicht als Arbeitsbemühung eingetragen.",
  fr: "Candidature envoyée, mais pas encore saisie comme recherche d'emploi.",
  en: "Applied, but not yet entered as a job search effort.",
};

test("the card on Heute says what is open, then the same explanation, without the offer to copy", () => {
  for (const language of LANGUAGES) {
    for (const [form, set] of Object.entries(SETS)) {
      const shown = inLanguage(language, () => texte.text("uebersicht.karte.rav", set));
      assert.equal(shown, `${NOT_ENTERED[language]} ${EXPLANATION[language][form]}`, `${language} ${form}`);
    }
  }
});

test("the line under Festhalten says the Job-Room entry is still open, as the header does", () => {
  const sent = {
    bewerbung: { id: "muster-ag-planer", status: "Beworben", unterlagen: "einzeln", beworben_am: "2026-11-10",
                 versand: { datum: "2026-11-10", art: "schriftlich" } },
    stellentext: "Wir suchen eine Planerin.", varianten: [], hat_anschreiben: true, eigenes_anschreiben: true,
    pdfs: { lebenslauf: "a.pdf", anschreiben: "b.pdf" },
  };
  const line = () => BewerbungLogik.schritte(sent, { rav: true }).find(step => step.id === "festhalten").meta;
  assert.deepEqual(LANGUAGES.map(language => inLanguage(language, line)),
    ["Job-Room: noch nicht eingetragen", `Job-Room${NBSP}: pas encore saisie`, "Job-Room: not entered yet"]);
});

test("«Job-Room offen» is gone from the catalog, «Im Job-Room eingetragen» stays for the history", () => {
  const keys = new Set(catalogEntries().map(({ key }) => key));
  assert.equal(keys.has("Job-Room offen"), false);
  assert.equal(keys.has("Im Job-Room eingetragen"), true);
});
