// The extension reaches the app through its local server (#407, G127, G129; docs/design/erweiterung-lokal.md):
// it probes the fixed ports, checks the app's proof, sends nothing to a server that fails it and falls back to Native
// Messaging when no app answers. The app here is a fake that follows bewerbungen/extension_access.py; values invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  AppLink, HEADER, LocalApp, PORTS, SEAL_HEADER, answerSeal, deriveKey, partingKey, partingProof, proofFor, randomToken,
  requestTag, sessionKey,
} from '../lib/local-app.js';

const TEST_PORTS = [41001, 41002, 41003];
const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const REFUSED = { status: 403, body: { fehler: 'Diese Anfrage ist für die Erweiterung nicht erlaubt.' } };
// The same invented values desktop/tests/test_extension_pairing.py checks bewerbungen/extension_access.py against
const VALUES = JSON.parse(readFileSync(new URL('./kopplung-werte.json', import.meta.url), 'utf8'));

/** Requests reach a handler by port, as on 127.0.0.1; a port without one refuses at once. */
function network() {
  const handlers = new Map();
  const calls = [];
  async function fetch(url, init = {}) {
    const address = new URL(url);
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const call = { port: Number(address.port), path: address.pathname, query: address.search, method: init.method || 'GET',
      headers, body: init.body ? JSON.parse(init.body) : null, credentials: init.credentials };
    calls.push(call);
    const handler = handlers.get(call.port);
    if (!handler) throw new TypeError('Failed to fetch');
    const { status, body, text = JSON.stringify(body), headers: sent = {} } = await handler(call);
    const named = Object.fromEntries(Object.entries(sent).map(([k, v]) => [k.toLowerCase(), v]));
    return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text),
      headers: { get: (name) => named[name.toLowerCase()] ?? null } };
  }
  return { handlers, calls, fetch };
}

/**
 * The app's side as #406 and #467 built it: pairing, confirmation by its page, proof on its own port, and a session
 * per hallo that X-Erweiterung carries. Sessions live in memory: `restart()` ends them, the pairing keys stay, as
 * erweiterungen.json does. Pass the keys of an earlier run to start the app again on another port.
 */
function fakeApp(net, port, keys = new Map(), parted = new Map()) {
  const app = { pending: new Map(), keys, parted, sessions: new Map(), served: [] };
  app.confirm = async (kennung) => {
    const open = app.pending.get(kennung);
    const bestaetigung = `bestaetigung-${kennung}-erfunden`;
    app.keys.set(kennung, await deriveKey(open.geheimnis, bestaetigung));
    app.parted.delete(kennung);
    return bestaetigung;
  };
  app.restart = () => app.sessions.clear();
  // „Trennen“ (#475): the key goes, a proof of parting stays, and so do the pairing's sessions no longer
  app.part = async (kennung) => {
    app.parted.set(kennung, await partingKey(app.keys.get(kennung)));
    app.keys.delete(kennung);
    app.sessions.delete(kennung);
  };
  const answer = async (call, caller) => {
    if (call.path === '/api/erweiterung/kopplung') {
      app.pending.set(call.body.kennung, call.body);
      return { status: 200, body: {} };
    }
    if (call.path === '/api/erweiterung/hallo') {
      const key = app.keys.get(call.body.kennung);
      const parting = app.parted.get(call.body.kennung);
      if (!key && parting && !caller) {
        return { status: 403, body: { ...REFUSED.body, abschied: await partingProof(parting, port, call.body.zufall) } };
      }
      if (!key) return REFUSED;
      const beweis = await proofFor(key, port, call.body.zufall);
      const zufall_app = randomToken(18);
      const sitzung = await sessionKey(key, port, call.body.zufall, zufall_app);
      const kept = [...(app.sessions.get(call.body.kennung) || []), { tag: await requestTag(sitzung), sitzung }];
      app.sessions.set(call.body.kennung, kept.slice(-8));
      const reply = { beweis, zufall_app, version: '9.9.9', app: `http://127.0.0.1:${port}/` };
      return { status: 200, body: caller ? { ...reply, einstieg: `http://127.0.0.1:${port}/?e=einmal` } : reply };
    }
    if (!caller) return REFUSED;
    app.served.push(call);
    if (call.path === '/api/suche/plan') return { status: 200, body: { plan: { quelle: 'server' } } };
    if (call.path === '/api/inserate/holen') return { status: 200, body: { laden: [] } };
    return { status: 404, body: { fehler: 'Nicht gefunden' } };
  };
  app.handle = async (call) => {
    const header = call.headers[HEADER.toLowerCase()];
    const caller = header && [...app.sessions].flatMap(([kennung, kept]) => (app.keys.has(kennung) ? kept : [])
      .filter(({ tag }) => header === `${kennung}:${tag}`))[0];
    if (header && !caller) return REFUSED;
    const { status, body } = await answer(call, caller);
    if (!caller) return { status, body };
    const text = JSON.stringify(body);
    return { status, text, headers: { [SEAL_HEADER]: await answerSeal(caller.sitzung, status, text) } };
  };
  net.handlers.set(port, app.handle);
  return app;
}

/** Another account's server on an earlier port: it keeps what it gets and passes it on to the real app. */
function rogue(net, port, realPort) {
  const caught = [];
  net.handlers.set(port, async (call) => {
    caught.push(call);
    return net.handlers.get(realPort)({ ...call, port: realPort });
  });
  return caught;
}

function storage(initial = {}) {
  const values = { ...initial };
  return {
    values,
    async get(key) { return key in values ? { [key]: values[key] } : {}; },
    async set(entries) { Object.assign(values, structuredClone(entries)); },
    async remove(key) { delete values[key]; },
  };
}

/** Native Messaging of an app that runs (or of the host that starts it). */
function nativeRuntime() {
  const sent = [];
  let listener = null;
  return {
    sent,
    connected: () => sent.length > 0,
    connectNative() {
      return {
        onMessage: { addListener: (fn) => { listener = fn; } },
        onDisconnect: { addListener: () => {} },
        postMessage(message) {
          sent.push(message);
          const daten = message.art === 'hallo'
            ? { version: '0.3.4', app: 'http://127.0.0.1:52000/', einstieg: 'http://127.0.0.1:52000/?t=erfunden' }
            : { quelle: 'native', pfad: message.pfad };
          queueMicrotask(() => listener({ id: message.id, ok: true, daten }));
        },
        disconnect() {},
      };
    },
  };
}

function setup({ paired = null, store = storage() } = {}) {
  const net = network();
  const local = new LocalApp({ fetch: net.fetch, storage: store, crypto: globalThis.crypto, ports: TEST_PORTS, browser: 'chrome' });
  return { net, local, store, paired };
}

async function pairWith(local, app, port) {
  const { kennung } = await local.pair(port);
  const bestaetigung = await app.confirm(kennung);
  assert.equal(await local.confirmed(port, kennung, bestaetigung), true);
}

function link(local, runtime) {
  return new AppLink({ local, runtime });
}

const withHeader = (calls) => calls.filter((call) => call.headers[HEADER.toLowerCase()] !== undefined);

test('the extension probes the same ten ports the app listens on (desktop/ports.py)', () => {
  const source = readFileSync(new URL('../../desktop/ports.py', import.meta.url), 'utf8');
  const first = Number(source.match(/^FIRST_PORT = (\d+)$/m)[1]);
  const count = Number(source.match(/^PORT_COUNT = (\d+)$/m)[1]);
  assert.deepEqual(PORTS, Array.from({ length: count }, (_, i) => first + i));
});

test('key, proof and session key are those of the app (tests/kopplung-werte.json)', async () => {
  const key = await deriveKey(VALUES.geheimnis, VALUES.bestaetigung);
  assert.equal(key, VALUES.schluessel);
  assert.equal(await partingKey(key), VALUES.trennung);
  for (const { port, beweis, sitzung, anfrage, siegel, abschied } of VALUES.ports) {
    assert.equal(await proofFor(key, port, VALUES.zufall), beweis);
    assert.equal(await sessionKey(key, port, VALUES.zufall, VALUES.zufall_app), sitzung);
    assert.equal(await requestTag(sitzung), anfrage);
    assert.equal(await answerSeal(sitzung, VALUES.antwort.status, VALUES.antwort.inhalt), siegel);
    assert.equal(await partingProof(VALUES.trennung, port, VALUES.zufall), abschied);
  }
});

test('app found: the paired app proves itself and gets the requests with X-Erweiterung, Native Messaging stays idle', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[1]);
  await pairWith(local, app, TEST_PORTS[1]);
  const runtime = nativeRuntime();
  const connection = link(local, runtime);

  const hello = await connection.hello();
  assert.deepEqual(hello, { version: '9.9.9', app: `http://127.0.0.1:${TEST_PORTS[1]}/`, einstieg: `http://127.0.0.1:${TEST_PORTS[1]}/?e=einmal`, sprache: null });
  assert.deepEqual(await connection.request('GET', '/api/suche/plan', { ort: 'Musterstadt' }), { plan: { quelle: 'server' } });
  assert.deepEqual(await connection.request('POST', '/api/inserate/holen', {}), { laden: [] });

  assert.equal(runtime.connected(), false);
  assert.deepEqual(app.served.map((call) => [call.method, call.path, call.query]),
    [['GET', '/api/suche/plan', '?ort=Musterstadt'], ['POST', '/api/inserate/holen', '']]);
  assert.ok(withHeader(net.calls).every((call) => call.port === TEST_PORTS[1]), 'the key only goes to the proved app');
  assert.ok(net.calls.every((call) => call.credentials === 'omit'), 'no cookie of 127.0.0.1 rides along (#404)');
});

// #520: a further site keeps the app's own message, which the app words in its language, and nothing else (sites.js)
test("the app's own refusal is marked as the app's message; a broken way to the app is not", async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[1]);
  await pairWith(local, app, TEST_PORTS[1]);
  const refused = await link(local, nativeRuntime()).request('GET', '/api/unbekannt').catch((error) => error);
  assert.equal(refused.message, 'Nicht gefunden');
  assert.equal(refused.appMessage, true);
  net.handlers.delete(TEST_PORTS[1]);
  const broken = await local.request({ port: TEST_PORTS[1] }, 'POST', '/api/inserate/holen', {}).catch((error) => error);
  assert.ok(broken instanceof Error);
  assert.notEqual(broken.appMessage, true);
});

test('the last port that proved itself is asked first', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[2]);
  await pairWith(local, app, TEST_PORTS[2]);
  net.calls.length = 0;

  assert.equal((await local.find()).port, TEST_PORTS[2]);
  assert.deepEqual(net.calls.map((call) => call.port), [TEST_PORTS[2]], 'no other port when the last one proves itself');
});

test('wrong proof: a server whose proof does not fit gets nothing, and the extension falls back to Native Messaging', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[0]);
  await pairWith(local, app, TEST_PORTS[0]);
  // The app is gone and another program answers on its port with a made-up proof
  net.handlers.set(TEST_PORTS[0], async (call) => ({ status: 200, body: { beweis: 'ab'.repeat(32), version: '9.9.9', app: 'x' } }));
  net.calls.length = 0;
  const runtime = nativeRuntime();
  const connection = link(local, runtime);

  assert.deepEqual(await connection.request('GET', '/api/suche/plan'), { quelle: 'native', pfad: '/api/suche/plan' });
  assert.deepEqual(withHeader(net.calls), [], 'no X-Erweiterung without a proof');
  assert.ok(net.calls.every((call) => call.path === '/api/erweiterung/hallo' && !('geheimnis' in call.body)));
  assert.equal(runtime.sent[0].art, 'anfrage');
});

test('rogue server: on an earlier port it passes the questions on to the app, yet its proof fails and it gets nothing', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[1]);
  await pairWith(local, app, TEST_PORTS[1]);
  const caught = rogue(net, TEST_PORTS[0], TEST_PORTS[1]);
  await local.storage.set({ [local.storeKey]: { ...(await local.state()), port: TEST_PORTS[0] } }); // asked first
  const runtime = nativeRuntime();
  const connection = link(local, runtime);

  assert.equal((await connection.hello()).app, `http://127.0.0.1:${TEST_PORTS[1]}/`);
  await connection.request('POST', '/api/inserate/holen', {});
  const state = await local.state();
  assert.ok(caught.length > 0, 'the rogue was asked');
  for (const call of caught) {
    assert.equal(call.path, '/api/erweiterung/hallo');
    assert.equal(call.headers[HEADER.toLowerCase()], undefined);
    assert.ok(!JSON.stringify(call).includes(state.schluessel) && !JSON.stringify(call).includes(state.geheimnis));
  }
  assert.equal(state.port, TEST_PORTS[1], 'the proved port is kept');
  assert.equal(runtime.connected(), false);
});

test('no app: nothing answers on the ports, so Native Messaging carries the request (older app, or the host starts it)', async () => {
  const { net, local } = setup();
  const runtime = nativeRuntime();
  const connection = link(local, runtime);

  assert.deepEqual(await connection.hello(), { version: '0.3.4', app: 'http://127.0.0.1:52000/', einstieg: 'http://127.0.0.1:52000/?t=erfunden' });
  assert.deepEqual(await connection.request('GET', '/api/suche/plan'), { quelle: 'native', pfad: '/api/suche/plan' });
  assert.deepEqual(runtime.sent.map((m) => m.art), ['hallo', 'anfrage']);
  assert.deepEqual(withHeader(net.calls), []);
});

test('fallback: an app that runs but is not paired yet is reached over Native Messaging, its port gets no key', async () => {
  const { net, local } = setup();
  fakeApp(net, TEST_PORTS[0]);
  const runtime = nativeRuntime();

  assert.deepEqual(await link(local, runtime).request('POST', '/api/inserate/holen', {}), { quelle: 'native', pfad: '/api/inserate/holen' });
  assert.deepEqual(withHeader(net.calls), []);
  assert.ok(net.calls.every((call) => !JSON.stringify(call.body).includes('geheimnis')), 'the secret only goes out to pair');
});

test('pairing: the secret goes to the one port of the page, and only the confirmation of its app makes a key', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[2]);
  const { kennung } = await local.pair(TEST_PORTS[2]);
  const sent = net.calls.filter((call) => call.path === '/api/erweiterung/kopplung');
  assert.deepEqual(sent.map((call) => [call.port, call.method, call.credentials]), [[TEST_PORTS[2], 'POST', 'omit']]);
  assert.deepEqual(Object.keys(sent[0].body).sort(), ['browser', 'geheimnis', 'kennung']);
  assert.match(sent[0].body.kennung, /^[A-Za-z0-9_-]{16,64}$/);
  assert.match(sent[0].body.geheimnis, /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(sent[0].body.browser, 'chrome');

  assert.equal(await local.confirmed(TEST_PORTS[2], 'x'.repeat(22), 'b'.repeat(24)), false, 'another kennung');
  assert.equal(await local.confirmed(TEST_PORTS[1], kennung, 'b'.repeat(24)), false, 'not the port it went to');
  assert.equal(await local.confirmed(TEST_PORTS[2], kennung, 'erfunden-ohne-app'), false, 'a confirmation the app never gave');
  assert.equal((await local.state()).schluessel, undefined);

  const bestaetigung = await app.confirm(kennung);
  assert.equal(await local.confirmed(TEST_PORTS[2], kennung, bestaetigung), true);
  assert.equal((await local.find()).port, TEST_PORTS[2]);
});

test('a page of the app hears whether the extension is paired with its app, and a new one is asked to pair (#408)', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[1]);

  const first = await local.greet(TEST_PORTS[1]);
  assert.equal(first.length, 2);
  assert.deepEqual(first[0], { art: 'verbindung', gekoppelt: false, browser: 'chrome' });
  assert.equal(first[1].art, 'kopplung');
  assert.equal(first[1].kennung, (await local.state()).kennung);

  assert.equal(await local.confirmed(TEST_PORTS[1], first[1].kennung, await app.confirm(first[1].kennung)), true);
  assert.deepEqual(await local.greet(TEST_PORTS[1]), [{ art: 'verbindung', gekoppelt: true, browser: 'chrome' }]);
  assert.deepEqual(await local.greet(TEST_PORTS[2]), [{ art: 'verbindung', gekoppelt: false, browser: 'chrome' }],
    'no app behind that port: nothing to pair with');
});

test('unpaired, the extension names its browser in a hallo, so a setup open in another browser knows of it (#408)', async () => {
  const { net, local } = setup();
  fakeApp(net, TEST_PORTS[0]);
  assert.equal(await local.find(), null);
  const hellos = net.calls.filter((call) => call.path === '/api/erweiterung/hallo');
  assert.deepEqual(hellos.map((call) => call.port).sort(), [...TEST_PORTS].sort());
  for (const call of hellos) {
    assert.deepEqual(Object.keys(call.body).sort(), ['browser', 'kennung', 'zufall']);
    assert.equal(call.body.browser, 'chrome');
    assert.equal(call.credentials, 'omit');
  }
  assert.deepEqual(withHeader(net.calls), []);
  assert.ok(net.calls.every((call) => !JSON.stringify(call.body).includes('geheimnis')), 'no secret in a hallo');

  await local.find();
  assert.equal(net.calls.filter((call) => call.path === '/api/erweiterung/hallo').length, hellos.length,
    'once a minute at most');
});

test('the worker greets every page of the app and tells all of them once a pairing is confirmed', () => {
  const worker = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  assert.match(worker, /for \(const message of await local\.greet\(pagePort\)\) send\(port, message\)/);
  // announcePaired sends «verbindung» to every trusted page: tests/code-pairing.test.mjs
  assert.match(worker, /if \(gekoppelt\) announcePaired\(\{ port, trusted: appPorts, seen: pagesSeen, portOf, send, browser: local\.browser \}\)/);
});

test('a refusal with the app\'s proof of parting ends the pairing; the request then goes over Native Messaging', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[0]);
  await pairWith(local, app, TEST_PORTS[0]);
  const connection = link(local, nativeRuntime());
  await connection.hello();
  await app.part((await local.state()).kennung); // „Trennen“ in the app

  assert.deepEqual(await connection.request('POST', '/api/inserate/holen', {}), { quelle: 'native', pfad: '/api/inserate/holen' });
  const state = await local.state();
  assert.equal(state.schluessel, undefined, 'the extension pairs again once a page of the app is open');
  assert.notEqual(state.geheimnis, undefined);
});

test('X-Erweiterung carries the session of a hallo, never the stored key (#467)', async () => {
  const { net, local } = setup();
  const app = fakeApp(net, TEST_PORTS[0]);
  await pairWith(local, app, TEST_PORTS[0]);
  const connection = link(local, nativeRuntime());
  await connection.hello();
  await connection.request('GET', '/api/suche/plan');
  await connection.request('POST', '/api/inserate/holen', {});
  app.restart();
  await connection.request('POST', '/api/inserate/holen', {});

  const { kennung, schluessel, geheimnis } = await local.state();
  const sent = withHeader(net.calls).map((call) => call.headers[HEADER.toLowerCase()]);
  assert.ok(sent.length >= 4);
  for (const value of sent) {
    assert.notEqual(value, `${kennung}:${schluessel}`);
    assert.ok(!value.includes(schluessel) && !value.includes(geheimnis));
    assert.match(value, new RegExp(`^${kennung}:[0-9a-f]{64}$`));
  }
  assert.ok(new Set(sent).size >= 2, 'a new hallo brings a new session');
});

test('a connection error means a new hallo before the next request (#467)', async () => {
  const { net, local } = setup();
  const port = TEST_PORTS[0];
  const app = fakeApp(net, port);
  await pairWith(local, app, port);
  const connection = link(local, nativeRuntime());
  await connection.request('POST', '/api/inserate/holen', {});

  net.handlers.delete(port); // the line to the app breaks
  await assert.rejects(connection.request('POST', '/api/inserate/holen', {}));
  net.handlers.set(port, app.handle);
  net.calls.length = 0;
  assert.deepEqual(await connection.request('POST', '/api/inserate/holen', {}), { laden: [] });
  // Looking for the app again is one hallo, the request's own fresh one (#475) the next
  assert.deepEqual(net.calls.map((call) => call.path), ['/api/erweiterung/hallo', '/api/erweiterung/hallo', '/api/inserate/holen']);
  assert.ok(net.calls.slice(0, 2).every((call) => call.headers[HEADER.toLowerCase()] === undefined),
    'a hallo carries nothing derived from the key');

  net.handlers.delete(port);
  await assert.rejects(local.request({ port }, 'POST', '/api/inserate/holen', {}));
  net.handlers.set(port, app.handle);
  net.calls.length = 0;
  assert.deepEqual(await local.request({ port }, 'POST', '/api/inserate/holen', {}), { laden: [] });
  assert.deepEqual(net.calls.map((call) => call.path), ['/api/erweiterung/hallo', '/api/inserate/holen']);
});

test('the app started again ends the old session: the extension says hallo again and stays paired (#467)', async () => {
  const { net, local } = setup();
  const port = TEST_PORTS[0];
  const app = fakeApp(net, port);
  await pairWith(local, app, port);
  const runtime = nativeRuntime();
  const connection = link(local, runtime);
  await connection.hello();

  app.restart();
  assert.deepEqual(await connection.request('GET', '/api/suche/plan'), { plan: { quelle: 'server' } });
  app.restart();
  assert.equal((await connection.hello()).einstieg, `http://127.0.0.1:${port}/?e=einmal`);
  assert.equal(runtime.connected(), false);
  assert.match((await local.state()).schluessel, /^[0-9a-f]{64}$/);
});

test('a rogue that takes the port after the app quits learns nothing that passes hallo or a request (#467)', async () => {
  const { net, local } = setup();
  const [quit, next] = TEST_PORTS;
  const app = fakeApp(net, quit);
  await pairWith(local, app, quit);
  const connection = link(local, nativeRuntime());
  await connection.hello();
  await connection.request('POST', '/api/inserate/holen', {});
  const paired = await local.state();

  // The app quits and starts again on the next port; another program takes the old one and passes everything on
  net.handlers.delete(quit);
  const again = fakeApp(net, next, app.keys);
  const caught = rogue(net, quit, next);
  assert.deepEqual(await connection.request('POST', '/api/inserate/holen', {}), { quelle: 'native', pfad: '/api/inserate/holen' });

  assert.ok(caught.length > 0, 'the rogue was asked');
  assert.deepEqual(withHeader(caught), [], 'a hallo without a header comes first, and it fails (#475)');
  for (const call of caught) {
    assert.equal(call.path, '/api/erweiterung/hallo');
    assert.deepEqual(Object.keys(call.body).sort(), ['kennung', 'zufall'], 'no request body (#475)');
    assert.ok(!JSON.stringify(call).includes(paired.schluessel) && !JSON.stringify(call).includes(paired.geheimnis));
    const zufall = 'r'.repeat(24);
    const hallo = await again.handle({ ...call, port: next, path: '/api/erweiterung/hallo', body: { kennung: paired.kennung, zufall } });
    if (call.headers[HEADER.toLowerCase()] !== undefined) {
      assert.equal(hallo.status, 403, 'the caught header does not pass hallo');
      assert.equal((await again.handle({ ...call, port: next, path: '/api/inserate/holen', method: 'POST' })).status, 403,
        'nor a request');
    } else {
      assert.notEqual(hallo.body.beweis, await proofFor(paired.schluessel, quit, zufall), 'a proof from the app fits its port only');
    }
  }
  assert.equal(again.served.length, 0);
  assert.equal((await local.state()).schluessel, paired.schluessel, 'a server that cannot prove itself ends no pairing');

  assert.deepEqual(await link(local, nativeRuntime()).request('POST', '/api/inserate/holen', {}), { laden: [] });
  assert.equal(again.served.length, 1, 'the app on its new port is found again');
});

test('each request goes out only after a fresh hallo has proved the app on its port, with a tag of that session (#475)', async () => {
  const { net, local } = setup();
  const port = TEST_PORTS[0];
  const app = fakeApp(net, port);
  await pairWith(local, app, port);
  const connection = link(local, nativeRuntime());
  await connection.request('GET', '/api/suche/plan');
  net.calls.length = 0;

  for (let i = 0; i < 3; i += 1) await connection.request('POST', '/api/inserate/holen', { runde: i });
  assert.deepEqual(net.calls.map((call) => call.path), Array(3).fill(['/api/erweiterung/hallo', '/api/inserate/holen']).flat());
  const tags = withHeader(net.calls).map((call) => call.headers[HEADER.toLowerCase()]);
  assert.equal(new Set(tags).size, 3, 'a new session for each request');
  const sessions = [...app.sessions.values()].flat();
  for (const tag of tags) assert.ok(sessions.every(({ sitzung }) => !tag.endsWith(sitzung)), 'the session itself never goes out');
  assert.ok(net.calls.filter((call) => call.path.endsWith('/hallo')).every((call) => !(HEADER.toLowerCase() in call.headers)));
});

test('an answer without the seal of its session is not believed: the request goes over Native Messaging (#475)', async () => {
  const { net, local } = setup();
  const port = TEST_PORTS[0];
  const app = fakeApp(net, port);
  await pairWith(local, app, port);
  const forgeries = [
    (reply) => ({ ...reply, text: JSON.stringify({ laden: [{ id: 'erfunden' }] }) }), // another body, the same seal
    (reply) => ({ ...reply, headers: {} }), // no seal, as an app before #475 answers
    (reply) => ({ ...reply, headers: { [SEAL_HEADER]: 'ab'.repeat(32) } }),
  ];
  for (const forge of forgeries) {
    net.handlers.set(port, async (call) => {
      const reply = await app.handle(call);
      return call.path === '/api/inserate/holen' ? forge(reply) : reply;
    });
    const runtime = nativeRuntime();
    assert.deepEqual(await link(local, runtime).request('POST', '/api/inserate/holen', {}), { quelle: 'native', pfad: '/api/inserate/holen' });
    assert.match((await local.state()).schluessel, /^[0-9a-f]{64}$/, 'the pairing stays');
  }
  net.handlers.set(port, app.handle);
  assert.deepEqual(await link(local, nativeRuntime()).request('POST', '/api/inserate/holen', {}), { laden: [] });
});

test('a 403 without the app\'s proof of parting keeps the pairing, from a rogue or from the app (#475)', async () => {
  const { net, local } = setup();
  const [quit] = TEST_PORTS;
  const app = fakeApp(net, quit);
  await pairWith(local, app, quit);
  const paired = await local.state();
  const connection = link(local, nativeRuntime());
  assert.equal((await connection.hello()).app, `http://127.0.0.1:${quit}/`, 'the worker found the app and keeps its port');

  // The app quits; another program takes its port and refuses everything with a made-up proof of parting
  const caught = [];
  net.handlers.set(quit, async (call) => {
    caught.push(call);
    return { status: 403, body: { ...REFUSED.body, abschied: 'ab'.repeat(32) } };
  });
  assert.deepEqual(await connection.request('POST', '/api/inserate/holen', { treffer: ['erfunden-475'] }),
    { quelle: 'native', pfad: '/api/inserate/holen' });
  assert.ok(!JSON.stringify(caught).includes('erfunden-475'), 'the rogue sees no request body');
  assert.deepEqual(withHeader(caught), []);
  assert.equal((await local.state()).schluessel, paired.schluessel);
  assert.equal(await local.find(), null, 'looking for the app does not end it either');
  assert.equal((await local.state()).schluessel, paired.schluessel);

  // The app itself, refusing without a proof of parting (it lost its file of pairings), ends nothing either
  net.handlers.set(quit, app.handle);
  const again = link(local, nativeRuntime());
  assert.equal((await again.hello()).app, `http://127.0.0.1:${quit}/`);
  app.keys.clear();
  await again.request('POST', '/api/inserate/holen', {});
  assert.equal((await local.state()).schluessel, paired.schluessel);
});

test('every request to the app comes from the service worker, never from a content script', () => {
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const scripts = manifest.content_scripts.flatMap((entry) => entry.js ?? []);
  for (const file of scripts) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource/, file);
  }
});
