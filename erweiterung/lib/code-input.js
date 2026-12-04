// The popup's side of the typed code (#471, G137; docs/design/erweiterung-lokal.md, «Code zum Eintippen» and steps 14
// and 15 of «Sichtbare Schritte»): what the field accepts, and when the popup offers the code or opens its view.
// No DOM, no chrome.*; tested in tests/code-pairing.test.mjs.

export const CODE_ALPHABET = '23456789ACDEFGHJKMNPQRTVWXY';
export const CODE_LENGTH = 10;
// «Mit Code verbinden» open in the last 10 minutes opens again, as long as a code of the app counts
export const CODE_VIEW_KEY = 'code-ansicht';
export const CODE_VIEW_MS = 10 * 60 * 1000;
// Look-alikes a person may type for a character of the code
const READ_AS = { S: '5', Z: '2', B: '8', U: 'V' };
const NEVER = /[01ILO]/;
// Spaces, and hyphens of any kind: the app shows a non-breaking one, a copy may bring another
const DROPPED = /[\s-­‐-―−]/g;

/**
 * The code as the app made it, or why not: {code} with 10 characters of the alphabet, {fehler: 'zeichen'} when the
 * input holds a character no code has (0, 1, I, L, O or anything else), {fehler: 'laenge', anzahl} otherwise.
 */
export function readCode(input) {
  const plain = [...String(input || '').replace(DROPPED, '').toUpperCase()].map((char) => READ_AS[char] || char).join('');
  if (NEVER.test(plain)) return { fehler: 'zeichen' };
  if (plain.length !== CODE_LENGTH) return { fehler: 'laenge', anzahl: plain.length };
  if ([...plain].some((char) => !CODE_ALPHABET.includes(char))) return { fehler: 'zeichen' };
  return { code: plain };
}

/** Whether the view was open recently enough to open again, from the time kept in storage.session. */
export function reopens(since, now) {
  return typeof since === 'number' && now - since >= 0 && now - since < CODE_VIEW_MS;
}

/**
 * What the popup shows for the app's state (step 14): the view to type the code ('code', with the line above it), or
 * the notice ('hinweis') with «Mit Code verbinden» as the quiet last button, as the primary one after 40 seconds
 * without a pairing, or not at all while no app runs or while it opens.
 * @param {{zustand: string, gekoppelt: boolean, view: string|null, os: string, reopened: boolean}} state
 * @returns {{show: 'code'|'hinweis', offer: 'leise'|'zuerst'|null, intro: 'linux'|'unsicher'|null}}
 */
export function codeOffer({ zustand, gekoppelt, view, os, reopened }) {
  if (zustand !== 'nicht-gekoppelt' || view === 'wartet') return { show: 'hinweis', offer: null, intro: null };
  // The notice behind the view offers it too, for when «Abbrechen» returns there: first once the link did not work
  // or was not safe (UI/UX ruling on #471)
  const offer = view === 'nicht-geklappt' || view === 'unsicher' ? 'zuerst' : 'leise';
  if (view === 'unsicher') return { show: 'code', offer, intro: 'unsicher' };
  if (os === 'linux' && !gekoppelt) return { show: 'code', offer: null, intro: 'linux' };
  return { show: reopened ? 'code' : 'hinweis', offer, intro: null };
}
