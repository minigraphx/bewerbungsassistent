// What the popup shows (MIN-369): the words of the text set, the last search, the portals of a running search and the
// rating of the open page. No DOM; tested in tests/popup.test.mjs.
import { popupWords } from './popup-words.js';
import { stepText } from './progress.js';
import { portalName } from './queries.js';
import { stageName } from './register-status.js';
import { runFailure } from './run-notes.js';

/** The text set follows the setup of the app: an apprenticeship is always du, a job Sie unless du was chosen. */
export function textSet(plan) {
  if (plan && plan.art === 'lehrstelle') return 'lehrstelle-du';
  return plan && plan.anrede === 'du' ? 'stelle-du' : 'stelle-sie';
}

/**
 * The words of a text set in the popup's language (#547).
 * @param {string} set  from textSet
 * @param {string} [language]  the popup's language; German without one
 */
export function words(set, language) {
  const { sets } = popupWords(language);
  return sets[set] || sets['stelle-sie'];
}

const MINUTE_MS = 60000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function dayWord(date, now, said) {
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / DAY_MS);
  if (days === 0) return said.today;
  if (days === 1) return said.yesterday;
  return said.onDay(date.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }));
}

/**
 * The line under „Stellen suchen“ after a run: „Letzte Suche heute, 08:12 · 12 neue Treffer“. Empty without a finished run.
 * @param {{zustand: string, ende?: string, beginn?: string, ergebnis?: object, fehler?: string}|null} run
 * @param {Date} [now]
 * @param {string} [language]  the popup's language; German without one
 */
export function lastSearch(run, now = new Date(), language = 'de') {
  const said = popupWords(language);
  if (!run) return { text: '', problem: false };
  if (run.zustand === 'fehler') return { text: runFailure(run.fehler, language) || said.lastFailed, problem: true };
  if (run.zustand !== 'fertig') return { text: '', problem: false };
  const when = new Date(run.ende || run.beginn);
  const time = when.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
  const fresh = Object.values((run.ergebnis && run.ergebnis.portale) || {}).reduce((sum, p) => sum + (p.neu || 0), 0);
  const stopped = run.ergebnis && run.ergebnis.abgebrochen ? said.stopped : '';
  return { text: said.lastSearch(dayWord(when, now, said), time, stopped, said.newHits(fresh)), problem: false };
}

// The row of the running portal is the only place the popup shows the step, so it carries the whole line (G43).
const currentText = (step, language) => stepText(step, language) || popupWords(language).rowStarting;

/** The portals of the plan in their order; further sites at the end, as the search runs them. */
export function planPortals(plan) {
  if (!plan) return [];
  return [...(plan.portale || []), ...(plan.weitere_seiten || []).map((site) => site.portal)];
}

/**
 * One row per portal while a search runs: the portals before the current one are done, the ones after it wait.
 * Without a plan (the app did not answer) only the current portal is known.
 * @returns {Array<{name: string, state: 'done'|'current'|'waiting', text: string}>}
 */
export function portalRows(plan, run, language = 'de') {
  const said = popupWords(language);
  if (!run || run.zustand !== 'laeuft') return [];
  const step = run.schritt || { phase: 'start' };
  const names = planPortals(plan);
  if (step.portal && !names.includes(step.portal)) names.push(step.portal);
  const current = step.portal ? names.indexOf(step.portal) : -1;
  // shown by the portal's display name (#513), matched by its key
  return names.map((key, index) => {
    const name = portalName(key);
    if (index < current) return { name, state: 'done', text: said.rowDone };
    if (index === current) return { name, state: 'current', text: currentText(step, language) };
    return { name, state: 'waiting', text: said.rowWaiting };
  });
}

export function noteWord(note, language) {
  const [veryWell, well, barely, poorly] = popupWords(language).noteWords;
  if (note >= 5.5) return veryWell;
  if (note >= 4.5) return well;
  if (note >= 4) return barely;
  return poorly;
}

const SCALE = 6;

function note(value, name, language) {
  const number = Number(value);
  const word = noteWord(number, language);
  return {
    name, text: String(number), filled: Math.max(0, Math.min(SCALE, Math.floor(number))), half: number % 1 >= 0.5,
    word, label: popupWords(language).noteLabel(name, number, SCALE, word),
  };
}

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
const listText = (label, items, said) => (items && items.length ? `${label}${said.language === 'fr' ? NBSP : ''}: ${items.join(', ')}.` : '');

/**
 * The rating of the open page as in the design: note(s) with boxes and word, what fits and what is missing.
 * @param {{note: number, beruf_note?: number, passt?: string[], haken?: string[], neue_luecken?: string[], unsicher?: string}} rating
 * @param {boolean} apprenticeship
 * @param {string} [language]  the popup's language; German without one
 */
export function ratingView(rating, apprenticeship, language = 'de') {
  const said = popupWords(language);
  const notes = apprenticeship && rating.beruf_note
    ? [note(rating.beruf_note, said.occupation, language), note(rating.note, said.apprenticeship, language)]
    : [note(rating.note, '', language)];
  const missing = [...(rating.haken || []), ...(rating.neue_luecken || [])];
  return {
    notes,
    text: [listText(said.fits, rating.passt, said), listText(said.missing, missing, said)].filter(Boolean).join(' '),
    unsure: rating.unsicher ? said.unsure(rating.unsicher) : '',
  };
}

/** The line after saving the open page: saved, or already in the register with its stage. */
export function savedLine(answer, language) {
  const { firma, stelle, status } = answer.bewerbung;
  const said = popupWords(language);
  return answer.neu ? said.saved(firma, stelle) : said.exists(firma, stelle, stageName(status, language));
}
