// Progress and result of a run as short lines for the popup, in the popup's language (#520, #547): the words in
// popup-words.js, a portal's line after a run in run-words.js and run-notes.js. German without a language.
import { popupWords } from './popup-words.js';
import { problemSentences, reasonSentence } from './portal-status.js';
import { portalName } from './queries.js';
import { noteSentences, runFailure, setAsideWords } from './run-notes.js';
import { runWords } from './run-words.js';

/** Where a search stands among all of its portal (G43): „Suche 32 von 67, Etappe 2 von 3“; empty from an older run. */
export function position(step, language) {
  if (!step.abfragen) return '';
  const said = popupWords(language);
  const stage = step.etappen > 1 ? said.stage(step.etappe, step.etappen) : '';
  return `${said.position(step.nummer, step.abfragen)}${stage}`;
}

/** „ in Bern“ for the place being searched (G43); empty for a query without place or from an older run. */
export function place(step, language) {
  return step.ort ? popupWords(language).place(step.ort) : '';
}

// An older extension reports a search step without term or count, so each part stays out when it is missing.
// Number and unit never part at the end of a line (#339), as in the app's cost lines (popup-words.js).
const STEPS = {
  suche: (s, said, language) => [
    `${s.stichwort ? said.searching(s.stichwort, place(s, language)) : ''}${said.page(s.seite, s.gefunden)}`,
    position(s, language),
  ].filter(Boolean).join(' · '),
  pause: (s, said) => said.pause(s.etappe, s.etappen, said.seconds(s.sekunden)),
  texte: (s, said) => said.reading(s.fertig + 1, s.von),
};

/**
 * What the current portal does right now, without its name: the popup shows it in the portal's row, after the name.
 * @param {object} step
 * @param {string} [language]  the popup's language; German without one
 * @returns {string} empty for a step that has not reached a portal yet
 */
export function stepText(step, language) {
  const text = STEPS[step.phase];
  return text ? text(step, popupWords(language), language) : '';
}

// G124: after a fallback the portal counts as not searched, so the next run reads back further. The app's page says so
// with its own catch-up line (#208); the popup has none, so it says it here, in its language (run-words.js).
// #513: each reason ends as a sentence before the next. A text the app wrote stays as it came (`problem`); what the run
// noted comes as codes (#547) and is worded in the popup's language.
function notesText(key, portal, language) {
  const name = portalName(key);
  const text = portal.problem ? problemSentences(key, portal.problem, name) : '';
  return [text, ...noteSentences(portal.notizen, name, language)].filter(Boolean).join(' ');
}

// #555 (UI/UX ruling): hits dropped by a stop come back in the next run, so the line says so, once, as after a fallback
const catchesUp = (portal) => Boolean(portal.rueckfall || dropped(portal));

function problemText(key, portal, words, language) {
  const text = notesText(key, portal, language);
  return catchesUp(portal) ? `${text} ${words.catchUp}` : text;
}

// #520: the sentence for the reason code first, then the run's other notes, then the catch-up sentence
function reasonText(key, portal, words, language) {
  const name = portalName(key);
  return [reasonSentence(name, portal.grund, language), notesText(key, portal, language), catchesUp(portal) ? words.catchUp : '']
    .filter(Boolean).join(' ');
}

const hasNotes = (portal) => Array.isArray(portal.notizen) && portal.notizen.length > 0;
// #555: stopped with hits that never reached the app; «0 neu» would read as if the app knew them all
const dropped = (portal) => Boolean(portal.nicht_uebernommen) && portal.treffer > 0;
const hasProblem = (portal) => Boolean(portal.problem || portal.grund || hasNotes(portal));

/**
 * Stopped before any search of it ended and without a hit: «0 gefunden» would claim a search that found nothing.
 * The run lists each search that ran to its end in `abfragen`, none too (G103); a run without that list keeps counts.
 */
const notSearched = (portal) => hasProblem(portal) && !portal.treffer && Array.isArray(portal.abfragen)
  && portal.abfragen.length === 0;

// #528: only a portal that was not searched is an error; one that searched and stopped early is a warning, as in the app
// UI/UX on #547: a portal set aside is a warning too; it stopped on purpose and the next run tries it again
const levelOf = (portal) => (!hasProblem(portal) ? '' : portal.ausgesetzt ? 'hinweis' : notSearched(portal) ? 'fehler' : 'hinweis');

function portalLine(key, portal, language) {
  const name = portalName(key);
  const words = runWords(language);
  // #498: a portal set aside for answering every search alike has no counts worth showing; the next run tries again
  if (portal.ausgesetzt) return `${name}${words.colon} ${setAsideWords(language)}`;
  const counts = notSearched(portal) ? words.notSearched
    : dropped(portal) ? words.dropped(portal.treffer) : words.counts(portal.treffer, portal.neu);
  const head = `${name}${words.colon} ${counts}`;
  // #520: «{portal}: {n} gefunden, {m} neu. {Satz}»
  if (portal.grund) return `${head}. ${reasonText(key, portal, words, language)}`;
  return `${head}${hasProblem(portal) ? ` – ${problemText(key, portal, words, language)}` : ''}`;
}

/**
 * @param {{zustand: string, schritt?: object, ergebnis?: object, fehler?: string}} run
 * @param {string} [language] the popup's language (start-words.js); German without one
 * @returns {{step: string, portals: Array<{text: string, problem: boolean, level: ''|'hinweis'|'fehler'}>,
 *   hints: string[]}} `level` is the colour of a line with a problem (#528)
 */
export function describeRun(run, language = 'de') {
  const said = popupWords(language);
  if (run.zustand === 'fehler') return { step: runFailure(run.fehler, language) || said.failed, portals: [], hints: [] };
  if (run.zustand === 'laeuft') {
    const step = run.schritt || { phase: 'start' };
    const text = stepText(step, language);
    return { step: text ? `${portalName(step.portal)}${runWords(language).colon} ${text}` : said.starting, portals: [], hints: [] };
  }
  const result = run.ergebnis || { portale: {}, hinweise: [] };
  const entries = Object.entries(result.portale || {});
  const fresh = entries.reduce((sum, [, p]) => sum + (p.neu || 0), 0);
  return {
    step: result.abgebrochen ? said.stoppedAt(fresh) : said.done(fresh),
    portals: entries.map(([name, p]) => ({ text: portalLine(name, p, language), problem: hasProblem(p), level: levelOf(p) })),
    hints: result.hinweise || [],
  };
}

/**
 * What the popup says about the search before it starts: the plan is known only while the app runs.
 * Before a long run it adds what the app announces (G43): searches, stages and the rough duration.
 * @param {{art?: string, portale?: string[], umfang?: {lang: boolean, text: string}}|null} plan
 * @param {string} [language]  the popup's language; German without one
 * @returns {{button: string, text: string}}
 */
export function describePlan(plan, language) {
  const said = popupWords(language);
  if (!plan) return { button: said.searchStart, text: said.noPlan };
  const sites = (plan.weitere_seiten || []).map((site) => site.portal);
  const portals = [...(plan.portale || []).map(portalName), ...sites].join(', ').replace(/, ([^,]*)$/, `${said.and}$1`);
  const long = plan.umfang?.lang ? ` ${plan.umfang.text}` : '';
  const apprenticeship = plan.art === 'lehrstelle';
  const button = apprenticeship ? said.offers[(plan.angebote || []).join('+')] || said.offers.lehrstelle : said.jobsButton;
  return { button, text: `${said.planText(portals, apprenticeship)}${long}` };
}
