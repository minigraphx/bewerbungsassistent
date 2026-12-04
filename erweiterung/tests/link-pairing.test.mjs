// First pairing by the code in the link, the extension's side (#469, G137; docs/design/erweiterung-lokal.md,
// «Erste Kopplung ohne Native Messaging», «Code im Link», row 12 of «Items für 0.4»). The app here is a fake that follows
// bewerbungen/link_pairing.py and computes its proofs with node:crypto, apart from the extension's code. Values invented.
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { LocalApp } from '../lib/local-app.js';
import { ALLOWED, pairingPageKind } from '../lib/senders.js';
import {
  FINISH_PATH, FIRST_PATH, LINK_CODE, LinkPairing, codeId, linkNachweis, linkProof, linkSeal, newLinkCode,
} from '../lib/link-pairing.js';

const VALUES = JSON.parse(readFileSync(new URL('./kopplung-werte.json', import.meta.url), 'utf8'));
const CODE = 'Code-im-Link-erfunden_0123456789abcdefghijk';
const OTHER_CODE = 'Anderer-Code-erfunden_0123456789abcdefghijk';
const PORTS = [41001, 41002, 41003];
const REFUSED = { status: 403, body: { fehler: 'REFUSED' } };

const mac = (key, message) => createHmac('sha256', key).update(message, 'utf8').digest('hex');
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

/** Requests reach a handler by port, as on 127.0.0.1; a port without one refuses at once. */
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
 * The app's side as #468 built it: it proves the code on its own port, finishes once with a seal, and keeps the
 * pairing provisional, hallo giving the proof alone, until its page confirms the kennung.
 */
function linkApp(net, port, code, { seal = true, hello = true } = {}) {
  const app = { pairings: new Map() };
  app.confirm = (kennung) => { app.pairings.get(kennung).confirmed = true; };
  app.answer = async (call) => {
    const { body } = call;
    if (call.path === FIRST_PATH) {
      if (body.weg !== 'link' || body.codekennung !== sha(`bewerbungsbegleiter-link-id:${code}`)) return REFUSED;
      return { status: 200, body: { beweis: mac(code, `bewerbungsbegleiter-link-app:${port}:${body.zufall}:${body.kennung}`) } };
    }
    if (call.path === FINISH_PATH) {
      const expected = mac(code, `bewerbungsbegleiter-link-erweiterung:${port}:${body.kennung}:${body.geheimnis}`);
      if (body.nachweis !== expected) return REFUSED;
      const bestaetigung = `bestaetigung-erfunden-${port}-0123456789`;
      const key = mac(body.geheimnis, `bewerbungsbegleiter-kopplung:${bestaetigung}`);
      app.pairings.set(body.kennung, { key, confirmed: false });
      const siegel = seal ? mac(code, `bewerbungsbegleiter-link-bestaetigung:${port}:${body.kennung}:${bestaetigung}`) : 'f'.repeat(64);
      return { status: 200, body: { bestaetigung, siegel } };
    }
    if (call.path === '/api/erweiterung/hallo') {
      const pairing = app.pairings.get(body.kennung);
      if (!pairing || !hello) return REFUSED;
      const beweis = mac(Buffer.from(pairing.key, 'hex'), `bewerbungsbegleiter-app:${port}:${body.zufall}`);
      return { status: 200, body: pairing.confirmed ? { beweis, zufall_app: 'zufall-app-erfunden-0123456789' } : { beweis } };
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

/** The code as the worker keeps it, in chrome.storage.session until success or the end of the 40 seconds. */
function sessionCode(code) {
  const kept = { code };
  return { kept, get: async () => kept.code, clear: async () => { kept.code = undefined; } };
}

function setup({ pages = [], code = CODE, state = {} } = {}) {
  const net = network();
  const store = storage({ verbindung: state });
  const local = new LocalApp({ fetch: net.fetch, storage: store, ports: PORTS, browser: 'edge' });
  const open = { pages };
  const kept = sessionCode(code);
  const pairing = new LinkPairing({ local, code: kept, pages: () => open.pages });
  const secretsTo = () => net.calls.filter((c) => c.body && ('geheimnis' in c.body || 'nachweis' in c.body)).map((c) => c.port);
  return { net, store, local, open, kept, pairing, secretsTo, state: () => store.values.verbindung };
}

test('the extension computes codekennung, beweis, nachweis and siegel as the shared values have them', async () => {
  const { link, geheimnis, bestaetigung, zufall } = VALUES;
  assert.equal(await codeId(link.code), link.codekennung);
  for (const { port, beweis, nachweis, siegel } of link.ports) {
    assert.equal(await linkProof(link.code, port, zufall, link.kennung), beweis);
    assert.equal(await linkNachweis(link.code, port, link.kennung, geheimnis), nachweis);
    assert.equal(await linkSeal(link.code, port, link.kennung, bestaetigung), siegel);
  }
});

test('a code is 32 random bytes as 43 characters of base64url, new on every click', () => {
  const first = newLinkCode();
  assert.match(first, LINK_CODE);
  assert.equal(first.length, 43);
  assert.notEqual(newLinkCode(), first);
  assert.doesNotMatch('koppeln=1', LINK_CODE);
});

test('the app proves the code; the secret goes to that port alone, and only once its page is open', async () => {
  const t = setup();
  const app = linkApp(t.net, 41002, CODE);
  assert.equal(await t.pairing.step(), 'wartet-auf-seite');
  assert.equal(await t.pairing.step(), 'wartet-auf-seite');
  assert.deepEqual(t.secretsTo(), [], 'no secret before the app\'s page appears on the proved origin');
  assert.deepEqual([...new Set(t.net.calls.filter((c) => c.path === FIRST_PATH).map((c) => c.port))], PORTS, 'every fixed port is asked');

  t.open.pages = [41002];
  assert.equal(await t.pairing.step(), 'vorlaeufig');
  assert.deepEqual(t.secretsTo(), [41002]);
  assert.equal(t.kept.kept.code, undefined, 'the code leaves storage.session with the success');
  const { kennung, schluessel, vorlaeufig } = t.state();
  assert.equal(schluessel, undefined, 'the key counts only once the page confirmed');
  assert.equal(vorlaeufig.port, 41002);
  assert.equal(t.pairing.port, 41002);
  assert.equal(t.pairing.kennung, kennung);
  assert.equal(await t.pairing.step(), 'vorlaeufig', 'done: no second finish');
  assert.equal(t.net.calls.filter((c) => c.path === FINISH_PATH).length, 1);

  assert.equal(await t.local.confirmed(41003, kennung, undefined), false, 'only a page on the proved port confirms');
  assert.equal(await t.local.confirmed(41002, kennung, undefined), false, 'the app has not had its page confirm yet');
  app.confirm(kennung);
  assert.equal(await t.local.confirmed(41002, 'kennung-einer-anderen', undefined), false);
  assert.equal(await t.local.confirmed(41002, kennung, undefined), true);
  const { geheimnis, ...paired } = t.state();
  assert.deepEqual(paired, { kennung, schluessel: vorlaeufig.schluessel, port: 41002 });
  assert.equal(geheimnis, t.net.calls.find((c) => c.path === FINISH_PATH).body.geheimnis);
});

test('the port of an open app page is probed too, so the app is found when others hold the fixed ports', async () => {
  const t = setup({ pages: [45555] });
  linkApp(t.net, 45555, CODE);
  assert.equal(await t.pairing.step(), 'vorlaeufig');
  assert.deepEqual(t.secretsTo(), [45555]);
});

test('a rogue server that relays to the app gets no secret: the app\'s proof does not fit the rogue\'s port', async () => {
  const t = setup({ pages: [41001] });
  const app = linkApp(t.net, 41001, CODE);
  t.net.handlers.set(41003, (call) => app.answer(call)); // passes every question on and the answer back
  assert.equal(await t.pairing.step(), 'vorlaeufig');
  assert.deepEqual(t.secretsTo(), [41001]);
  assert.ok(t.net.calls.some((c) => c.port === 41003 && c.path === FIRST_PATH), 'the rogue was asked like every port');

  const alone = setup({ pages: [41001] });
  const hidden = linkApp(network(), 41001, CODE); // the app only behind the rogue
  alone.net.handlers.set(41003, (call) => hidden.answer(call));
  for (let round = 0; round < 3; round += 1) assert.equal(await alone.pairing.step(), 'sucht');
  assert.deepEqual(alone.secretsTo(), []);
});

test('a rogue server that answers before the app gets no secret, and a second proof stops the pairing', async () => {
  const t = setup();
  linkApp(t.net, 41003, CODE); // knows the code, say from a leak, and is up before the app
  assert.equal(await t.pairing.step(), 'wartet-auf-seite');
  assert.equal(await t.pairing.step(), 'wartet-auf-seite', 'no page of the app on the rogue\'s origin');
  assert.deepEqual(t.secretsTo(), []);

  linkApp(t.net, 41001, CODE); // the app is up now and proves the same code
  t.open.pages = [41001];
  assert.equal(await t.pairing.step(), 'unsicher');
  assert.equal(await t.pairing.step(), 'unsicher', 'stays stopped');
  assert.deepEqual(t.secretsTo(), []);
  assert.equal(t.kept.kept.code, undefined);
  assert.equal(t.state().vorlaeufig, undefined);
});

test('a refused finish or a wrong seal renews the secret and says the link is not safe', async () => {
  for (const options of [{ seal: false }, { code: OTHER_CODE }]) {
    const t = setup({ pages: [41002] });
    // with OTHER_CODE the app proves nothing; a server that proves the code but refuses the finish stands in for it
    if (options.code) {
      const real = linkApp(network(), 41002, CODE);
      t.net.handlers.set(41002, (call) => (call.path === FINISH_PATH ? REFUSED : real.answer(call)));
    } else {
      linkApp(t.net, 41002, CODE, options);
    }
    assert.equal(await t.pairing.step(), 'unsicher');
    const sent = t.net.calls.find((c) => c.path === FINISH_PATH).body.geheimnis;
    assert.notEqual(t.state().geheimnis, sent, 'the secret that went out is never used again');
    assert.equal(t.state().vorlaeufig, undefined);
    assert.equal(t.state().schluessel, undefined);
  }
});

test('a first hallo without the proof after the finish renews the secret and says the link is not safe', async () => {
  const t = setup({ pages: [41002] });
  linkApp(t.net, 41002, CODE, { hello: false });
  assert.equal(await t.pairing.step(), 'unsicher');
  assert.notEqual(t.state().geheimnis, t.net.calls.find((c) => c.path === FINISH_PATH).body.geheimnis);
  assert.equal(t.state().vorlaeufig, undefined);
});

test('every attempt draws a new kennung and drops a key the app no longer accepts', async () => {
  const before = { kennung: 'kennung-alt-erfunden', geheimnis: 'g'.repeat(43), schluessel: 'a'.repeat(64), port: 41001 };
  const t = setup({ state: before });
  await t.pairing.step();
  assert.notEqual(t.state().kennung, before.kennung);
  assert.notEqual(t.state().geheimnis, before.geheimnis);
  assert.equal(t.state().schluessel, undefined);
  assert.ok(t.net.calls.every((c) => !c.body || c.body.kennung !== before.kennung));
});

test('without a valid code in storage.session nothing goes out', async () => {
  for (const code of [null, 'koppeln=1', `${CODE}x`]) {
    const t = setup({ code });
    linkApp(t.net, 41002, CODE);
    assert.equal(await t.pairing.step(), 'ohne-code');
    assert.deepEqual(t.net.calls, []);
  }
});

test('until it confirms, only the page on the provisional port is heard, and only to confirm the kennung', () => {
  const id = 'abcdefghijklmnopabcdefghijklmnop';
  const page = (url, tab = { id: 7 }) => ({ id, url, tab });
  assert.equal(pairingPageKind(page('http://127.0.0.1:41002/einstellungen'), id, 41002), 'kopplung');
  assert.equal(pairingPageKind(page('http://127.0.0.1:41003/'), id, 41002), null);
  assert.equal(pairingPageKind(page('http://localhost:41002/'), id, 41002), null);
  assert.equal(pairingPageKind(page('http://127.0.0.1:41002/', null), id, 41002), null, 'no tab: not a page');
  assert.equal(pairingPageKind({ ...page('http://127.0.0.1:41002/'), id: 'fremd' }, id, 41002), null);
  assert.equal(pairingPageKind(page('http://127.0.0.1:41002/'), id, null), null);
  assert.deepEqual([...ALLOWED.kopplung], ['kopplung-bestaetigt']);
});

test('the extension follows no redirect from a server on 127.0.0.1', async () => {
  const t = setup({ pages: [41002] });
  linkApp(t.net, 41002, CODE);
  await t.pairing.step();
  assert.ok(t.net.calls.length > 0);
  assert.ok(t.net.calls.every((c) => c.redirect === 'error'));
});
