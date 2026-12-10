// The notes of a portal's run as codes (#547): the extension stores what happened as `notizen`, a list of
// {code, anzahl?, wert?, status?, host?, hoechstens?}, never as German text, and the popup and the app's page Stellen
// each turn a code into a sentence in their language. The German sentences are the texts the run wrote before, word
// for word; the app's catalog (bewerbungen/sprachen/suche.json) holds the same German keys with French and English,
// and tests/run-notes.test.mjs holds the popup's words to it. Only a text the app wrote stays text, in `problem`.
// No DOM.

import { FRENCH_NOTES, ENGLISH_NOTES } from './run-notes-fr-en.js';
import { translatePage } from './page-text.js';
import { STATUS_SENTENCES, statusClass } from './portal-status.js';

export const NOTE = Object.freeze({
  cancelled: 'abgebrochen', fallback: 'rueckfall', unknownOccupation: 'beruf-unbekannt', unknownPlace: 'ort-unbekannt',
  olderApp: 'aeltere-app', status: 'status', unknown: 'unbekannt', later: 'spaeter', unreadable: 'ohne-text',
  notLoaded: 'nicht-geladen', setAside: 'ausgesetzt', siteLater: 'seite-spaeter', skipped: 'ausgelassen',
  nothingFound: 'nichts-gefunden', noTerms: 'ohne-begriffe', noAccess: 'zugriff-fehlt', login: 'anmeldung',
  check: 'pruefung', redirect: 'weiterleitung',
});

/** The German sentence per code; {portal} and the note's values fill in. */
export const GERMAN_NOTES = Object.freeze({
  [NOTE.cancelled]: 'Suche abgebrochen.',
  [NOTE.fallback]: 'Die gründliche Suche ging diesmal nicht. Gefunden wurden nur Inserate, die den Suchbegriff genau so enthalten.',
  [NOTE.unknownOccupation]: 'Den Beruf „{wert}“ kennt {portal} nicht unter diesem Namen.',
  [NOTE.unknownPlace]: 'Den Ort „{wert}“ kennt {portal} nicht.',
  [NOTE.olderApp]: 'Die Erweiterung ist neuer als die App und sucht darum diesmal nicht auf jobscout24. Nach dem nächsten Update der App geht es wieder.',
  [NOTE.unknown]: 'Eine Suche hat nicht geklappt.',
  [NOTE.later]: '{anzahl}\u00a0weitere neue Inserate kommen bei der nächsten Suche dran.',
  [NOTE.unreadable]: '{anzahl}\u00a0Inserate ohne lesbaren Text.',
  [NOTE.notLoaded]: '{anzahl}\u00a0Inserate nicht geladen, sie kommen bei der nächsten Suche wieder.',
  [NOTE.setAside]: '{portal} liefert gerade für jede Suche dieselben Stellen. Die App sucht dort darum vorerst nicht; die anderen Portale suchen normal weiter.',
  [NOTE.siteLater]: '{anzahl}\u00a0Inserate kommen bei der nächsten Suche dran.',
  [NOTE.skipped]: '{anzahl}\u00a0Suchen ausgelassen (höchstens {hoechstens}).',
  [NOTE.nothingFound]: 'Hier wurden keine Stellen gefunden. Bitte im Browser die Seite mit den offenen Stellen öffnen und deren Adresse eintragen.',
  [NOTE.noTerms]: 'Im Suchprofil fehlen Suchbegriffe für diese Adresse.',
  [NOTE.noAccess]: 'Zugriff fehlt. Eine Seite der Erweiterung fragt danach; nach dem Erlauben nochmals suchen.',
  [NOTE.login]: '{portal} verlangt eine Anmeldung. Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen.',
  [NOTE.check]: '{portal} verlangt eine Prüfung (CAPTCHA). Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen.',
  [NOTE.redirect]: '{portal} leitet auf eine andere Seite weiter ({host}), zum Beispiel zu einer Anmeldung. Die Suche dort hört hier auf. Ist das die richtige Seite, bitte deren Adresse eintragen.',
});

// German sentences for exactly one, where the plural sentence with 1 reads wrong (UI/UX on #556, #557); the catalog has
// the same, and a no-break space keeps the number with its word, as in French and English
export const GERMAN_ONE = Object.freeze({
  [NOTE.later]: '1\u00a0weiteres neues Inserat kommt bei der nächsten Suche dran.',
  [NOTE.unreadable]: '1\u00a0Inserat ohne lesbaren Text.',
  [NOTE.notLoaded]: '1\u00a0Inserat nicht geladen, es kommt bei der nächsten Suche wieder.',
  [NOTE.siteLater]: '1\u00a0Inserat kommt bei der nächsten Suche dran.',
  [NOTE.skipped]: '1\u00a0Suche ausgelassen (höchstens {hoechstens}).',
});

// Notes of one search; the page Stellen puts «<portal>: » before them, as it did before the text of a search (#507)
export const QUERY_NOTES = Object.freeze([NOTE.cancelled, NOTE.fallback, NOTE.unknownOccupation, NOTE.unknownPlace,
  NOTE.olderApp, NOTE.unknown]);

// The popup's line after a run that the worker lost (run-state.js), and the words of a portal set aside (#498)
export const INTERRUPTED = 'Die Suche wurde unterbrochen. Was schon gefunden war, ist da.';
const SET_ASIDE = 'ausgesetzt – liefert für jede Suche dieselben Stellen. Die App versucht es bei der nächsten Suche wieder.';
const GERMAN = Object.freeze({ notes: GERMAN_NOTES, interrupted: INTERRUPTED, setAside: SET_ASIDE });
const LANGUAGES = Object.freeze({ de: GERMAN, fr: FRENCH_NOTES, en: ENGLISH_NOTES });
const wordsOf = (language) => (Object.hasOwn(LANGUAGES, language || '') ? LANGUAGES[language] : GERMAN);

/** A note with its code and values; a value that is not there stays out. */
export const note = (code, values = {}) => ({ code, ...values });

/** The note of a search's own failure: a status, an occupation or place the portal does not know, else unknown. */
export function queryNote(result, query) {
  if (Number.isInteger(result.status)) return note(NOTE.status, { status: result.status });
  if (result.code === NOTE.unknownOccupation) return note(NOTE.unknownOccupation, { wert: query.keyword || '' });
  if (result.code === NOTE.unknownPlace) return note(NOTE.unknownPlace, { wert: query.place || '' });
  return note(NOTE.unknown);
}

/** Notes said once each, in the order they came: the same problem on every search is one note. */
export function distinct(notes) {
  const seen = new Set();
  return notes.filter((item) => {
    const key = JSON.stringify(item);
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, name) => (values[name] === undefined ? all : String(values[name])));

/** The sentence of one note in `language` (German for any other), naming the portal by `name`. */
export function noteSentence(item, name, language) {
  if (item.code === NOTE.status) return statusIn(name, item.status, language);
  const words = wordsOf(language).notes;
  const one = wordsOf(language) === GERMAN && item.anzahl === 1 && Object.hasOwn(GERMAN_ONE, item.code);
  if (one) return fill(GERMAN_ONE[item.code], { ...item, portal: name });
  const text = Object.hasOwn(words, item.code) ? words[item.code] : words[NOTE.unknown];
  const chosen = typeof text === 'function' ? text(item.anzahl) : text;
  return fill(chosen, { ...item, portal: name });
}

/** The sentence for a status code, by its class, in `language`. */
export function statusIn(name, code, language) {
  const sentences = language === 'fr' || language === 'en' ? wordsOf(language).status : STATUS_SENTENCES;
  return fill(sentences[statusClass(code)], { portal: name, code });
}

/** A portal's notes as sentences in `language`. */
export const noteSentences = (notes, name, language) => (Array.isArray(notes) ? notes : []).map((item) => noteSentence(item, name, language));

/** «ausgesetzt – …» after a portal set aside, in `language`. */
export const setAsideWords = (language) => wordsOf(language).setAside;

/**
 * The text of a broken run in `language`: a lost run in the popup's words, the errors of the way to the app as the
 * extension's pages say them (page-text.js, #96); a text without French and English, like the app's own, as it came.
 */
export function runFailure(text, language) {
  return text === INTERRUPTED ? wordsOf(language).interrupted : translatePage(text, language);
}
