// Steps shared by the search on portals and on further sites.

import { chunks } from './queries.js';

const SCREEN_SIZE = 200;
export const CANCELLED = 'Suche abgebrochen.';

// #520: why a run ended early, as a code the app and the popup turn into one catalog sentence
export const REASONS = Object.freeze({ timeout: 'timeout', changed: 'seite-geaendert', unknown: 'unbekannt' });

/**
 * The code for an error that ended a run early. The raw text stays out of the summary; support finds it in the log
 * of the extension's service worker.
 */
export function reasonOf(portal, error) {
  const grund = error.changed ? REASONS.changed : (error.timeout ? REASONS.timeout : REASONS.unknown);
  console.warn(`${portal}: search ended early (${grund}): ${error.message}`);
  return grund;
}

export function stopIfCancelled(deps) {
  if (deps.cancelled?.()) throw Object.assign(new Error(CANCELLED), { cancelled: true });
}

/** Which of the found hits the app wants with their full text, those near the home first. */
export async function screen(found, app) {
  const wanted = [];
  const near = new Set();
  for (const part of chunks([...found.values()], SCREEN_SIZE)) {
    const answer = await app.request('POST', '/api/suche/sichten', { treffer: part });
    wanted.push(...answer.holen);
    (answer.nah || []).forEach((key) => near.add(key));
  }
  const known = wanted.filter((key) => found.has(key));
  return [...known.filter((key) => near.has(key)), ...known.filter((key) => !near.has(key))].map((key) => found.get(key));
}
