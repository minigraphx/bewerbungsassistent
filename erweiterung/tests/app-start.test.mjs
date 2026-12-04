// «App öffnen» from the popup (#409, G130; docs/design/erweiterung-lokal.md, steps 7–11 of «Sichtbare Schritte»):
// the link the popup opens, what the worker finds while it probes for 40 seconds, and what the popup shows in each
// state, in the app's language. Kennungen, ports and versions are invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { START_WAIT_MS, appState, openLink, startView, waitForApp } from '../lib/app-start.js';
import { LocalApp } from '../lib/local-app.js';
import { explain } from '../lib/app.js';
import { popupLanguage, startWords, systemHint } from '../lib/start-words.js';

const HTML = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');
const POPUP = readFileSync(new URL('../popup.js', import.meta.url), 'utf8');
const WORKER = readFileSync(new URL('../background.js', import.meta.url), 'utf8');

test('the link names the browser and asks for the page only when the extension has to pair', () => {
  assert.equal(openLink('chrome', false), 'bewerbungsbegleiter://oeffnen?browser=chrome');
  assert.equal(openLink('edge', true), 'bewerbungsbegleiter://oeffnen?browser=edge&koppeln=1');
  assert.equal(openLink('<b>firefox</b>', false), 'bewerbungsbegleiter://oeffnen?browser=chrome', 'never anything else');
});

test('a proved app is connected, a running app that does not know the extension is not paired, else not open', () => {
  assert.equal(appState({ proven: true, serverRunning: false, nativeApp: false }), 'verbunden');
  assert.equal(appState({ proven: false, serverRunning: true, nativeApp: true }), 'nicht-gekoppelt');
  assert.equal(appState({ proven: false, serverRunning: false, nativeApp: true }), 'verbunden', 'an app older than 0.4');
  assert.equal(appState({ proven: false, serverRunning: false, nativeApp: false }), 'nicht-offen');
});

test('the popup waits 40 seconds after the click, then says the app did not answer', () => {
  assert.equal(startView(null, 0), null);
  assert.equal(startView({ zustand: 'wartet', seit: 1000 }, 1000 + START_WAIT_MS - 1), 'wartet');
  assert.equal(startView({ zustand: 'wartet', seit: 1000 }, 1000 + START_WAIT_MS), 'still', 'a worker the browser stopped');
  assert.equal(startView({ zustand: 'still', seit: 1000 }, 5000), 'still');
  assert.equal(startView({ zustand: 'gefunden', seit: 1000 }, 5000), null);
  assert.equal(START_WAIT_MS, 40000);
});

function clock() {
  let time = 50000;
  return { now: () => time, sleep: async (ms) => { time += ms; } };
}

test('the worker probes until the app proves itself and keeps the outcome for the popup', async () => {
  const { now, sleep } = clock();
  const answers = ['nicht-offen', 'nicht-offen', 'nicht-gekoppelt', 'verbunden'];
  const saved = [];
  const state = await waitForApp({ check: async () => answers.shift(), now, sleep, save: async (v) => saved.push(v) });
  assert.equal(state, 'verbunden');
  assert.deepEqual(saved, [{ zustand: 'wartet', seit: 50000 }, { zustand: 'gefunden', seit: 50000 }]);
});

test('after 40 seconds without an app the outcome is „still“; an unpaired app counts as found', async () => {
  let { now, sleep } = clock();
  let saved = [];
  let checks = 0;
  await waitForApp({ check: async () => { checks += 1; return 'nicht-offen'; }, now, sleep, save: async (v) => saved.push(v) });
  assert.deepEqual(saved.at(-1), { zustand: 'still', seit: 50000 });
  assert.ok(checks >= 20 && checks <= 22, `about every 2 seconds, ${checks} probes`);

  ({ now, sleep } = clock());
  saved = [];
  await waitForApp({ check: async () => 'nicht-gekoppelt', now, sleep, save: async (v) => saved.push(v) });
  assert.deepEqual(saved.at(-1), { zustand: 'gefunden', seit: 50000 });
});

test('a new click starts the 40 seconds anew: the earlier wait stops without a verdict of its own', async () => {
  const { now, sleep } = clock();
  const saved = [];
  let checks = 0;
  const state = await waitForApp({
    check: async () => { checks += 1; return 'nicht-offen'; }, now, sleep, save: async (v) => saved.push(v), cancelled: () => checks >= 3,
  });
  assert.equal(state, null);
  assert.deepEqual(saved, [{ zustand: 'wartet', seit: 50000 }], 'no «still» from the wait a new click replaced');
  assert.match(WORKER, /cancelled: \(\) => round !== waitRound/, 'the worker replaces a running wait instead of ignoring the click');
});

function storage(initial = {}) {
  const values = { ...initial };
  return { values, async get(key) { return key in values ? { [key]: values[key] } : {}; }, async set(e) { Object.assign(values, e); } };
}

test('an app that refuses the unknown extension runs; nothing on the ports means none runs', async () => {
  const asked = [];
  const fetch = async (url, init) => {
    asked.push({ port: Number(new URL(url).port), body: JSON.parse(init.body) });
    if (new URL(url).port !== '41002') throw new TypeError('Failed to fetch');
    const text = JSON.stringify({ fehler: 'Diese Anfrage ist für die Erweiterung nicht erlaubt.' });
    return { ok: false, status: 403, text: async () => text, json: async () => JSON.parse(text) };
  };
  const local = new LocalApp({ fetch, storage: storage(), ports: [41001, 41002], browser: 'edge' });
  assert.equal(await local.running(), true);
  assert.deepEqual(asked.map((a) => [a.port, a.body.browser, 'geheimnis' in a.body]), [[41001, 'edge', false], [41002, 'edge', false]]);

  const none = new LocalApp({ fetch: async () => { throw new TypeError('Failed to fetch'); }, storage: storage(), ports: [41001] });
  assert.equal(await none.running(), false);
});

test('the popup speaks the language the app named, before any answer the browser\'s, else German', () => {
  assert.equal(popupLanguage('fr', 'en-GB'), 'fr');
  assert.equal(popupLanguage(null, 'en-GB'), 'en');
  assert.equal(popupLanguage(undefined, 'fr-CH'), 'fr');
  assert.equal(popupLanguage('it', 'it-CH'), 'de');
});

test('the words of steps 7–10 in German as the UI/UX ruling has them, and in French and English', () => {
  const de = startWords('de', 'edge');
  assert.equal(de.closedTitle, 'Die App ist nicht geöffnet');
  assert.equal(de.openButton, 'App öffnen');
  assert.equal(de.unpairedTitle, 'Noch nicht mit der App verbunden');
  assert.equal(de.unpairedText, 'Die App ist offen, die Erweiterung aber noch nicht mit ihr verbunden.');
  assert.equal(de.connectButton, 'Verbinden');
  assert.equal(de.browserAsks, 'Edge fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.');
  assert.equal(de.waiting, 'Die App wird geöffnet …');
  assert.equal(de.silent, 'Die App hat sich nicht gemeldet.');
  assert.equal(systemHint(de, 'win'), 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Startmenü.');
  assert.equal(systemHint(de, 'mac'), 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Dock oder den Ordner Programme.');
  assert.equal(systemHint(de, 'linux'), 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Anwendungsmenü.');
  for (const language of ['fr', 'en']) {
    const words = startWords(language, 'chrome');
    for (const [key, text] of Object.entries(words)) {
      if (key === 'alwaysAllow') continue;
      assert.notEqual(text, startWords('de', 'chrome')[key], `${language}.${key} is translated`);
      assert.doesNotMatch(text, /\{browser\}/);
    }
  }
});

test('the line on «immer erlauben» only in German and only for Chrome, whose wording #404 recorded', () => {
  const hyphen = String.fromCharCode(0x2011); // non-breaking, so the address never splits
  assert.equal(startWords('de', 'chrome').alwaysAllow, `Im Fenster von Chrome steht «chrome${hyphen}extension://…»: Das ist diese `
    + 'Erweiterung. Mit dem Häkchen bei «… immer erlauben …» fragt Chrome künftig nicht mehr.');
  assert.equal(startWords('de', 'edge').alwaysAllow, '', 'Edge\'s wording was never recorded');
  assert.equal(startWords('fr', 'chrome').alwaysAllow, '');
  assert.equal(startWords('en', 'chrome').alwaysAllow, '');
});

test('a break during a run says only that the connection broke; the browser\'s words go to the log', () => {
  assert.equal(explain('Failed to fetch'), 'Verbindung zur App unterbrochen.');
  assert.equal(explain('Specified native messaging host not found.'), 'Verbindung zur App unterbrochen.');
  assert.doesNotMatch(readFileSync(new URL('../lib/app.js', import.meta.url), 'utf8'), /APP_MISSING/);
});

test('the popup opens the link itself with window.open and leaves the probing to the worker', () => {
  assert.match(POPUP, /window\.open\(openLink\(/);
  assert.doesNotMatch(POPUP + WORKER, /tabs\.create\(\{ url: openLink|bewerbungsbegleiter:\/\/oeffnen/);
  assert.match(WORKER, /'app-warten': waitForStart/);
  assert.match(readFileSync(new URL('../lib/senders.js', import.meta.url), 'utf8'), /popup: new Set\(\[[^\]]*'app-warten'/);
});

// The popup itself, with popup.html as fake elements and the worker's answers stubbed (as popup-run.test.mjs does)

function fakeElement(hidden = false) {
  const listeners = {};
  const classes = new Set();
  return {
    hidden, disabled: false, textContent: '', className: '', dataset: {}, children: [], listeners,
    classList: { toggle: (n, on) => (on ? classes.add(n) : classes.delete(n)), add: (n) => classes.add(n), contains: (n) => classes.has(n) },
    addEventListener: (type, f) => { listeners[type] = f; },
    replaceChildren(...nodes) { this.children = nodes; },
    append(...nodes) { this.children = [...this.children, ...nodes]; },
    setAttribute() {},
  };
}

function fakeDocument() {
  const elements = new Map();
  for (const [, tag] of HTML.matchAll(/<[a-z0-9]+\s([^>]*\bid="[^"]+"[^>]*)>/g)) {
    elements.set(tag.match(/\bid="([^"]+)"/)[1], fakeElement(/\bhidden\b/.test(tag)));
  }
  return { elements, getElementById: (id) => elements.get(id), createElement: () => fakeElement() };
}

let loads = 0;
/** `answer` is the worker's answer to `status`; a list gives one answer per call, the last one for every further call. */
async function popupWith(answer, { os = 'mac', ui = 'de-CH' } = {}) {
  const document = fakeDocument();
  const sent = [];
  const opened = [];
  const changed = [];
  const answers = Array.isArray(answer) ? [...answer] : [answer];
  const nextStatus = () => (answers.length > 1 ? answers.shift() : answers[0]);
  globalThis.document = document;
  globalThis.window = { close() {}, open: (url) => { opened.push(url); return null; } };
  globalThis.chrome = {
    storage: { session: { get: async () => ({}) }, local: { set: async () => {} }, onChanged: { addListener: (f) => changed.push(f) } },
    runtime: {
      sendMessage: async (message) => { sent.push(message); return message.art === 'status' ? nextStatus() : { wartet: true }; },
      getPlatformInfo: async () => ({ os }),
    },
    i18n: { getUILanguage: () => ui },
    tabs: { query: async () => [], create: async () => { throw new Error('no tab for the link'); } },
  };
  loads += 1;
  await import(`../popup.js?state=${loads}`);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const settle = async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const change = async (changes, area = 'session') => {
    for (const listener of changed) listener(changes, area);
  };
  return { $: (id) => document.elements.get(id), sent, opened, change, settle };
}

const CLOSED = { verbunden: false, zustand: 'nicht-offen', gekoppelt: true, browser: 'chrome', start: null, lauf: null };
const CONNECTED = { verbunden: true, version: '0.4.0', app: 'http://127.0.0.1:31470/', plan: null, lauf: null, sprache: 'de' };

test('step 7: the app is not open, «App öffnen» leads and the three buttons wait for the app', async () => {
  const { $, sent, opened } = await popupWith(CLOSED);
  assert.equal($('fehlt').hidden, false);
  assert.equal($('fehlt-titel').textContent, 'Die App ist nicht geöffnet');
  assert.equal($('verbinden').textContent, 'App öffnen');
  assert.equal($('verbinden').hidden, false);
  assert.equal($('fehlt-dialog').textContent, 'Chrome fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.');
  assert.equal($('suche').hidden, false);
  assert.equal($('suchen').disabled, true, '«Suche starten» is locked');
  assert.equal($('fuss').hidden, true, 'no second way that starts the app, and no empty band below');
  assert.match($('fehlt-immer').textContent, /^Im Fenster von Chrome steht/);

  await $('verbinden').listeners.click();
  assert.deepEqual(opened, ['bewerbungsbegleiter://oeffnen?browser=chrome']);
  assert.ok(sent.some((m) => m.art === 'app-warten'));
});

test('step 8: the app is open but not paired, «Verbinden» asks the app for its page', async () => {
  const { $, opened } = await popupWith({ ...CLOSED, zustand: 'nicht-gekoppelt', gekoppelt: false, browser: 'edge' });
  assert.equal($('fehlt-titel').textContent, 'Noch nicht mit der App verbunden');
  assert.equal($('fehlt-text').textContent, 'Die App ist offen, die Erweiterung aber noch nicht mit ihr verbunden.');
  assert.equal($('verbinden').textContent, 'Verbinden');
  assert.equal($('fehlt-dialog').textContent, 'Edge fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.');
  assert.equal($('fehlt-immer').textContent, '', 'no line on «immer erlauben» for Edge');
  assert.equal($('suchen').disabled, true);
  await $('verbinden').listeners.click();
  assert.deepEqual(opened, ['bewerbungsbegleiter://oeffnen?browser=edge&koppeln=1']);
});

test('step 10: while the app opens a busy bar, after 40 seconds what to do on this system, «App öffnen» stays', async () => {
  const waiting = await popupWith({ ...CLOSED, start: { zustand: 'wartet', seit: Date.now() } });
  assert.equal(waiting.$('fehlt-titel').textContent, 'Die App wird geöffnet …');
  assert.equal(waiting.$('fehlt-warten').hidden, false);
  assert.equal(waiting.$('suchen').disabled, true);

  const silent = await popupWith({ ...CLOSED, start: { zustand: 'still', seit: 1 } }, { os: 'win' });
  assert.equal(silent.$('fehlt-titel').textContent, 'Die App hat sich nicht gemeldet.');
  assert.equal(silent.$('fehlt-text').textContent, 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Startmenü.');
  assert.equal(silent.$('fehlt-warten').hidden, true);
  assert.equal(silent.$('verbinden').textContent, 'App öffnen');
  assert.equal(silent.$('verbinden').hidden, false);
});

test('the popup speaks French or English when the app does', async () => {
  const fr = await popupWith({ ...CLOSED, sprache: 'fr' });
  assert.equal(fr.$('fehlt-titel').textContent, "L'app n'est pas ouverte");
  assert.equal(fr.$('verbinden').textContent, "Ouvrir l'app");
  const en = await popupWith({ ...CLOSED, sprache: null }, { ui: 'en-US' });
  assert.equal(en.$('fehlt-titel').textContent, 'The app is not open');
});

test('once the app answers the popup is as before: no notice, the search can start', async () => {
  const { $ } = await popupWith(CONNECTED);
  assert.equal($('fehlt').hidden, true);
  assert.equal($('suchen').disabled, false);
  assert.equal($('fuss').hidden, false);
});

const BROKEN = { zustand: 'fehler', fehler: 'Verbindung zur App unterbrochen.' };

test('a run that breaks makes the popup check at once; without an answer it is step 7 with the break under the search', async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const popup = await popupWith([CONNECTED, held]);
  await popup.change({ lauf: { newValue: BROKEN } });
  assert.equal(popup.$('verbindung').textContent, 'wird geprüft …', 'no «verbunden» beside the break');
  assert.equal(popup.$('suchen').disabled, true);
  release({ ...CLOSED, lauf: BROKEN });
  await popup.settle();
  assert.equal(popup.sent.filter((m) => m.art === 'status').length, 2);
  assert.equal(popup.$('verbindung').textContent, 'nicht verbunden');
  assert.equal(popup.$('fehlt-titel').textContent, 'Die App ist nicht geöffnet');
  assert.equal(popup.$('verbinden').textContent, 'App öffnen');
  assert.equal(popup.$('suche-zeile').textContent, 'Verbindung zur App unterbrochen.');
  assert.equal(popup.$('fuss').hidden, true);
});

test('a run that breaks while the app still answers: the check says «verbunden» and the search unlocks', async () => {
  const popup = await popupWith([CONNECTED, { ...CONNECTED, lauf: BROKEN }]);
  await popup.change({ lauf: { newValue: BROKEN } });
  await popup.settle();
  assert.equal(popup.sent.filter((m) => m.art === 'status').length, 2);
  assert.equal(popup.$('verbindung').textContent, 'verbunden');
  assert.equal(popup.$('fehlt').hidden, true);
  assert.equal(popup.$('suchen').disabled, false);
  assert.equal(popup.$('suche-zeile').textContent, 'Verbindung zur App unterbrochen.');
});
