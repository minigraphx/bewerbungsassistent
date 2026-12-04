// First pairing by the typed code, the extension's side (#471, G137; docs/design/erweiterung-lokal.md, «Code zum
// Eintippen», row 14 of «Items für 0.4»). The app here is a fake that follows bewerbungen/code_pairing.py and
// extension_access.py and computes K with node:crypto, apart from the extension's WebCrypto. Values invented.
import assert from 'node:assert/strict';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { LocalApp } from '../lib/local-app.js';
import { ALLOWED } from '../lib/senders.js';
import { FINISH_PATH, FIRST_PATH } from '../lib/link-pairing.js';
import {
  CodePairing, MAX_SALTS, ROUNDS, announcePaired, codeNachweis, codeProof, codeSeal, deriveCodeKey,
} from '../lib/code-pairing.js';
import { CODE_VIEW_MS, codeOffer, readCode, reopens } from '../lib/code-input.js';

const VALUES = JSON.parse(readFileSync(new URL('./kopplung-werte.json', import.meta.url), 'utf8'));
const SHARED = VALUES.code;
const CODE = 'HJK2M3NPQR';
const OTHER_CODE = 'TVW4X5Y6AC';
const PORTS = [41001, 41002, 41003];
const REFUSED = { status: 403, body: { fehler: 'REFUSED' } };
const HELLO = '/api/erweiterung/hallo';

const mac = (key, message) => createHmac('sha256', key).update(message, 'utf8').digest('hex');
const derived = new Map();
/** K as code_pairing.derive computes it; kept per code and salt, since 600 000 rounds take a moment. */
function appKey(code, salz) {
  const id = `${code}:${salz}`;
  if (!derived.has(id)) {
    const salt = Buffer.concat([Buffer.from('bewerbungsbegleiter-code:v1:'), Buffer.from(salz, 'hex')]);
    derived.set(id, pbkdf2Sync(Buffer.from(code, 'ascii'), salt, ROUNDS, 32, 'sha256'));
  }
  return derived.get(id);
}

function network() {
  const handlers = new Map();
  const calls = [];
  async function fetch(url, init = {}) {
    const address = new URL(url);
    const call = { port: Number(address.port), path: address.pathname, body: init.body ? JSON.parse(init.body) : null,
      redirect: init.redirect };
    calls.push(call);
    const handler = handlers.get(call.port);
    if (!handler) throw new TypeError('Failed to fetch');
    const { status, body } = await handler(call);
    const text = JSON.stringify(body);
    return { ok: status >= 200 && status < 300, status, text: async () => text, headers: { get: () => null } };
  }
  return { handlers, calls, fetch };
}

/**
 * The app as #470 built it: proves the code with its salt until the code runs out, used or not; finishes once and
 * pairs in full at once; the same kennung with the same key gets the same answer, anything else is a double use.
 */
function codeApp(net, port, code, { salz = '73616c7a2d657266756e64656e2d3031', seal = true, hello = true } = {}) {
  const app = { pairings: new Map(), used: null };
  const key = appKey(code, salz);
  app.answer = async (call) => {
    const { body } = call;
    if (call.path === FIRST_PATH) {
      if (body.weg !== 'code') return REFUSED;
      return { status: 200, body: { beweis: mac(key, `bewerbungsbegleiter-code-app:${port}:${body.zufall}:${body.kennung}`), salz } };
    }
    if (call.path === FINISH_PATH) {
      if (body.nachweis !== mac(key, `bewerbungsbegleiter-code-erweiterung:${port}:${body.kennung}:${body.geheimnis}`)) return REFUSED;
      if (app.used && app.used.kennung !== body.kennung) {
        app.pairings.delete(app.used.kennung);
        return REFUSED;
      }
      const bestaetigung = `bestaetigung-erfunden-${port}-0123456789`;
      app.used = { kennung: body.kennung };
      app.pairings.set(body.kennung, mac(body.geheimnis, `bewerbungsbegleiter-kopplung:${bestaetigung}`));
      const siegel = seal ? mac(key, `bewerbungsbegleiter-code-bestaetigung:${port}:${body.kennung}:${bestaetigung}`) : 'f'.repeat(64);
      return { status: 200, body: { bestaetigung, siegel } };
    }
    if (call.path === HELLO) {
      const pairingKey = app.pairings.get(body.kennung);
      if (!pairingKey || !hello) return REFUSED;
      const beweis = mac(Buffer.from(pairingKey, 'hex'), `bewerbungsbegleiter-app:${port}:${body.zufall}`);
      return { status: 200, body: { beweis, zufall_app: 'zufall-app-erfunden-0123456789' } };
    }
    return REFUSED;
  };
  net.handlers.set(port, app.answer);
  return app;
}

function storage(initial = {}) {
  const values = { ...initial };
  return { values, async get(key) { return key in values ? { [key]: values[key] } : {}; }, async set(e) { Object.assign(values, e); } };
}

function setup({ pages = [], state = {}, derive } = {}) {
  const net = network();
  const store = storage({ verbindung: state });
  const local = new LocalApp({ fetch: net.fetch, storage: store, ports: PORTS, browser: 'edge' });
  const counted = { salts: [] };
  const counting = async (code, salz) => {
    counted.salts.push(salz);
    return (derive || deriveCodeKey)(code, salz);
  };
  const pairing = new CodePairing({ local, pages: () => pages, derive: counting });
  const secretsTo = () => net.calls.filter((c) => c.body && ('geheimnis' in c.body || 'nachweis' in c.body)).map((c) => c.port);
  const sentSecret = () => net.calls.find((c) => c.path === FINISH_PATH).body.geheimnis;
  return { net, local, pairing, counted, secretsTo, sentSecret, state: () => store.values.verbindung };
}

test('WebCrypto derives K and computes beweis, nachweis and siegel as the shared values have them', async () => {
  assert.equal(await deriveCodeKey(SHARED.code, SHARED.salz), SHARED.schluessel);
  assert.equal(ROUNDS, SHARED.runden);
  for (const at of SHARED.ports) {
    assert.equal(await codeProof(SHARED.schluessel, at.port, VALUES.zufall, SHARED.kennung), at.beweis);
    assert.equal(await codeNachweis(SHARED.schluessel, at.port, SHARED.kennung, VALUES.geheimnis), at.nachweis);
    assert.equal(await codeSeal(SHARED.schluessel, at.port, SHARED.kennung, VALUES.bestaetigung), at.siegel);
  }
});

test('the field takes either case, spaces and any hyphen, and reads S, Z, B and U as 5, 2, 8 and V', () => {
  assert.deepEqual(readCode('acd4f-7kmxq'), { code: 'ACD4F7KMXQ' });
  assert.deepEqual(readCode(' ACD4F 7KMXQ '), { code: 'ACD4F7KMXQ' });
  assert.deepEqual(readCode(`ACD4F${String.fromCharCode(0x2011)}7KMXQ`), { code: 'ACD4F7KMXQ' }, 'the hyphen the app shows');
  assert.deepEqual(readCode('ACD4S7KMXZ'), { code: 'ACD457KMX2' });
  assert.deepEqual(readCode('buacd4f7km'), { code: '8VACD4F7KM' });
});

test('a wrong length says how many characters came, a character no code has says which ones never do', () => {
  assert.deepEqual(readCode('ACD4F7KMX'), { fehler: 'laenge', anzahl: 9 });
  assert.deepEqual(readCode('ACD4F-7KMXQ2'), { fehler: 'laenge', anzahl: 11 });
  assert.deepEqual(readCode(''), { fehler: 'laenge', anzahl: 0 });
  for (const wrong of ['ACD4F7KMX0', 'ACD4F7KMX1', 'ACD4F7KMXI', 'ACD4F7KMXL', 'ACD4F7KMXo', 'ACD4F7KMXO2']) {
    assert.deepEqual(readCode(wrong), { fehler: 'zeichen' }, wrong);
  }
  assert.deepEqual(readCode('ACD4F7KMX#'), { fehler: 'zeichen' }, 'nothing outside the alphabet goes out');
});

test('the app proves the code; the secret goes to that port alone, and the pairing counts in full at once', async () => {
  const t = setup();
  codeApp(t.net, 41002, CODE);
  assert.deepEqual(await t.pairing.run(CODE), { stand: 'verbunden', port: 41002 });
  assert.deepEqual(t.secretsTo(), [41002]);
  assert.deepEqual([...new Set(t.net.calls.filter((c) => c.path === FIRST_PATH).map((c) => c.port))], PORTS);
  const { kennung, geheimnis, schluessel, port, vorlaeufig } = t.state();
  assert.equal(port, 41002);
  assert.equal(vorlaeufig, undefined, 'no confirmation by a page: only who sees the screen knows the code');
  assert.equal(geheimnis, t.sentSecret());
  assert.ok(await t.local.proves(41002, { kennung, schluessel }), 'the key gives a session');
  assert.deepEqual(t.counted.salts, ['73616c7a2d657266756e64656e2d3031'], 'one salt, one derivation');
});

test('the port of an open app page is asked too', async () => {
  const t = setup({ pages: [45555] });
  codeApp(t.net, 45555, CODE);
  assert.deepEqual(await t.pairing.run(CODE), { stand: 'verbunden', port: 45555 });
});

test('no port proves the code: it does not match, and no secret goes out', async () => {
  const t = setup();
  codeApp(t.net, 41002, CODE);
  assert.deepEqual(await t.pairing.run(OTHER_CODE), { stand: 'passt-nicht' });
  assert.deepEqual(t.secretsTo(), []);
  const none = setup();
  assert.deepEqual(await none.pairing.run(CODE), { stand: 'passt-nicht' }, 'no app at all');
});

test('two ports that prove the code: the code no longer counts, and no secret goes out', async () => {
  const t = setup();
  codeApp(t.net, 41001, CODE);
  codeApp(t.net, 41003, CODE); // knows code and salt, say from a leak
  assert.deepEqual(await t.pairing.run(CODE), { stand: 'gilt-nicht-mehr' });
  assert.deepEqual(t.secretsTo(), []);
});

test('at most two salts a round: a third stops before any derivation, two are both checked', async () => {
  const t = setup();
  codeApp(t.net, 41001, CODE);
  codeApp(t.net, 41002, OTHER_CODE, { salz: 'aa'.repeat(16) });
  codeApp(t.net, 41003, OTHER_CODE, { salz: 'bb'.repeat(16) });
  assert.deepEqual(await t.pairing.run(CODE), { stand: 'passt-nicht' });
  assert.deepEqual(t.counted.salts, [], 'no derivation for anyone');
  assert.deepEqual(t.secretsTo(), []);
  assert.equal(MAX_SALTS, 2);

  const two = setup();
  codeApp(two.net, 41001, CODE);
  codeApp(two.net, 41003, OTHER_CODE, { salz: 'aa'.repeat(16) }); // a foreign server with its own salt
  assert.deepEqual(await two.pairing.run(CODE), { stand: 'verbunden', port: 41001 });
  assert.equal(two.counted.salts.length, 2);
  assert.deepEqual(two.secretsTo(), [41001]);
});

test('a spent code: the app refuses the finish, the code no longer counts and the secret is new', async () => {
  const t = setup();
  const app = codeApp(t.net, 41002, CODE);
  app.used = { kennung: 'kennung-einer-anderen-erweiterung' };
  assert.deepEqual(await t.pairing.run(CODE), { stand: 'gilt-nicht-mehr' });
  assert.notEqual(t.state().geheimnis, t.sentSecret(), 'the secret that went out is never used again');
  assert.equal(t.state().schluessel, undefined);
});

test('a wrong seal or a first hallo without a session after the finish: no longer counts, new secret', async () => {
  for (const options of [{ seal: false }, { hello: false }]) {
    const t = setup();
    codeApp(t.net, 41002, CODE, options);
    assert.deepEqual(await t.pairing.run(CODE), { stand: 'gilt-nicht-mehr' }, JSON.stringify(options));
    assert.notEqual(t.state().geheimnis, t.sentSecret());
    assert.equal(t.state().schluessel, undefined);
    assert.equal(t.state().port, undefined);
  }
});

test('every attempt draws a new kennung and secret and drops a key the app no longer accepts', async () => {
  const before = { kennung: 'kennung-alt-erfunden', geheimnis: 'g'.repeat(43), schluessel: 'a'.repeat(64), port: 41001 };
  const t = setup({ state: before });
  await t.pairing.run(CODE);
  assert.notEqual(t.state().kennung, before.kennung);
  assert.notEqual(t.state().geheimnis, before.geheimnis);
  assert.equal(t.state().schluessel, undefined);
  assert.ok(t.net.calls.every((c) => !c.body || c.body.kennung !== before.kennung));
});

test('the extension follows no redirect, and the code itself never goes over the line', async () => {
  const t = setup();
  codeApp(t.net, 41002, CODE);
  await t.pairing.run(CODE);
  assert.ok(t.net.calls.every((c) => c.redirect === 'error'));
  assert.ok(t.net.calls.every((c) => !JSON.stringify(c.body).includes(CODE)));
});

test('after a pairing the app\'s pages in this browser hear «verbindung» at once, so the chip switches', () => {
  const page = (url) => ({ sender: { url } });
  const trusted = new Set([page('http://127.0.0.1:41002/einstellungen')]);
  const onPort = page('http://127.0.0.1:41002/einrichtung');
  const elsewhere = page('http://127.0.0.1:45000/');
  const seen = new Set([onPort, elsewhere]);
  const sent = [];
  const portOf = (url) => Number(new URL(url).port);
  announcePaired({ port: 41002, trusted, seen, portOf, send: (to, message) => sent.push([to, message]), browser: 'edge' });
  assert.ok(trusted.has(onPort) && !seen.has(onPort), 'a page on the paired port belongs to the app now');
  assert.ok(seen.has(elsewhere) && !trusted.has(elsewhere), 'a page on another port does not');
  assert.equal(sent.length, 2);
  for (const [to, message] of sent) {
    assert.ok(trusted.has(to));
    assert.deepEqual(message, { art: 'verbindung', gekoppelt: true, browser: 'edge' });
  }
});

test('the worker tells the pages after a pairing by code and after a confirmed one alike', () => {
  const worker = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  assert.equal(worker.match(/announcePaired\(\{/g).length, 2);
  assert.match(worker, /'code-verbinden': connectByCode/);
  assert.ok(ALLOWED.popup.has('code-verbinden'));
  assert.ok(!ALLOWED.app.has('code-verbinden'), 'a page cannot type a code for the person');
});

test('step 14: the code is offered once an app runs that does not know the extension', () => {
  const base = { zustand: 'nicht-gekoppelt', gekoppelt: false, view: null, os: 'mac', reopened: false };
  assert.deepEqual(codeOffer(base), { show: 'hinweis', offer: 'leise', intro: null });
  assert.deepEqual(codeOffer({ ...base, view: 'nicht-geklappt' }), { show: 'hinweis', offer: 'zuerst', intro: null });
  assert.deepEqual(codeOffer({ ...base, view: 'unsicher' }), { show: 'code', offer: 'zuerst', intro: 'unsicher' },
    'behind the view of step 19 the notice offers the code first, as after 40 seconds (UI/UX on #471)');
  assert.deepEqual(codeOffer({ ...base, os: 'linux' }), { show: 'code', offer: null, intro: 'linux' });
  assert.deepEqual(codeOffer({ ...base, reopened: true }), { show: 'code', offer: 'leise', intro: null });
  assert.deepEqual(codeOffer({ ...base, reopened: true, view: 'nicht-geklappt' }), { show: 'code', offer: 'zuerst', intro: null },
    'a reopened view keeps the offer of the notice behind it');
  assert.deepEqual(codeOffer({ ...base, gekoppelt: true, os: 'linux' }), { show: 'hinweis', offer: 'leise', intro: null },
    'step 20 under Linux: «Verbinden» leads to the view');
  assert.deepEqual(codeOffer({ ...base, zustand: 'nicht-offen' }), { show: 'hinweis', offer: null, intro: null });
  assert.deepEqual(codeOffer({ ...base, zustand: 'nicht-offen', os: 'linux' }), { show: 'hinweis', offer: null, intro: null });
  assert.deepEqual(codeOffer({ ...base, view: 'wartet' }), { show: 'hinweis', offer: null, intro: null });
  assert.deepEqual(codeOffer({ ...base, zustand: 'verbunden', reopened: true }), { show: 'hinweis', offer: null, intro: null });
});

test('the view opens again for 10 minutes after it was open', () => {
  assert.equal(reopens(1000, 1000 + CODE_VIEW_MS - 1), true);
  assert.equal(reopens(1000, 1000 + CODE_VIEW_MS), false);
  assert.equal(reopens(undefined, 5000), false);
  assert.equal(reopens(9000, 5000), false, 'a time ahead of the clock does not count');
});
