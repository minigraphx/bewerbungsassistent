// The popup's view «Mit Code verbinden» (#471, G137; docs/design/erweiterung-lokal.md, steps 14, 15, 18–20 of
// «Erste Kopplung ohne Native Messaging», with the UI/UX rulings on #469 and #471). The worker is stubbed; what it does
// with the code is tests/code-pairing.test.mjs. Codes are invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CODE_VIEW_KEY, CODE_VIEW_MS } from '../lib/code-input.js';
import { startWords } from '../lib/start-words.js';
import { popupWith, settle } from './popup-harness.mjs';

const HTML = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../popup.css', import.meta.url), 'utf8');
const DESIGN = readFileSync(new URL('../../docs/design/erweiterung-lokal.md', import.meta.url), 'utf8');
const TEXTS = DESIGN.slice(DESIGN.indexOf('**Texte.** Wo «Sie» steht'), DESIGN.indexOf('**UI/UX-Entscheid (4.12.2026):**'));
const NBSP = String.fromCharCode(0xa0);
const DONE_WAIT_MS = 2100;

const UNPAIRED = { verbunden: false, zustand: 'nicht-gekoppelt', gekoppelt: false, browser: 'chrome', start: null, lauf: null };
const CLOSED = { ...UNPAIRED, zustand: 'nicht-offen' };
const CONNECTED = { verbunden: true, version: '0.4.0', app: 'http://127.0.0.1:31470/', plan: null, lauf: null, sprache: 'de' };
const JUST_NOW = () => ({ [CODE_VIEW_KEY]: Date.now() - 60 * 1000 });
const WORDS = startWords('de', 'chrome');

/** The row of the table «Texte» whose German cell is `german`; French with the catalog's non-breaking spaces. */
function rowOf(german) {
  const rows = TEXTS.split('\n').filter((line) => line.startsWith('| ') && line.split(' | ')[1] === german);
  assert.equal(rows.length, 1, `one row «${german}»`);
  const [de, fr, en] = rows[0].split(' | ').slice(1).map((cell) => cell.replace(/ \|$/, ''));
  return { de, fr: fr.replace(/«/g, `«${NBSP}`).replace(/»/g, `${NBSP}»`).replace(/ ([:?])/g, `${NBSP}$1`), en };
}

async function typeAndSend(popup, value) {
  popup.$('code-feld').value = value;
  await popup.$('code-form').listeners.submit({ preventDefault() {} });
  await settle();
}

test('step 8: «Mit Code verbinden» comes last and quiet, after «Verbinden» and its two lines', async () => {
  const { $ } = await popupWith(UNPAIRED);
  assert.equal($('mit-code').hidden, false);
  assert.equal($('mit-code').textContent, 'Mit Code verbinden');
  assert.equal($('mit-code-oben').hidden, true);
  assert.equal($('verbinden').classList.contains('zweitrangig'), false);
  assert.equal($('code').hidden, true);
  const order = ['mit-code-oben', 'verbinden', 'fehlt-dialog', 'fehlt-immer', 'mit-code'].map((id) => HTML.indexOf(`id="${id}"`));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(HTML, /<button id="mit-code" type="button" class="link">/, 'quiet, and no longer hidden');
  assert.match(CSS, /#mit-code \{[^}]*display: block;[^}]*margin-top: 6px;/, 'the space of the two lines above it (UI/UX on #469)');
});

test('step 14 after 40 seconds: «Mit Code verbinden» is the primary button and «Verbinden» comes second', async () => {
  const { $ } = await popupWith({ ...UNPAIRED, start: { zustand: 'nicht-geklappt', seit: 1 } });
  assert.equal($('mit-code-oben').hidden, false);
  assert.equal($('mit-code-oben').classList.contains('link'), false);
  assert.equal($('verbinden').classList.contains('zweitrangig'), true);
  assert.equal($('mit-code').hidden, true, 'one offer only');
});

test('no offer while the app is not open or still opening', async () => {
  for (const answer of [CLOSED, { ...CLOSED, start: { zustand: 'still', seit: 1 } },
    { ...UNPAIRED, start: { zustand: 'wartet', seit: Date.now() } }]) {
    const { $ } = await popupWith(answer);
    assert.equal($('mit-code').hidden, true, JSON.stringify(answer.start));
    assert.equal($('mit-code-oben').hidden, true);
    assert.equal($('code').hidden, true);
  }
});

test('step 15: the click opens the view with its words, the field empty and in focus, and keeps the time', async () => {
  for (const button of ['mit-code', 'mit-code-oben']) {
    const before = Date.now();
    const popup = await popupWith({ ...UNPAIRED, start: { zustand: 'nicht-geklappt', seit: 1 } });
    await popup.$(button).listeners.click();
    await settle();
    const { $ } = popup;
    assert.equal($('fehlt').hidden, true);
    assert.equal($('code').hidden, false);
    assert.equal($('code-hinweis').hidden, true, 'no line above it after a click');
    assert.equal($('code-titel').textContent, 'Mit Code verbinden');
    assert.equal($('code-wo').textContent, 'Den Code zeigt die App unter Einstellungen, «Browser und Erweiterung», mit «Code zum '
      + 'Verbinden anzeigen».');
    assert.equal($('code-label').textContent, 'Code aus der App');
    assert.equal($('code-verbinden').textContent, 'Verbinden');
    assert.equal($('code-abbrechen').textContent, 'Abbrechen');
    assert.equal($('code-feld').value, '');
    assert.equal(popup.document.activeElement, $('code-feld'));
    assert.ok(popup.stored[CODE_VIEW_KEY] >= before, 'storage.session knows since when');
    assert.equal(popup.opened.length, 0, 'no link');
  }
});

test('the field: monospace and upper case, 11 characters wide, nothing filled in, Enter sends, no placeholder', () => {
  const field = HTML.match(/<input id="code-feld"[^>]*>/)[0];
  for (const attribute of ['autocomplete="off"', 'autocapitalize="characters"', 'spellcheck="false"', 'type="text"']) {
    assert.ok(field.includes(attribute), attribute);
  }
  assert.doesNotMatch(field, /placeholder/);
  assert.match(HTML, /<button id="code-verbinden" type="submit">/, 'Enter in the field submits the form');
  assert.match(HTML, /<label id="code-label" for="code-feld">/);
  const rule = CSS.match(/#code-feld \{[^}]*\}/)[0];
  assert.match(rule, /font-family: [^;]*monospace/);
  assert.match(rule, /text-transform: uppercase/);
  assert.match(rule, /width: calc\(11ch /);
});

test('the view opens again within 10 minutes, empty and in focus, and only while nothing is paired', async () => {
  const again = await popupWith(UNPAIRED, { session: JUST_NOW() });
  assert.equal(again.$('code').hidden, false);
  assert.equal(again.$('code-feld').value, '');
  assert.equal(again.document.activeElement, again.$('code-feld'));

  const late = await popupWith(UNPAIRED, { session: { [CODE_VIEW_KEY]: Date.now() - CODE_VIEW_MS - 1000 } });
  assert.equal(late.$('code').hidden, true);
  const paired = await popupWith(CONNECTED, { session: JUST_NOW() });
  assert.equal(paired.$('code').hidden, true);
  const closed = await popupWith(CLOSED, { session: JUST_NOW() });
  assert.equal(closed.$('code').hidden, true, 'without the app no code helps');
});

test('«Abbrechen» ends the view and its reopening', async () => {
  const popup = await popupWith(UNPAIRED, { session: JUST_NOW() });
  await popup.$('code-abbrechen').listeners.click();
  await settle();
  assert.equal(popup.$('code').hidden, true);
  assert.equal(popup.$('fehlt').hidden, false);
  assert.equal(CODE_VIEW_KEY in popup.stored, false);
});

test('step 19 after «Abbrechen»: the notice offers the code first and the link second, as after 40 seconds', async () => {
  const popup = await popupWith({ ...UNPAIRED, start: { zustand: 'unsicher', seit: 1 } });
  assert.equal(popup.$('code').hidden, false);
  await popup.$('code-abbrechen').listeners.click();
  await settle();
  assert.equal(popup.$('fehlt').hidden, false);
  assert.equal(popup.$('mit-code-oben').hidden, false);
  assert.equal(popup.$('verbinden').classList.contains('zweitrangig'), true);
  assert.equal(popup.$('mit-code').hidden, true);
});

test('step 20 on Linux: «Verbinden» leads to the view, not to a link, and keeps «Abbrechen»', async () => {
  const popup = await popupWith({ ...UNPAIRED, gekoppelt: true }, { os: 'linux' });
  assert.equal(popup.$('fehlt-titel').textContent, 'Nicht mehr mit der App verbunden');
  assert.equal(popup.$('code').hidden, true);
  assert.equal(popup.$('fehlt-dialog').hidden, true, 'no link, so no dialog of the browser');
  assert.equal(popup.$('fehlt-immer').hidden, true);
  await popup.$('verbinden').listeners.click();
  await settle();
  assert.equal(popup.$('code').hidden, false);
  assert.equal(popup.$('code-abbrechen').hidden, false);
  assert.deepEqual(popup.opened, []);
  assert.equal(popup.sent.filter((m) => m.art === 'app-warten').length, 0);
});

test('Linux unpaired: the view under the Linux line has no «Abbrechen», «Verbinden» stands alone', async () => {
  const linux = await popupWith(UNPAIRED, { os: 'linux' });
  assert.equal(linux.$('code-hinweis-text').textContent, WORDS.linuxCode);
  assert.equal(linux.$('code-abbrechen').hidden, true);
  assert.equal(linux.$('code-verbinden').hidden, false);
  assert.equal(linux.$('fehlt-dialog').hidden, true);
  assert.equal(linux.$('fehlt-immer').hidden, true);
  assert.match(CSS, /\.code__knoepfe button \{ flex: 1; \}/, 'alone it takes the full width');

  const mac = await popupWith(UNPAIRED, { session: JUST_NOW() });
  assert.equal(mac.$('code-abbrechen').hidden, false);
  assert.equal(mac.$('fehlt-dialog').hidden, false);
  assert.equal(mac.$('fehlt-immer').hidden, false);
});

test('a wrong length or a character no code has: said at once, input and focus stay, nothing goes out', async () => {
  const popup = await popupWith(UNPAIRED, { session: JUST_NOW() });
  await typeAndSend(popup, 'acd4f-7kmx');
  assert.equal(popup.$('code-meldung').textContent, 'Der Code hat 10 Zeichen, hier sind es 9.');
  assert.equal(popup.$('code-feld').value, 'acd4f-7kmx');
  assert.equal(popup.document.activeElement, popup.$('code-feld'));
  assert.equal(popup.$('code-feld').getAttribute('aria-invalid'), 'true', 'while a message stands under the field');
  assert.equal(popup.$('code-feld').selected, false, 'the cursor stays at the end');
  await typeAndSend(popup, 'ACD4F-7KMX0');
  assert.equal(popup.$('code-meldung').textContent, '0, 1, I, L und O kommen im Code nicht vor. Bitte nochmals vergleichen.');
  assert.equal(popup.$('code-feld').value, 'ACD4F-7KMX0');
  assert.equal(popup.$('code-feld').getAttribute('aria-invalid'), 'true');
  assert.equal(popup.$('code-feld').selected, false);
  assert.equal(popup.sent.filter((m) => m.art === 'code-verbinden').length, 0);
  popup.$('code-feld').listeners.input();
  assert.equal(popup.$('code-meldung').textContent, '', 'typing again clears the line');
  assert.equal(popup.$('code-feld').getAttribute('aria-invalid'), null, 'and the mark with it');
  assert.match(HTML, /<input id="code-feld"[^>]*aria-describedby="code-meldung"/);
  assert.match(HTML, /<p id="code-meldung" class="fehler" role="alert">/);
});

test('while the worker checks: «Code wird geprüft …» with the busy bar, and the code goes out read as the app made it', async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const popup = await popupWith(UNPAIRED, { session: JUST_NOW(), code: () => held });
  popup.$('code-feld').value = 'acd4s 7kmxq';
  const sending = popup.$('code-form').listeners.submit({ preventDefault() {} });
  await settle();
  assert.equal(popup.$('code-pruefung').hidden, false);
  assert.equal(popup.$('code-pruefung-text').textContent, 'Code wird geprüft …');
  assert.equal(popup.$('code-verbinden').disabled, true);
  assert.equal(popup.$('code-meldung').textContent, '');
  assert.deepEqual(popup.sent.filter((m) => m.art === 'code-verbinden'), [{ art: 'code-verbinden', code: 'ACD457KMXQ' }]);
  assert.equal(popup.$('code-feld').readOnly, true);
  release({ stand: 'passt-nicht' });
  await sending;
  assert.equal(popup.$('code-pruefung').hidden, true);
  assert.equal(popup.$('code-verbinden').disabled, false);
});

test('no port proves it, or the app refused it: the two texts of step 15, the input stays for another try', async () => {
  const cases = { 'passt-nicht': WORDS.codeNoMatch, 'gilt-nicht-mehr': WORDS.codeSpent, undefined: WORDS.codeNoMatch };
  for (const [stand, text] of Object.entries(cases)) {
    const popup = await popupWith(UNPAIRED, { session: JUST_NOW(), code: () => (stand === 'undefined' ? null : { stand }) });
    await typeAndSend(popup, 'ACD4F-7KMXQ');
    assert.equal(popup.$('code-meldung').textContent, text, stand);
    assert.equal(popup.$('code-feld').value, 'ACD4F-7KMXQ');
    assert.equal(popup.document.activeElement, popup.$('code-feld'));
    assert.equal(popup.$('code-feld').selected, stand === 'gilt-nicht-mehr', 'a new code replaces the spent one');
    assert.equal(popup.$('code-feld').getAttribute('aria-invalid'), 'true');
    assert.equal(popup.$('code').hidden, false);
    assert.equal(popup.$('verbindung').textContent, 'nicht verbunden');
  }
  assert.equal(WORDS.codeSpent, 'Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen.',
    'steps 18 and 19 in the popup');
});

test('connected: the header says «verbunden» with the line of step 15, then the popup is as usual', async () => {
  const popup = await popupWith([UNPAIRED, CONNECTED], { session: JUST_NOW(), code: () => ({ stand: 'verbunden' }) });
  await typeAndSend(popup, 'ACD4F-7KMXQ');
  assert.equal(popup.$('verbindung').textContent, 'verbunden');
  assert.equal(popup.$('verbindung').dataset.state, 'ok');
  assert.equal(popup.$('code-erfolg').hidden, false);
  assert.equal(popup.$('code-erfolg').textContent, 'Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst.');
  assert.equal(popup.$('code-form').hidden, true);
  assert.equal(popup.$('code-wo').hidden, true, 'where to find the code is no longer needed');
  assert.equal(popup.$('code-feld').value, '', 'the code stands nowhere once it is used');
  assert.equal(CODE_VIEW_KEY in popup.stored, false);
  await new Promise((resolve) => setTimeout(resolve, DONE_WAIT_MS));
  await settle();
  assert.equal(popup.$('code').hidden, true);
  assert.equal(popup.$('fehlt').hidden, true);
  assert.equal(popup.$('suchen').disabled, false);
});

test('the words of step 15 in German, French and English as the table «Texte» has them', () => {
  const keys = {
    codeWhere: 'Den Code zeigt die App unter Einstellungen, «Browser und Erweiterung», mit «Code zum Verbinden anzeigen».',
    codeLabel: 'Code aus der App', codeChecking: 'Code wird geprüft …',
    codeLength: 'Der Code hat 10 Zeichen, hier sind es {anzahl}.',
    codeCharacters: '0, 1, I, L und O kommen im Code nicht vor. Bitte nochmals vergleichen.',
    codeNoMatch: 'Dieser Code passt nicht. Bitte mit dem Code in der App vergleichen oder dort einen neuen anzeigen lassen.',
    codeSpent: 'Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen.',
    codeDone: 'Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst.',
    codeButton: 'Mit Code verbinden',
  };
  const buttons = rowOf('Verbinden · Abbrechen');
  for (const language of ['de', 'fr', 'en']) {
    const said = startWords(language, 'chrome');
    for (const [key, german] of Object.entries(keys)) assert.equal(said[key], rowOf(german)[language], `${language} ${key}`);
    assert.equal(`${said.connectButton} · ${said.codeCancel}`, buttons[language], `${language} buttons`);
  }
});

test('the view in French and English', async () => {
  const fr = await popupWith({ ...UNPAIRED, sprache: 'fr' }, { session: JUST_NOW() });
  assert.equal(fr.$('code-titel').textContent, 'Connecter avec un code');
  assert.equal(fr.$('code-label').textContent, "Code de l'app");
  assert.equal(fr.$('code-abbrechen').textContent, 'Annuler');
  await typeAndSend(fr, 'ACD4F7KMX');
  assert.equal(fr.$('code-meldung').textContent, 'Le code compte 10 caractères, ici il y en a 9.');
  const en = await popupWith({ ...UNPAIRED, sprache: 'en' }, { session: JUST_NOW() });
  assert.equal(en.$('code-verbinden').textContent, 'Connect');
  assert.equal(en.$('code-wo').textContent, 'The app shows the code under Settings, “Browser and extension”, with “Show a connection '
    + 'code”.');
});
