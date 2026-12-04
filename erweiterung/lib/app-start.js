// «App öffnen» from the popup (#409, G130; docs/design/erweiterung-lokal.md, «Wenn die App nicht läuft» and steps 7–11
// of «Sichtbare Schritte»). The extension cannot start a program; the popup opens the app's link with window.open,
// the only way the browser offers to always allow it (#404), and the service worker probes for up to 40 seconds.
// No DOM, no chrome.*; tested in tests/app-start.test.mjs.

// in chrome.storage.session: {zustand: 'wartet'|'gefunden'|'still'|'nicht-geklappt'|'unsicher', seit}
export const START_KEY = 'app-start';
export const START_WAIT_MS = 40000; // as START_TIMEOUT of the native host
export const PROBE_EVERY_MS = 2000;
const BROWSERS = ['chrome', 'edge'];
const LINK_CODE = /^[A-Za-z0-9_-]{43}$/; // as in link-pairing.js, which the popup does not need to load

/**
 * The app's link for this browser; `pair` asks the app for its page, where the extension pairs. With a code (#469)
 * the link carries it, and the app proves it holds it; without one `koppeln=1` as before 0.4 and under Linux.
 */
export function openLink(browser, pair, code = null) {
  const name = BROWSERS.includes(browser) ? browser : 'chrome';
  if (!pair) return `bewerbungsbegleiter://oeffnen?browser=${name}`;
  const koppeln = typeof code === 'string' && LINK_CODE.test(code) ? code : '1';
  return `bewerbungsbegleiter://oeffnen?browser=${name}&koppeln=${koppeln}`;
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

const SHOWN = ['still', 'nicht-geklappt', 'unsicher'];

/**
 * What the popup shows of a start: 'wartet' within the 40 seconds, 'still' after them without an app (step 10),
 * 'nicht-geklappt' when the app ran but the link brought no pairing (step 14), 'unsicher' when the link was not safe
 * (step 19), null without one.
 */
export function startView(start, now) {
  if (!start) return null;
  if (start.zustand === 'wartet') return now - start.seit < START_WAIT_MS ? 'wartet' : 'still';
  return SHOWN.includes(start.zustand) ? start.zustand : null;
}

function outcome(state, withCode) {
  if (state === 'unsicher') return 'unsicher';
  if (state === 'nicht-offen') return 'still';
  return withCode && state !== 'verbunden' ? 'nicht-geklappt' : 'gefunden';
}

/**
 * Probes until the app is reached or the 40 seconds are over, and keeps the outcome for the popup, which the browser
 * may have closed for its own dialog. An app that runs unpaired is found, and probed on while its page pairs.
 * `cancelled` turns true when a new click started the 40 seconds anew; this wait then ends with null and saves nothing.
 * With a code in the link (`withCode`, #469) `check` also runs a round of the pairing and may say 'unsicher', which
 * ends the wait; an app still unpaired after the 40 seconds then means the link did not work.
 */
export async function waitForApp({
  check, now, sleep, save, limit = START_WAIT_MS, every = PROBE_EVERY_MS, cancelled = () => false, withCode = false,
}) {
  const since = now();
  await save({ zustand: 'wartet', seit: since });
  let state = await check();
  while (state !== 'verbunden' && state !== 'unsicher' && now() - since < limit) {
    if (cancelled()) return null;
    await sleep(every);
    state = await check();
  }
  if (cancelled()) return null;
  await save({ zustand: outcome(state, withCode), seit: since });
  return state;
}
