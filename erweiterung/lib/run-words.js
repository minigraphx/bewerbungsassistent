// The popup's words around a portal's line after a run (#520): the counts, after a stop with hits that never reached
// the app «… nicht übernommen» (#555, UI/UX ruling 10.12.2026), «nicht durchsucht» (#498), the catch-up
// sentence (G124) and the colon after the portal's name, in the popup's languages (start-words.js). French agrees in
// number, 0 and 1 in the singular (coordinator, #2427), and puts a no-break space before the colon as the app's catalog
// does. The other parts of a line stay German for now (#547). No DOM; tested in tests/portal-reason-code.test.mjs.

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
const singular = (n) => n < 2;

const WORDS = Object.freeze({
  de: Object.freeze({
    counts: (found, fresh) => `${found} gefunden, ${fresh} neu`,
    dropped: (found) => `${found} gefunden, nicht übernommen`,
    notSearched: 'nicht durchsucht',
    catchUp: 'Die nächste Suche holt die übrigen Inserate nach.',
    colon: ':',
  }),
  fr: Object.freeze({
    counts: (found, fresh) => `${found}${NBSP}${singular(found) ? 'trouvée' : 'trouvées'}, ${fresh}${NBSP}${singular(fresh) ? 'nouvelle' : 'nouvelles'}`,
    dropped: (found) => `${found}${NBSP}${singular(found) ? 'trouvée, pas reprise' : 'trouvées, pas reprises'}`,
    notSearched: 'pas parcouru',
    catchUp: 'La prochaine recherche rattrape les autres annonces.',
    colon: `${NBSP}:`,
  }),
  en: Object.freeze({
    counts: (found, fresh) => `${found}${NBSP}found, ${fresh}${NBSP}new`,
    dropped: (found) => `${found}${NBSP}found, not added`,
    notSearched: 'not searched',
    catchUp: 'The next search catches up on the other ads.',
    colon: ':',
  }),
});

/** The words of one popup language; German for any other. */
export function runWords(language) {
  return WORDS[language] || WORDS.de;
}
