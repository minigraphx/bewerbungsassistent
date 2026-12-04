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

const LINK = 'Code-im-Link-erfunden_0123456789abcdefghijk';

test('with a code the link carries it instead of koppeln=1; anything else than a code never gets into the link (#469)', () => {
  assert.equal(openLink('chrome', true, LINK), `bewerbungsbegleiter://oeffnen?browser=chrome&koppeln=${LINK}`);
  assert.equal(openLink('edge', true, 'x&y=1'), 'bewerbungsbegleiter://oeffnen?browser=edge&koppeln=1');
  assert.equal(openLink('edge', false, LINK), 'bewerbungsbegleiter://oeffnen?browser=edge', 'a paired extension sends no code');
});

test('after the link the popup shows step 19 when it is not safe, and step 14 when the app runs but no pairing came', () => {
  assert.equal(startView({ zustand: 'unsicher', seit: 1000 }, 5000), 'unsicher');
  assert.equal(startView({ zustand: 'nicht-geklappt', seit: 1000 }, 5000), 'nicht-geklappt');
});

test('the wait stops at a link that is not safe; with a code an unpaired app after 40 seconds did not work', async () => {
  let { now, sleep } = clock();
  let saved = [];
  const answers = ['nicht-offen', 'unsicher', 'verbunden'];
  assert.equal(await waitForApp({ check: async () => answers.shift(), now, sleep, save: async (v) => saved.push(v) }), 'unsicher');
  assert.deepEqual(saved.at(-1), { zustand: 'unsicher', seit: 50000 });

  ({ now, sleep } = clock());
  saved = [];
  await waitForApp({ check: async () => 'nicht-gekoppelt', now, sleep, save: async (v) => saved.push(v), withCode: true });
  assert.deepEqual(saved.at(-1), { zustand: 'nicht-geklappt', seit: 50000 });
});

test('the worker keeps the code only in storage.session at its default access level and drops it after the wait', () => {
  assert.match(WORKER, /chrome\.storage\.session\.set\(\{ \[LINK_KEY\]: /);
  assert.match(WORKER, /chrome\.storage\.session\.remove\(LINK_KEY\)/);
  assert.doesNotMatch(WORKER + POPUP, /setAccessLevel|storage\.local\.set\(\{ \[LINK_KEY\]/);
  assert.match(readFileSync(new URL('../lib/local-app.js', import.meta.url), 'utf8'), /redirect: 'error'/);
});

// The table «Texte» under «Erste Kopplung ohne Native Messaging»: the popup's words, word for word
const DESIGN = readFileSync(new URL('../../docs/design/erweiterung-lokal.md', import.meta.url), 'utf8');
const TEXTS = DESIGN.slice(DESIGN.indexOf('**Texte.** Wo «Sie» steht'), DESIGN.indexOf('**UI/UX-Entscheid (4.12.2026):**'));
const NBSP = String.fromCharCode(0xa0);

function designRow(label) {
  const rows = TEXTS.split('\n').filter((line) => line.startsWith(`| ${label} | `));
  assert.equal(rows.length, 1, `one row «${label}»`);
  const [de, fr, en] = rows[0].split(' | ').slice(1).map((cell) => cell.replace(/ \|$/, ''));
  // As the design says, the catalog adds the non-breaking space the table leaves out
  return { de, fr: fr.replace(/«/g, `«${NBSP}`).replace(/»/g, `${NBSP}»`).replace(/ ([:?])/g, `${NBSP}$1`), en };
}

test('the words of steps 14, 19 and 20 in German, French and English as the design has them', () => {
  const rows = { codeButton: '14, 15 Knopf', linkFailed: '14', linuxCode: '14 Linux', linkUnsafe: '19', keyRefused: '20',
    keyRefusedTitle: '20 Titel' };
  for (const [key, label] of Object.entries(rows)) {
    const row = designRow(label);
    for (const language of ['de', 'fr', 'en']) assert.equal(startWords(language, 'chrome')[key], row[language], `${language}.${key}`);
  }
  assert.ok(startWords('fr', 'chrome').keyRefused.includes(`«${NBSP}Connecter${NBSP}»`));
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
  assert.equal(opened.length, 1);
  assert.match(opened[0], /^bewerbungsbegleiter:\/\/oeffnen\?browser=edge&koppeln=[A-Za-z0-9_-]{43}$/, 'step 13: the code in the link');
});

const UNPAIRED = { ...CLOSED, zustand: 'nicht-gekoppelt', gekoppelt: false };

test('step 13: the click makes the code, puts it in the link it opens and hands the same code to the worker', async () => {
  const first = await popupWith(UNPAIRED, { os: 'win' });
  await first.$('verbinden').listeners.click();
  const code = first.opened[0].split('koppeln=')[1];
  assert.match(code, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(first.sent.filter((m) => m.art === 'app-warten'), [{ art: 'app-warten', code }]);
  await first.$('verbinden').listeners.click();
  assert.notEqual(first.opened[1].split('koppeln=')[1], code, 'a new code on every click');

  const closed = await popupWith({ ...CLOSED, gekoppelt: false }, { os: 'mac' });
  await closed.$('verbinden').listeners.click();
  assert.match(closed.opened[0], /^bewerbungsbegleiter:\/\/oeffnen\?browser=chrome&koppeln=[A-Za-z0-9_-]{43}$/, '«App öffnen» unpaired');

  const paired = await popupWith(CLOSED, { os: 'mac' });
  await paired.$('verbinden').listeners.click();
  assert.deepEqual(paired.opened, ['bewerbungsbegleiter://oeffnen?browser=chrome']);
  assert.deepEqual(paired.sent.filter((m) => m.art === 'app-warten'), [{ art: 'app-warten' }], 'paired: no code');
});

test('step 14 on Linux: never a code in the link, and the line that Linux connects with a code from the app', async () => {
  const linux = await popupWith(UNPAIRED, { os: 'linux' });
  assert.equal(linux.$('fehlt-titel').textContent, 'Noch nicht mit der App verbunden');
  assert.equal(linux.$('fehlt-text').textContent, 'Unter Linux verbindet sich die Erweiterung mit einem Code aus der App.');
  await linux.$('verbinden').listeners.click();
  assert.deepEqual(linux.opened, ['bewerbungsbegleiter://oeffnen?browser=chrome&koppeln=1']);
  assert.deepEqual(linux.sent.filter((m) => m.art === 'app-warten'), [{ art: 'app-warten' }]);
});

test('step 14: 40 seconds after the click the app runs but no pairing came, «Die Verbindung hat nicht geklappt.»', async () => {
  const { $ } = await popupWith({ ...UNPAIRED, start: { zustand: 'nicht-geklappt', seit: 1 } });
  assert.equal($('fehlt-titel').textContent, 'Die Verbindung hat nicht geklappt.');
  assert.equal($('fehlt-text').textContent, '');
  assert.equal($('fehlt-warten').hidden, true);
  assert.equal($('verbinden').textContent, 'Verbinden');
  assert.equal($('mit-code').textContent, 'Mit Code verbinden');
  assert.equal($('mit-code').hidden, true, 'the view with the code comes with #471');
});

test('step 19: another program answers like the app, the extension does not connect through the link', async () => {
  const { $ } = await popupWith({ ...UNPAIRED, start: { zustand: 'unsicher', seit: 1 } });
  assert.equal($('fehlt-titel').textContent, 'Noch nicht mit der App verbunden');
  assert.equal($('fehlt-text').textContent, 'Ein anderes Programm auf diesem Computer antwortet wie die App. Zur Sicherheit verbindet '
    + 'sich die Erweiterung darum nicht über den Link. Bitte mit einem Code aus der App verbinden.');
  assert.equal($('fehlt-warten').hidden, true);
});

test('step 20: the app no longer accepts the key, «Verbinden» pairs anew with a code in the link', async () => {
  const popup = await popupWith({ ...UNPAIRED, gekoppelt: true }, { os: 'mac' });
  assert.equal(popup.$('fehlt-titel').textContent, 'Nicht mehr mit der App verbunden', 'UI/UX ruling on #469');
  assert.equal(popup.$('fehlt-text').textContent, 'Die App lässt die Erweiterung nicht mehr zu. Mit «Verbinden» verbindet sie sich neu.');
  assert.equal(popup.$('verbinden').textContent, 'Verbinden');
  await popup.$('verbinden').listeners.click();
  assert.match(popup.opened[0], /&koppeln=[A-Za-z0-9_-]{43}$/);
});

test('steps 14, 19 and 20 in French and English', async () => {
  const fr = await popupWith({ ...UNPAIRED, sprache: 'fr', start: { zustand: 'unsicher', seit: 1 } });
  assert.equal(fr.$('fehlt-text').textContent, startWords('fr', 'chrome').linkUnsafe);
  const en = await popupWith({ ...UNPAIRED, sprache: 'en', start: { zustand: 'nicht-geklappt', seit: 1 } });
  assert.equal(en.$('fehlt-titel').textContent, 'The connection did not work.');
  const refused = await popupWith({ ...UNPAIRED, gekoppelt: true, sprache: 'en' });
  assert.equal(refused.$('fehlt-titel').textContent, 'No longer connected to the app');
  const unsafe = await popupWith({ ...UNPAIRED, start: { zustand: 'unsicher', seit: 1 } });
  assert.equal(unsafe.$('fehlt-titel').textContent, 'Noch nicht mit der App verbunden', 'step 19 keeps the title of step 8');
  assert.equal(refused.$('fehlt-text').textContent, 'The app no longer accepts the extension. “Connect” connects it again.');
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
