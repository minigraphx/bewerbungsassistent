// The app's local server as the way to it (#407, G127, G129; docs/design/erweiterung-lokal.md, protocol in
// bewerbungen/extension_access.py). The service worker probes the fixed ports, trusts only a server that proves it
// holds the pairing key, and falls back to Native Messaging when none does, so older apps keep working.
// Only the service worker talks to the app; content scripts never do.

import { AppConnection, explain } from './app.js';
import { LANGUAGES } from './start-words.js';

// Must match desktop/ports.py (FIRST_PORT, PORT_COUNT); tests/local-app.test.mjs fails when they drift apart
export const FIRST_PORT = 31470;
export const PORT_COUNT = 10;
export const PORTS = Array.from({ length: PORT_COUNT }, (_, i) => FIRST_PORT + i);
export const HEADER = 'X-Erweiterung';
export const HELLO_PATH = '/api/erweiterung/hallo';
export const PAIRING_PATH = '/api/erweiterung/kopplung';
export const STORE_KEY = 'verbindung';
// A closed port on 127.0.0.1 refuses at once; this only bounds a port where something holds the line open
const PROBE_MS = 1500;
const REQUEST_MS = 120000; // as REQUEST_TIMEOUT of the native host
const PAIRING_LABEL = 'bewerbungsbegleiter-kopplung:';
const CONFIRMATION = /^[A-Za-z0-9_-]{16,128}$/;
const KENNUNG_BYTES = 16;
const SECRET_BYTES = 32; // as the design says: 32 random bytes
const ZUFALL_BYTES = 18;
const RANDOM = /^[A-Za-z0-9_-]{16,128}$/; // the app's half of a session's random values
const ANNOUNCE_MS = 60000;

const encoder = new TextEncoder();

/** The proved app refused the key: the pairing is over, the request goes the other way. */
export class Refused extends Error {}

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(text) {
  return Uint8Array.from(text.match(/../g) || [], (pair) => parseInt(pair, 16));
}

async function hmac(keyBytes, message) {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await subtle.sign('HMAC', key, encoder.encode(message)));
}

/** The key both sides derive from the extension's secret and the confirmation only the app's page sees. */
export function deriveKey(geheimnis, bestaetigung) {
  return hmac(encoder.encode(geheimnis), PAIRING_LABEL + bestaetigung);
}

/** What the app answers to `hallo` on this port; a server passing the question on cannot fit its own port. */
export function proofFor(key, port, zufall) {
  return hmac(fromHex(key), `bewerbungsbegleiter-app:${port}:${zufall}`);
}

/** The key of one session (#467): bound to this port and to both random values of the hallo that proved it. */
export function sessionKey(key, port, zufall, zufallApp) {
  return hmac(fromHex(key), `bewerbungsbegleiter-sitzung:${port}:${zufall}:${zufallApp}`);
}

function same(left, right) {
  if (typeof left !== 'string' || left.length !== right.length) return false;
  let differs = 0;
  for (let i = 0; i < left.length; i += 1) differs |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return differs === 0;
}

export function randomToken(bytes, crypto = globalThis.crypto) {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function appAddress(port) {
  return `http://127.0.0.1:${port}/`;
}

/** Chrome or Edge, for the app's list of pairings. */
export function browserName(userAgent = globalThis.navigator ? navigator.userAgent : '') {
  return /\bEdg\//.test(userAgent) ? 'edge' : 'chrome';
}

export class LocalApp {
  constructor({ fetch, storage, crypto = globalThis.crypto, ports = PORTS, browser = 'chrome', now = () => Date.now() }) {
    this.fetch = fetch;
    this.now = now;
    this.storage = storage;
    this.crypto = crypto;
    this.ports = ports;
    this.browser = browser;
    this.storeKey = STORE_KEY;
    // { port, sitzung } of the last hallo that proved itself: in memory only, so a new worker says hallo again (#467)
    this.session = null;
  }

  /** {kennung, geheimnis, schluessel?, port?, offen?} in chrome.storage.local: this profile only, never synced. */
  async state() {
    return (await this.storage.get(STORE_KEY))[STORE_KEY] || {};
  }

  async save(state) {
    await this.storage.set({ [STORE_KEY]: state });
  }

  async identity() {
    const state = await this.state();
    if (state.kennung && state.geheimnis) return state;
    const fresh = { ...state, kennung: randomToken(KENNUNG_BYTES, this.crypto), geheimnis: randomToken(SECRET_BYTES, this.crypto) };
    await this.save(fresh);
    return fresh;
  }

  async call(port, method, path, { body, headers = {}, query = '', timeout = REQUEST_MS } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await this.fetch(`http://127.0.0.1:${port}${path}${query}`, {
        method,
        credentials: 'omit', // the app's session cookie for 127.0.0.1 never rides along (#404)
        cache: 'no-store',
        signal: controller.signal,
        headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const answer = await response.json().catch(() => null);
      return { ok: response.ok, status: response.status, answer };
    } finally {
      clearTimeout(timer);
    }
  }

  /** One `hallo` on this port, with the header of a session when one is given. Gives { answer, sitzung } when the
   * server proves it holds the key, and keeps that session for the port; { refused } on 403; null otherwise.
   * Without a session it sends only the kennung and a random value. */
  async handshake(port, state, sitzung = null) {
    if (!state.schluessel || !state.kennung) return null;
    const zufall = randomToken(ZUFALL_BYTES, this.crypto);
    const headers = sitzung ? { [HEADER]: `${state.kennung}:${sitzung}` } : {};
    let reply;
    try {
      reply = await this.call(port, 'POST', HELLO_PATH, { body: { kennung: state.kennung, zufall }, headers, timeout: PROBE_MS });
    } catch {
      return null;
    }
    const { ok, status, answer } = reply;
    if (status === 403) return { refused: true };
    if (!ok || !answer || !same(answer.beweis, await proofFor(state.schluessel, port, zufall))) return null;
    if (typeof answer.zufall_app !== 'string' || !RANDOM.test(answer.zufall_app)) return null;
    const fresh = await sessionKey(state.schluessel, port, zufall, answer.zufall_app);
    this.session = { port, sitzung: fresh };
    return { answer, sitzung: fresh };
  }

  /** The answer of `hallo` when the server on this port proves it holds the key, otherwise null. */
  async proves(port, state) {
    const shake = await this.handshake(port, state);
    return shake && shake.answer ? shake.answer : null;
  }

  /** The session of this port, from a new `hallo` when there is none. The proved port refusing it ends the pairing. */
  async open(port, state) {
    if (this.session && this.session.port === port) return this.session.sitzung;
    const shake = await this.handshake(port, state);
    if (shake && shake.answer) return shake.sitzung;
    if (shake && shake.refused) await this.forget();
    throw new Refused(shake ? 'refused by the app' : 'the app did not prove itself');
  }

  /** Sends with the session of this port. A refused session (the app started again) gets one new `hallo` and one
   * more try; a broken line ends the session, so the next request says `hallo` first. */
  async inSession(port, state, send) {
    const attempt = async (sitzung) => {
      try {
        return await send(sitzung);
      } catch (error) {
        this.session = null;
        throw error;
      }
    };
    const first = await attempt(await this.open(port, state));
    if (first.status !== 403) return first;
    this.session = null;
    return attempt(await this.open(port, state));
  }

  /** Unpaired, the extension says hallo with its browser on every port, without key or secret: a setup page open in
   * another browser then knows the extension is there and in which browser (#408). At most once a minute. */
  async announce() {
    const now = this.now();
    if (this.announcedAt !== undefined && now - this.announcedAt < ANNOUNCE_MS) return;
    this.announcedAt = now;
    const { kennung, schluessel } = await this.identity();
    if (schluessel) return;
    await Promise.all(this.ports.map((port) => {
      const body = { kennung, zufall: randomToken(ZUFALL_BYTES, this.crypto), browser: this.browser };
      return this.call(port, 'POST', HELLO_PATH, { body, timeout: PROBE_MS }).catch(() => null);
    }));
  }

  /** Whether an app of 0.4 or later runs that does not know this extension (#409): it refuses the kennung on `hallo`.
   * Only kennung, zufall and browser go out, so this is also the announcement for a setup page in another browser. */
  async running() {
    this.announcedAt = this.now();
    const { kennung } = await this.identity();
    const answers = await Promise.all(this.ports.map((port) => {
      const body = { kennung, zufall: randomToken(ZUFALL_BYTES, this.crypto), browser: this.browser };
      return this.call(port, 'POST', HELLO_PATH, { body, timeout: PROBE_MS }).catch((error) => {
        console.debug(`hallo on port ${port}: no app`, error && error.message); // a closed port is the usual case
        return null;
      });
    }));
    return answers.some((reply) => reply && reply.status === 403 && reply.answer && typeof reply.answer.fehler === 'string');
  }

  /** The port of the paired app: the last one that proved itself first, then the fixed ones. Null without a pairing. */
  async find() {
    const state = await this.state();
    if (!state.schluessel) {
      await this.announce();
      return null;
    }
    if (state.port && await this.proves(state.port, state)) return { port: state.port };
    const others = this.ports.filter((port) => port !== state.port);
    const answers = await Promise.all(others.map((port) => this.proves(port, state)));
    const index = answers.findIndex(Boolean);
    if (index < 0) return null;
    await this.save({ ...(await this.state()), port: others[index] });
    return { port: others[index] };
  }

  /** Like `hallo` of the native host; with the header of a session the proved app adds its one-time entry link. */
  async hello(found) {
    const state = await this.state();
    let shake = null;
    try {
      await this.inSession(found.port, state, async (sitzung) => {
        shake = await this.handshake(found.port, state, sitzung);
        if (!shake) throw new Error('no proof');
        return { status: shake.refused ? 403 : 200 };
      });
    } catch {
      return null;
    }
    if (!shake || !shake.answer) return null;
    const { answer } = shake;
    const app = appAddress(found.port);
    const einstieg = typeof answer.einstieg === 'string' && answer.einstieg.startsWith(app) ? answer.einstieg : null;
    const sprache = LANGUAGES.includes(answer.sprache) ? answer.sprache : null; // the popup's language (#409)
    return { version: answer.version, app, einstieg, sprache };
  }

  async request(found, method, path, data) {
    const state = await this.state();
    const query = method === 'GET' && data ? `?${new URLSearchParams(data)}` : '';
    const body = method === 'GET' ? undefined : (data || {});
    const send = async (sitzung) => {
      try {
        return await this.call(found.port, method, path, { body, headers: { [HEADER]: `${state.kennung}:${sitzung}` }, query });
      } catch (error) {
        throw new Error(explain(error && error.message));
      }
    };
    const result = await this.inSession(found.port, state, send);
    if (result.status === 403) throw new Refused('refused by the app'); // a new session refused too: no pairing ends
    if (!result.ok) throw new Error((result.answer && result.answer.fehler) || `Die App antwortet mit Fehler ${result.status}.`);
    return result.answer;
  }

  /** The app no longer knows the key („Trennen“): a new secret for the next pairing. */
  async forget() {
    this.session = null;
    const { schluessel, port, offen, ...kept } = await this.state();
    await this.save({ ...kept, geheimnis: randomToken(SECRET_BYTES, this.crypto) });
  }

  /** Asks the app behind this page's port to hold a pairing open; the secret goes to this one port only. */
  async pair(port) {
    const state = await this.identity();
    const body = { kennung: state.kennung, geheimnis: state.geheimnis, browser: this.browser };
    const { ok } = await this.call(port, 'POST', PAIRING_PATH, { body, timeout: PROBE_MS });
    if (!ok) return null;
    await this.save({ ...(await this.state()), offen: port });
    return { kennung: state.kennung };
  }

  /** What a page of the app on this port hears when it connects (#408): whether the extension is paired with its
   * app, and if not, the kennung of a new pairing for the page to confirm with its token. */
  async greet(port) {
    const said = (gekoppelt) => ({ art: 'verbindung', gekoppelt, browser: this.browser });
    if (await this.proves(port, await this.state())) return [said(true)];
    const pairing = await this.pair(port).catch(() => null); // an app older than 0.4 knows no pairing
    return pairing ? [said(false), { art: 'kopplung', kennung: pairing.kennung }] : [said(false)];
  }

  /** The page of the app confirmed the pairing: the key counts once the app on that port proves it holds it. */
  async confirmed(port, kennung, bestaetigung) {
    const state = await this.state();
    if (state.offen !== port || kennung !== state.kennung || typeof bestaetigung !== 'string' || !CONFIRMATION.test(bestaetigung)) return false;
    const candidate = { ...state, schluessel: await deriveKey(state.geheimnis, bestaetigung) };
    if (!(await this.proves(port, candidate))) return false;
    const { offen, ...kept } = candidate;
    await this.save({ ...kept, port });
    return true;
  }
}

/** The connection the worker uses, with the interface of AppConnection: the proved server first, else Native Messaging. */
export class AppLink {
  constructor({ local, runtime }) {
    this.local = local;
    this.runtime = runtime;
    this.way = null;
    this.native = null;
  }

  route() {
    if (!this.way) this.way = this.local.find().catch(() => null);
    return this.way;
  }

  nativeConnection() {
    if (!this.native) this.native = new AppConnection(this.runtime);
    this.way = Promise.resolve(null);
    return this.native;
  }

  async hello() {
    const found = await this.route();
    const answer = found ? await this.local.hello(found).catch(() => null) : null;
    return answer || this.nativeConnection().hello();
  }

  async request(method, path, data) {
    const found = await this.route();
    if (found) {
      try {
        return await this.local.request(found, method, path, data);
      } catch (error) {
        if (!(error instanceof Refused)) {
          this.way = null; // the line broke: the next request looks for the app again, with a new hallo
          throw error;
        }
      }
    }
    return this.nativeConnection().request(method, path, data);
  }

  close() {
    if (this.native) this.native.close();
    this.native = null;
  }
}
