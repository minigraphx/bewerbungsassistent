// A portal's problem as plain sentences for the popup (#513, UI/UX 5.12.2026): the same rule as the app's page Stellen
// (#507, bewerbungen/seiten/portal-status.js). The extension cannot load the app's pages or catalog, so it keeps the
// German sentences here; tests/popup-problem-line.test.mjs holds them byte for byte to the app's. The status sentences
// stay German; the reason sentences (#520) come in the popup's language, held to the app's catalog by
// tests/portal-reason-code.test.mjs.

// Adapters throw «Antwort {code}» for an HTTP status (portals/common.js); what follows the code stays as text.
const STATUS = /^Antwort (\d{3})(?:\s+([\s\S]*))?$/;
const SENTENCE_END = /[.!?]$/;
const TOO_MANY_REQUESTS = 429;
const REFUSED = [401, 403];
const NOT_FOUND = [404, 410];
const SERVER_ERRORS = [500, 599];

/** The app's German sentences per class of status code, in the order its `sentence` tries them. */
export const STATUS_SENTENCES = Object.freeze({
  server: 'Die Seite von {portal} hat gerade ein Problem (Fehler {code}).',
  tooMany: '{portal} lässt gerade keine weiteren Anfragen zu (Fehler 429).',
  refused: '{portal} hat die Anfrage abgelehnt (Fehler {code}).',
  notFound: '{portal} hat die Seite nicht gefunden (Fehler {code}).',
  other: '{portal} hat mit Fehler {code} geantwortet.',
});

const fill = (text, portal, code) => text.replaceAll('{portal}', portal).replaceAll('{code}', String(code));

/** The class of a status code: server, tooMany, refused, notFound or other. */
export function statusClass(code) {
  if (code >= SERVER_ERRORS[0] && code <= SERVER_ERRORS[1]) return 'server';
  if (code === TOO_MANY_REQUESTS) return 'tooMany';
  if (REFUSED.includes(code)) return 'refused';
  if (NOT_FOUND.includes(code)) return 'notFound';
  return 'other';
}

/** The sentence for a portal's status code, by its class. */
export function statusSentence(portal, code) {
  return fill(STATUS_SENTENCES[statusClass(code)], portal, code);
}

// French puts a no-break space before «;», as the app's catalog does; a char code, so no file holds the raw character
const NBSP = String.fromCharCode(0xa0);

/** Why a portal's run ended early (#520): the app's German sentence per reason code, `unknown` for any other code. */
export const REASON_SENTENCES = Object.freeze({
  timeout: 'Die Seite von {portal} hat zu lange nicht geantwortet.',
  'seite-geaendert': 'Die Seite von {portal} hat sich verändert; die App konnte dort nicht fertig suchen.',
  unknown: 'Die Suche auf {portal} hat nicht geklappt.',
});

const REASON_TRANSLATIONS = Object.freeze({
  de: REASON_SENTENCES,
  fr: Object.freeze({
    timeout: 'Le site de {portal} a mis trop de temps à répondre.',
    'seite-geaendert': `Le site de {portal} a changé${NBSP}; l'app n'a pas pu y terminer la recherche.`,
    unknown: "La recherche sur {portal} n'a pas abouti.",
  }),
  en: Object.freeze({
    timeout: '{portal} took too long to respond.',
    'seite-geaendert': 'The {portal} site has changed; the app could not finish searching there.',
    unknown: "The search on {portal} didn't work.",
  }),
});

const KNOWN_REASONS = ['timeout', 'seite-geaendert'];

/** The sentence for a reason code in a popup language (German for any other); any other code gets the general one. */
export function reasonSentence(portal, code, language = 'de') {
  const sentences = REASON_TRANSLATIONS[language] || REASON_SENTENCES;
  return sentences[KNOWN_REASONS.includes(code) ? code : 'unknown'].replaceAll('{portal}', portal);
}

/** The text as a sentence: a full stop unless it ends in one, or in «!» or «?». */
export const asSentence = (text) => (!text || SENTENCE_END.test(text) ? text : `${text}.`);

// The popup's line names the portal before the dash, so a reason of its own goes without the name (UI/UX on #513).
function reason(name, text) {
  const found = STATUS.exec(text);
  if (!found) return asSentence(text);
  return [statusSentence(name, Number(found[1])), asSentence(found[2] || '')].filter(Boolean).join(' ');
}

/**
 * A portal's stored problem as sentences. Each reason starts with «<portal>: », the key it is stored by, so the text
 * splits at exactly that; what stands before the first one stays as it is, ending as a sentence. Status sentences
 * name the portal by `name`, as the popup shows it.
 */
export function problemSentences(portal, text, name = portal) {
  const [before, ...reasons] = String(text).trim().split(`${portal}: `);
  return [asSentence(before.trim()), ...reasons.map((part) => reason(name, part.trim()))].filter(Boolean).join(' ');
}
