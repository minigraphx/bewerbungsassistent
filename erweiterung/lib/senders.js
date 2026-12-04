// Who may talk to the service worker: the popup of the extension and the page of the running app.
// The content script runs on every port of 127.0.0.1 (match patterns ignore the port), so a page there is
// only trusted when its origin is the app that proved itself on its server, or that Native Messaging reports (#407).

import { isRavPage } from './rav.js';

/** What the popup and the app page may ask for. */
export const ALLOWED = {
  popup: new Set(['suche-starten', 'suche-stoppen', 'status', 'app-oeffnen', 'app-warten', 'seite-pruefen', 'seite-speichern',
    'code-verbinden']),
  app: new Set(['suche-starten', 'status', 'bewerben-starten', 'rav-starten', 'zugriff-erlauben', 'zugriff-abgeben', 'kununu-pruefen',
    'inserate-holen', 'kopplung-bestaetigt']),
  erlauben: new Set(['bewerben-weiter']),
  // The page on the port of a pairing by the link that waits for confirmation (#469): it may only confirm
  kopplung: new Set(['kopplung-bestaetigt']),
};

/** What a form in a tab of a run may ask for (MIN-346); the buttons of the bar only from the top frame. */
export const FORM_ACTIONS = new Set(['formular-stand', 'formular-datei', 'formular-rahmen', 'formular-ki']);
export const BAR_ACTIONS = new Set(['formular-hier', 'formular-abgeschickt', 'formular-stoppen', 'formular-ordner']);

/** The button in the tab of a search one can watch (MIN-370). */
export const WATCH_ACTION = 'suche-abbrechen';

/** What the script in the Job-Room tab of a run may ask for (MIN-347). */
export const RAV_ACTIONS = new Set(['rav-wartet', 'rav-daten', 'rav-stand', 'rav-gespeichert', 'rav-kein-formular', 'rav-eingetragen',
  'rav-ueberspringen', 'rav-stoppen', 'rav-zum-formular']);

/** The top frame of a tab on Job-Room, from this extension; the tab itself is checked by the run. */
export function isRavSender(sender, extensionId) {
  return Boolean(sender && sender.id === extensionId && sender.tab && sender.frameId === 0 && isRavPage(sender.url));
}

function origin(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * 'popup', 'erlauben' or 'app' for a trusted sender, otherwise null.
 * @param {{id?: string, url?: string, tab?: object}} sender  as chrome.runtime passes it
 * @param {string} extensionId
 * @param {string|null} appUrl  address of the running app, from `hallo`
 * @returns {'popup'|'erlauben'|'app'|null}
 */
export function senderKind(sender, extensionId, appUrl) {
  if (!sender || sender.id !== extensionId || !sender.url) return null;
  if (!sender.tab && sender.url.startsWith(`chrome-extension://${extensionId}/`)) return 'popup';
  if (sender.tab && sender.url === `chrome-extension://${extensionId}/erlauben.html`) return 'erlauben';
  if (sender.tab && appUrl && origin(sender.url) === origin(appUrl)) return 'app';
  return null;
}

/**
 * 'kopplung' for a page on the port where a pairing by the link waits for its page (#469): that port proved the
 * code, and the first hallo with the new key, so the page there belongs to the app. Before the confirmation no
 * other check can trust it, since the app gives a session only to a confirmed pairing.
 * @param {{id?: string, url?: string, tab?: object}} sender
 * @param {string} extensionId
 * @param {number|null} port  of the provisional pairing
 * @returns {'kopplung'|null}
 */
export function pairingPageKind(sender, extensionId, port) {
  if (!port || !sender || sender.id !== extensionId || !sender.tab || !sender.url) return null;
  return origin(sender.url) === `http://127.0.0.1:${port}` ? 'kopplung' : null;
}
