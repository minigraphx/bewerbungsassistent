// Shared cases for the pages without a switched-off AI feature (G134, #599): the states of GET /api/ki/status, the
// app language and the words each language must show. Not a test file itself.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const Texte = require("../seiten/texte.js");

const SPRACHEN = path.join(__dirname, "..", "sprachen");
const KEYS = ["vorbefuellen", "suche", "bewerten", "entwuerfe", "anschreiben_pruefen", "lebenslauf", "formulare",
  "weitere_seiten", "fragen"];
const NBSP = String.fromCharCode(0xa0);  // the narrow space French puts inside «» and before a colon

/** A state as GET /api/ki/status gives it (routes_ai._settings_fields): «An», «Aus» or «Benutzerdefiniert» with `off`. */
function aiState(mode, off = []) {
  const on = key => mode === "an" || (mode === "benutzerdefiniert" && !off.includes(key));
  return { einwilligung: { erteilt: true }, eingerichtet: true, eigener_schluessel: true,
    ki_einstellungen: { modus: mode, ausgeschaltet: off, benutzerdefiniert_gespeichert: mode === "benutzerdefiniert" },
    funktionen: Object.fromEntries(KEYS.map(key => [key, on(key)])) };
}

/** Run `run` with the app in `language`, from the catalog files as the server sends them. */
async function inLanguage(language, run) {
  if (language === "de") return run();
  const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) saetze[key.slice("texte:".length)] = entry[language];
    else texte[key] = entry[language];
  }
  Texte.setzeSprache(language, { sprache: language, texte, saetze });
  try { return await run(); } finally { Texte.setzeSprache(); }
}

// The words written out by hand, so a test does not read them back from the code it checks
const NAMES = {
  de: { suche: "Suche verbessern", bewerten: "Stellen bewerten", entwuerfe: "Entwürfe für Anschreiben und Dossier",
    anschreiben_pruefen: "Anschreiben prüfen", lebenslauf: "Vorschläge für den Lebenslauf", vorbefuellen: "Angaben vorbefüllen",
    weitere_seiten: "Weitere Seiten", fragen: "Fragen an die KI" },
  fr: { suche: "Améliorer la recherche", bewerten: "Évaluer des offres", entwuerfe: "Brouillons de lettre et de dossier",
    anschreiben_pruefen: "Vérifier des lettres de motivation", lebenslauf: "Suggestions pour le CV",
    vorbefuellen: "Préremplir les informations", weitere_seiten: "Autres pages", fragen: "Questions à l'IA" },
  en: { suche: "Improving the search", bewerten: "Rating jobs", entwuerfe: "Drafts of cover letter and dossier",
    anschreiben_pruefen: "Checking cover letters", lebenslauf: "Suggestions for the CV", vorbefuellen: "Prefilling details",
    weitere_seiten: "Other pages", fragen: "Ask the AI" },
};
const LINK = { de: "In den Einstellungen ändern", fr: "Modifier dans les paramètres", en: "Change in the settings" };
const AND = { de: " und ", fr: " et ", en: ", and " };

/** The line at a feature's spot under «Benutzerdefiniert». */
function spotText(language, key) {
  const name = NAMES[language][key];
  return { de: `Die KI ist für «${name}» ausgeschaltet.`, fr: `L'IA est désactivée pour «${NBSP}${name}${NBSP}».`,
    en: `The AI is off for “${name}”.` }[language];
}

/** The list as Intl.ListFormat joins it in each language: «a, b und c», «a, b et c», «a, b, and c». */
function listOf(language, keys) {
  const names = keys.map(key => NAMES[language][key]);
  if (names.length === 1) return names[0];
  if (names.length === 2) return names.join(language === "en" ? " and " : AND[language]);
  return `${names.slice(0, -1).join(", ")}${AND[language]}${names.at(-1)}`;
}

/** The one line of a page under «Aus». */
function pageText(language, keys) {
  const list = listOf(language, keys);
  return { de: `Die KI ist ausgeschaltet. Ohne sie nicht verfügbar: ${list}.`,
    fr: `L'IA est désactivée. Indisponible sans elle${NBSP}: ${list}.`,
    en: `The AI is off. Not available without it: ${list}.` }[language];
}

const LANGUAGES = ["de", "fr", "en"];
const SETS = ["stelle-sie", "stelle-du"];

module.exports = { KEYS, aiState, inLanguage, NAMES, LINK, spotText, pageText, listOf, LANGUAGES, SETS };
