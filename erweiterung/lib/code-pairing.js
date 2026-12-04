// First pairing by the code the person types, the extension's side (#471, G137; docs/design/erweiterung-lokal.md,
// «Erste Kopplung ohne Native Messaging», «Code zum Eintippen»; the app's side is bewerbungen/code_pairing.py). The
// popup reads the code (code-input.js) and hands it to the worker, which runs one CodePairing. No DOM, no chrome.*;
// tested in tests/code-pairing.test.mjs with the shared values of tests/kopplung-werte.json.

import { deriveKey, hmac, randomToken, same } from './local-app.js';
import { FINISH_PATH, FIRST_PATH } from './link-pairing.js';

const WAY = 'code';
export const ROUNDS = 600000; // as code_pairing.ROUNDS; OWASP's figure for PBKDF2-HMAC-SHA256
export const MAX_SALTS = 2; // a foreign server may send its own salt; more than two is not the app
const SALT_LABEL = 'bewerbungsbegleiter-code:v1:';
const SALT = /^[0-9a-f]{32}$/;
const KEY_BITS = 256;
const ZUFALL_BYTES = 18;
const PROBE_MS = 1500; // as in local-app.js
const CONFIRMATION = /^[A-Za-z0-9_-]{16,128}$/;
const encoder = new TextEncoder();

const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const fromHex = (text) => Uint8Array.from(text.match(/../g) || [], (pair) => parseInt(pair, 16));

/** K: PBKDF2-HMAC-SHA256 over the 10 characters as ASCII, salted with the label and the app's 16 bytes, as hex. */
export async function deriveCodeKey(code, salz) {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array([...encoder.encode(SALT_LABEL), ...fromHex(salz)]);
  return hex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, KEY_BITS));
}

export function codeProof(key, port, zufall, kennung) {
  return hmac(fromHex(key), `bewerbungsbegleiter-code-app:${port}:${zufall}:${kennung}`);
}

export function codeNachweis(key, port, kennung, geheimnis) {
  return hmac(fromHex(key), `bewerbungsbegleiter-code-erweiterung:${port}:${kennung}:${geheimnis}`);
}

export function codeSeal(key, port, kennung, bestaetigung) {
  return hmac(fromHex(key), `bewerbungsbegleiter-code-bestaetigung:${port}:${kennung}:${bestaetigung}`);
}

/**
 * One attempt with one typed code. `run(code)` gives {stand, port?}:
 * 'verbunden' once the app on the one proved port finished, sealed and proved the new key with a session;
 * 'passt-nicht' when no port proves the code, or more than two salts came back (step 15);
 * 'gilt-nicht-mehr' when two ports prove it, the app refuses the finish (spent), or the seal or the first hallo fail
 * (steps 15, 18 and 19). Every attempt starts with a new kennung and secret, and a secret that went out is never used
 * again after a failure. Nothing is counted: a wrong code costs the app nothing.
 */
export class CodePairing {
  /**
   * @param {{local: import('./local-app.js').LocalApp, pages: () => number[], derive?: typeof deriveCodeKey}} options
   *   `pages` gives the ports of open app pages; `derive` is replaced only in tests, to count the derivations
   */
  constructor({ local, pages, derive = deriveCodeKey }) {
    this.local = local;
    this.pages = pages;
    this.derive = derive;
  }

  async run(code) {
    const { kennung } = await this.local.renewIdentity();
    const proven = await this.probe(code, kennung);
    if (proven === null || proven.length === 0) return { stand: 'passt-nicht' };
    if (proven.length > 1) return { stand: 'gilt-nicht-mehr' };
    const [{ port, key }] = proven;
    return this.finish(port, key);
  }

  /** Step 1 on every port; null with more than two salts, else the ports that prove the code for themselves. */
  async probe(code, kennung) {
    const ports = [...new Set([...this.local.ports, ...this.pages()])];
    const replies = (await Promise.all(ports.map(async (port) => {
      const zufall = randomToken(ZUFALL_BYTES, this.local.crypto);
      const body = { weg: WAY, kennung, zufall, browser: this.local.browser };
      const reply = await this.local.call(port, 'POST', FIRST_PATH, { body, timeout: PROBE_MS }).catch(() => null);
      const answer = reply && reply.ok ? reply.answer : null;
      if (!answer || typeof answer.salz !== 'string' || !SALT.test(answer.salz)) return null;
      return { port, zufall, beweis: answer.beweis, salz: answer.salz };
    }))).filter(Boolean);
    const salts = [...new Set(replies.map((reply) => reply.salz))];
    if (salts.length > MAX_SALTS) return null;
    const keys = new Map(await Promise.all(salts.map(async (salz) => [salz, await this.derive(code, salz)])));
    const checked = await Promise.all(replies.map(async ({ port, zufall, beweis, salz }) => {
      const key = keys.get(salz);
      return same(beweis, await codeProof(key, port, zufall, kennung)) ? { port, key } : null;
    }));
    return checked.filter(Boolean);
  }

  /** Step 2, to the proved port alone; anything that goes wrong after the secret went out makes a new one. */
  async finish(port, key) {
    const state = await this.local.state();
    const { kennung, geheimnis } = state;
    const body = { weg: WAY, kennung, geheimnis, browser: this.local.browser,
      nachweis: await codeNachweis(key, port, kennung, geheimnis) };
    const reply = await this.local.call(port, 'POST', FINISH_PATH, { body, timeout: PROBE_MS }).catch(() => null);
    const answer = reply && reply.ok ? reply.answer : null;
    const bestaetigung = answer && typeof answer.bestaetigung === 'string' ? answer.bestaetigung : '';
    const sealed = CONFIRMATION.test(bestaetigung) && same(answer.siegel, await codeSeal(key, port, kennung, bestaetigung));
    const candidate = sealed ? { ...state, schluessel: await deriveKey(geheimnis, bestaetigung) } : null;
    // A typed code counts in full at once, so the first hallo must give a session, not the proof alone
    if (!candidate || !(await this.local.proves(port, candidate))) {
      await this.local.forget();
      return { stand: 'gilt-nicht-mehr' };
    }
    await this.local.save({ ...candidate, port });
    return { stand: 'verbunden', port };
  }
}

/**
 * After a pairing (by the code or confirmed by a page) the app's open pages in this browser hear it at once, so the
 * sidebar's chip says «Erweiterung verbunden» (UI/UX ruling on #470). A page seen on the paired port belongs to the
 * app from now on. `trusted` and `seen` are the worker's sets of page connections.
 */
export function announcePaired({ port, trusted, seen, portOf, send, browser }) {
  for (const page of [...seen].filter((page) => portOf(page.sender && page.sender.url) === port)) {
    seen.delete(page);
    trusted.add(page);
  }
  for (const page of trusted) send(page, { art: 'verbindung', gekoppelt: true, browser });
}
