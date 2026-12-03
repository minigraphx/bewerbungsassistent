// «App öffnen» from the popup (#409, G130; docs/design/erweiterung-lokal.md, «Wenn die App nicht läuft» and steps 7–11
// of «Sichtbare Schritte»). The extension cannot start a program; the popup opens the app's link with window.open,
// the only way the browser offers to always allow it (#404), and the service worker probes for up to 40 seconds.
// No DOM, no chrome.*; tested in tests/app-start.test.mjs.

export const START_KEY = 'app-start'; // in chrome.storage.session: {zustand: 'wartet'|'gefunden'|'still', seit}
export const START_WAIT_MS = 40000; // as START_TIMEOUT of the native host
export const PROBE_EVERY_MS = 2000;
const BROWSERS = ['chrome', 'edge'];

/** The app's link for this browser; `pair` asks the app for its page, where the extension pairs without a click. */
export function openLink(browser, pair) {
  const name = BROWSERS.includes(browser) ? browser : 'chrome';
  return `bewerbungsbegleiter://oeffnen?browser=${name}${pair ? '&koppeln=1' : ''}`;
}

/**
 * 'verbunden': a paired app proved itself, or an app older than 0.4 answers over Native Messaging and runs.
 * 'nicht-gekoppelt': an app of 0.4 or later runs but does not know this extension. 'nicht-offen': no app runs.
 */
export function appState({ proven, serverRunning, nativeApp }) {
  if (proven) return 'verbunden';
  if (serverRunning) return 'nicht-gekoppelt';
  return nativeApp ? 'verbunden' : 'nicht-offen';
}

/** What the popup shows of a start: 'wartet' within the 40 seconds, 'still' after them, null without one. */
export function startView(start, now) {
  if (!start) return null;
  if (start.zustand === 'wartet') return now - start.seit < START_WAIT_MS ? 'wartet' : 'still';
  return start.zustand === 'still' ? 'still' : null;
}

/**
 * Probes until the app is reached or the 40 seconds are over, and keeps the outcome for the popup, which the browser
 * may have closed for its own dialog. An app that runs unpaired is found, and probed on while its page pairs.
 * `cancelled` turns true when a new click started the 40 seconds anew; this wait then ends with null and saves nothing.
 */
export async function waitForApp({ check, now, sleep, save, limit = START_WAIT_MS, every = PROBE_EVERY_MS, cancelled = () => false }) {
  const since = now();
  await save({ zustand: 'wartet', seit: since });
  let state = await check();
  while (state !== 'verbunden' && now() - since < limit) {
    if (cancelled()) return null;
    await sleep(every);
    state = await check();
  }
  if (cancelled()) return null;
  await save({ zustand: state === 'nicht-offen' ? 'still' : 'gefunden', seit: since });
  return state;
}
