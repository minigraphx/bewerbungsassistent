// The popup's words (#547): the search part, its last line and progress, the plan, the open page and its rating, in
// the popup's language (start-words.popupLanguage). These are the German ones, word for word as before; French and
// English in popup-words-fr.js and popup-words-en.js. The words of «App öffnen» stay in start-words.js and a portal's
// run line in run-words.js. No DOM; tested in tests/popup-languages.test.mjs.

import { ENGLISH } from './popup-words-en.js';
import { FRENCH } from './popup-words-fr.js';

const NBSP = String.fromCharCode(0xa0); // number and unit never part (#339); a char code, so no file holds the raw character
const newHits = (n) => (n === 1 ? '1 neuer Treffer' : `${n} neue Treffer`);
const KEEP_DU = 'Du kannst den Browser weiter benutzen. Der Tab der Suche bleibt offen.';

const GERMAN = Object.freeze({
  language: 'de',
  // the page's fixed words (popup.html)
  searchAbort: 'Suche abbrechen',
  searchStart: 'Suche starten',
  thisPage: 'Diese Seite',
  correct: 'Angaben korrigieren',
  jobLabel: 'Stelle',
  companyLabel: 'Firma',
  ratingFoot: 'Einschätzung der KI, kann sich irren',
  openHits: 'Treffer in der App ansehen',
  stopping: 'Die Suche hört nach dem laufenden Schritt auf.',
  // per text set (popup-view.textSet)
  sets: Object.freeze({
    'stelle-sie': { title: 'Stellen suchen', keepBrowsing: 'Sie können den Browser weiter benutzen. Der Tab der Suche bleibt offen.',
      noAd: 'Auf dieser Seite ist keine Stellenanzeige erkannt.', save: 'Stelle speichern', check: 'Stelle prüfen' },
    'stelle-du': { title: 'Stellen suchen', keepBrowsing: KEEP_DU, noAd: 'Auf dieser Seite ist keine Stellenanzeige erkannt.',
      save: 'Stelle speichern', check: 'Stelle prüfen' },
    'lehrstelle-du': { title: 'Lehrstellen suchen', keepBrowsing: KEEP_DU, noAd: 'Auf dieser Seite ist keine Lehrstelle erkannt.',
      save: 'Lehrstelle speichern', check: 'Lehrstelle prüfen' },
  }),
  // the line after a run
  today: 'heute',
  yesterday: 'gestern',
  onDay: (day) => `am ${day}`,
  stopped: ' (abgebrochen)',
  newHits,
  lastSearch: (day, time, stopped, hits) => `Letzte Suche ${day}, ${time}${stopped} · ${hits}`,
  lastFailed: 'Die letzte Suche ist abgebrochen.',
  // a running search
  rowDone: 'fertig',
  rowWaiting: 'wartet',
  rowStarting: 'startet',
  position: (n, total) => `Suche ${n} von ${total}`,
  stage: (stage, stages) => `, Etappe ${stage} von ${stages}`,
  place: (where) => ` in ${where}`,
  seconds: (n) => `${n}${NBSP}${n === 1 ? 'Sekunde' : 'Sekunden'}`,
  searching: (term, place) => `suche „${term}“${place}, `,
  page: (page, found) => `Seite ${page}${found === undefined ? '' : ` (${found} bisher)`}`,
  pause: (stage, stages, left) => `Pause vor Etappe ${stage} von ${stages}, noch ${left}`,
  reading: (n, of) => `lese Inserat ${n} von ${of}`,
  starting: 'Suche startet …',
  failed: 'Die Suche ist abgebrochen.',
  stoppedAt: (n) => `Abgebrochen: ${newHits(n).replace('neuer', 'neue')} bis dahin.`,
  done: (n) => `Fertig: ${newHits(n).replace('neuer', 'neue')}.`,
  // the plan before a search
  offers: Object.freeze({
    lehrstelle: 'Lehrstellen suchen', schnupperlehre: 'Schnupperlehren suchen',
    'lehrstelle+schnupperlehre': 'Lehrstellen und Schnupperlehren suchen',
  }),
  jobsButton: 'Stellen suchen',
  noPlan: 'Sucht nach dem Suchprofil auf den passenden Portalen. Die Treffer gehen in die App.',
  and: ' und ',
  planText: (portals, du) => `Sucht auf ${portals} nach ${du ? 'deinem' : 'dem'} Suchprofil. Die Treffer gehen in die App.`,
  // the open page
  unreadable: 'Diese Seite lässt sich nicht lesen. Falls sie noch lädt: kurz warten und die Erweiterung nochmals öffnen.',
  markHint: 'Den Inseratstext markieren und nochmals versuchen.',
  saved: (firma, stelle) => `In der App gespeichert: ${firma} – ${stelle}.`,
  exists: (firma, stelle, status) => `Gibt es schon: ${firma} – ${stelle} (${status}).`,
  appSilent: 'Die App antwortet nicht.',
  jobUnknown: 'Stelle unbekannt',
  companyUnknown: 'Firma unbekannt',
  checking: 'KI prüft die Stelle …',
  saving: 'Wird gespeichert …',
  // its rating
  noteWords: Object.freeze(['passt sehr gut', 'passt gut', 'passt knapp', 'passt wenig']),
  noteLabel: (name, note, scale, word) => `${name ? `${name}: ` : ''}Note ${note} von ${scale}, ${word}`,
  occupation: 'Beruf',
  apprenticeship: 'Lehrstelle',
  fits: 'Passt',
  missing: 'Fehlt',
  unsure: (why) => `Note unsicher: ${why}`,
  inRegister: (firma, stelle, status) => `Schon im Register: ${firma} – ${stelle} (${status})`,
  noteTitle: (note) => `Note ${note}`,
  catches: 'Haken',
  newGaps: 'Neue Lücken',
  odd: (list) => `Auffällig im Inserat, von der KI nicht befolgt: ${list}`,
  enterJob: 'Bitte die Stelle eintragen.',
  enterCompany: 'Bitte die Firma eintragen.',
  wholePage: 'Gelesen wurde der Text der ganzen Seite. Genauer wird es, wenn nur der Inseratstext markiert ist.',
});

const LANGUAGES = Object.freeze({ de: GERMAN, fr: FRENCH, en: ENGLISH });

/** The popup's words in `language`; German for any other or none. */
export function popupWords(language) {
  return Object.hasOwn(LANGUAGES, language || '') ? LANGUAGES[language] : GERMAN;
}
