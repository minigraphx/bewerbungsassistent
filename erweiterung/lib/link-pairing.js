// First pairing by the code in the link of «App öffnen» or «Verbinden», the extension's side (#469, G137;
// docs/design/erweiterung-lokal.md, «Erste Kopplung ohne Native Messaging», «Code im Link»; the app's side is
// bewerbungen/link_pairing.py). The popup makes the code L in the click; the worker keeps it in chrome.storage.session
// and runs one round of LinkPairing per probe of the 40 seconds. No DOM, no chrome.*; tested in
// tests/link-pairing.test.mjs.

import { HELLO_PATH, deriveKey, hmac, proofFor, randomToken, same } from './local-app.js';

export const FIRST_PATH = '/api/erweiterung/erstkopplung';
export const FINISH_PATH = '/api/erweiterung/erstkopplung/abschluss';
export const LINK_CODE = /^[A-Za-z0-9_-]{43}$/;
// Only where the link reaches the app without an argument other accounts can read («Wo der Link sichtbar wird»)
export const LINK_SYSTEMS = ['win', 'mac'];
const WAY = 'link';
const CODE_BYTES = 32;
const ZUFALL_BYTES = 18;
const PROBE_MS = 1500; // as in local-app.js: a closed port on 127.0.0.1 refuses at once
const CONFIRMATION = /^[A-Za-z0-9_-]{16,128}$/;
const encoder = new TextEncoder();

/** 32 random bytes as 43 characters of base64url; made in the popup's click, new on every click. */
export function newLinkCode(crypto = globalThis.crypto) {
  return randomToken(CODE_BYTES, crypto);
}

/** Names the code for the app without telling it. */
export async function codeId(code) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(`bewerbungsbegleiter-link-id:${code}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** K is the code itself as UTF-8 bytes, as it stands in the link. */
export function linkProof(code, port, zufall, kennung) {
  return hmac(encoder.encode(code), `bewerbungsbegleiter-link-app:${port}:${zufall}:${kennung}`);
}

export function linkNachweis(code, port, kennung, geheimnis) {
  return hmac(encoder.encode(code), `bewerbungsbegleiter-link-erweiterung:${port}:${kennung}:${geheimnis}`);
}

export function linkSeal(code, port, kennung, bestaetigung) {
  return hmac(encoder.encode(code), `bewerbungsbegleiter-link-bestaetigung:${port}:${kennung}:${bestaetigung}`);
}

/**
 * One attempt with one code. Each `step()` asks every fixed port and every port of an open app page whether it holds
 * the code, and gives where the attempt stands:
 * 'ohne-code' without a valid code; 'sucht' while no port proved it; 'wartet-auf-seite' after one port proved it and
 * until a page of the app appears on that origin; 'vorlaeufig' after the finish, until the page confirms the kennung;
 * 'unsicher' (step 19) when a second port proves the code, the finish fails, or the first hallo after it does.
 * The secret goes to the proved port only, and only once its page is open.
 */
export class LinkPairing {
  /**
   * @param {{local: import('./local-app.js').LocalApp, code: {get: () => Promise<string|undefined>, clear: () => Promise<void>},
   *   pages: () => number[]}} options  `code` is the worker's chrome.storage.session; `pages` the ports of open app pages
   */
  constructor({ local, code, pages }) {
    this.local = local;
    this.code = code;
    this.pages = pages;
    this.proven = new Set();
    this.outcome = null;
    this.started = false;
    this.port = null;
    this.kennung = null;
  }

  async step() {
    if (this.outcome) return this.outcome;
    const code = await this.code.get();
    if (typeof code !== 'string' || !LINK_CODE.test(code)) return 'ohne-code';
    if (!this.started) {
      this.started = true;
      this.kennung = (await this.local.renewIdentity()).kennung;
    }
    await this.probe(code);
    if (this.proven.size > 1) return this.end('unsicher');
    const [port] = this.proven;
    if (port === undefined) return 'sucht';
    if (!this.pages().includes(port)) return 'wartet-auf-seite';
    return this.end(await this.finish(code, port));
  }

  async end(outcome) {
    this.outcome = outcome;
    await this.code.clear();
    return outcome;
  }

  /** Step 1 on every port; a port counts only with a proof for itself, so a server passing the question on fails. */
  async probe(code) {
    const ports = [...new Set([...this.local.ports, ...this.pages()])];
    const codekennung = await codeId(code);
    await Promise.all(ports.map(async (port) => {
      const zufall = randomToken(ZUFALL_BYTES, this.local.crypto);
      const body = { weg: WAY, kennung: this.kennung, zufall, browser: this.local.browser, codekennung };
      const reply = await this.local.call(port, 'POST', FIRST_PATH, { body, timeout: PROBE_MS }).catch(() => null);
      if (!reply || !reply.ok || !reply.answer) return;
      if (same(reply.answer.beweis, await linkProof(code, port, zufall, this.kennung))) this.proven.add(port);
    }));
  }

  /** Step 2, to the proved port alone; anything that goes wrong after the secret went out makes a new one. */
  async finish(code, port) {
    const state = await this.local.state();
    const { kennung, geheimnis } = state;
    const body = { weg: WAY, kennung, geheimnis, browser: this.local.browser, codekennung: await codeId(code),
      nachweis: await linkNachweis(code, port, kennung, geheimnis) };
    const reply = await this.local.call(port, 'POST', FINISH_PATH, { body, timeout: PROBE_MS }).catch(() => null);
    const answer = reply && reply.ok ? reply.answer : null;
    const bestaetigung = answer && typeof answer.bestaetigung === 'string' ? answer.bestaetigung : '';
    const sealed = CONFIRMATION.test(bestaetigung) && same(answer.siegel, await linkSeal(code, port, kennung, bestaetigung));
    const schluessel = sealed ? await deriveKey(geheimnis, bestaetigung) : null;
    if (!schluessel || !(await this.provesProvisionally(port, kennung, schluessel))) {
      await this.local.forget();
      return 'unsicher';
    }
    this.port = port;
    await this.local.save({ ...(await this.local.state()), vorlaeufig: { port, schluessel } });
    return 'vorlaeufig';
  }

  /** The first hallo with the new key: until its page confirms, the app answers with the proof alone. */
  async provesProvisionally(port, kennung, schluessel) {
    const zufall = randomToken(ZUFALL_BYTES, this.local.crypto);
    const reply = await this.local.call(port, 'POST', HELLO_PATH, { body: { kennung, zufall }, timeout: PROBE_MS }).catch(() => null);
    return Boolean(reply && reply.ok && reply.answer && same(reply.answer.beweis, await proofFor(schluessel, port, zufall)));
  }
}
