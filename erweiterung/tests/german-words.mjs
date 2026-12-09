// Finds German in a French or English text of the extension (#96): umlauts, ß, and common German words. Names stay
// German on purpose (the app, Job-Room, the portals) and are left out before the search. Used by the tests per language.

const NAMES = ['Bewerbungsbegleiter', 'Job-Room', 'kununu', 'jobs.ch', 'jobscout24.ch', 'ictjobs.ch', 'yousty.ch', 'berufsberatung.ch'];
const GERMAN_LETTERS = /[äöüÄÖÜß„]/;
// Words that are not also French or English: «du», «hier», «die», «am», «an», «in» and «so» stay out
const GERMAN_WORDS = new Set([
  'der', 'das', 'und', 'oder', 'nicht', 'kein', 'keine', 'bitte', 'ist', 'sind', 'ein', 'eine', 'mit', 'für', 'von',
  'zu', 'im', 'auf', 'aus', 'bei', 'nach', 'noch', 'auch', 'nur', 'sie', 'dich', 'dir', 'ihnen', 'ihre', 'ihren',
  'wird', 'werden', 'kann', 'können', 'selbst', 'bleibt', 'bleiben', 'weiter', 'schon', 'dann', 'danach', 'hier',
  'seite', 'formular', 'datei', 'dateien', 'feld', 'felder', 'leiste', 'suche', 'bewerbung', 'bewerbungen', 'eintrag',
  'ordner', 'abgeschickt', 'ausfüllen', 'ausgefüllt', 'offen', 'eingetragen', 'überspringen', 'beenden', 'fehlt',
  'erlaubnis', 'erweiterung', 'stellen', 'lehrstellen', 'firma', 'tab', 'ja', 'wählen', 'prüfen', 'entwurf',
  // the stages of the register (#547), as the app stores them
  'gemerkt', 'bewerben', 'beworben', 'gespräch', 'absage', 'zusage', 'verworfen', 'zurückgezogen',
  // the run errors of the app connection (#547)
  'läuft', 'antwortet', 'verbindung', 'unterbrochen', 'fehler',
]);
// «hier» and «tab» are words in French and English too; only checked where the language has no such word
const ALSO_FRENCH = new Set(['hier']);
const ALSO_ENGLISH = new Set(['tab']);

/** The German words found in `text`, which is in `language` (fr or en); empty when there are none. */
export function germanIn(text, language) {
  let rest = String(text);
  for (const name of NAMES) rest = rest.split(name).join(' ');
  const found = GERMAN_LETTERS.test(rest) ? [rest.match(GERMAN_LETTERS)[0]] : [];
  const skip = language === 'fr' ? ALSO_FRENCH : ALSO_ENGLISH;
  for (const word of rest.toLowerCase().match(/[\p{L}]+/gu) || []) {
    if (GERMAN_WORDS.has(word) && !skip.has(word)) found.push(word);
  }
  return found;
}

/** Every string inside a value, also in nested objects and arrays. */
export function textsOf(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (value && typeof value === 'object') return Object.values(value).flatMap(textsOf);
  return [];
}
