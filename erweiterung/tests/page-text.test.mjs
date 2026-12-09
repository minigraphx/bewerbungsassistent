// Notes and error messages of the extension in the app's language (#96): the scripts in a page and the service worker
// write German, and the words leave the service worker in the app's language. German stays word for word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { barText } from '../lib/bar-text.js';
import { PAGE_TEXTS, forPage, translatePage } from '../lib/page-text.js';
import { germanIn } from './german-words.mjs';

const NBSP = String.fromCharCode(0xa0);
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// The native host answers the extension in German when it cannot reach the app (verifier's second reject, #96)
const HOST = '../desktop/native_host.py';

// What the scripts in a page and the service worker write, as they write it
const NOTES = {
  'form/rav-fields.js': [
    'PLZ / Ort bitte aus der Liste wählen.', 'Für diese Art von Bewerbung gehört die Adresse der Firma dazu: bitte ergänzen.',
    'Für eine elektronische Bewerbung braucht es E-Mail oder Link: bitte ergänzen.', 'Pensum bitte selbst wählen.',
    'Falls nach dem Absagegrund gefragt wird: bitte selbst wählen.',
  ],
  'form/fields.js': ['Ein Feld für nur eine Datei: bitte selbst wählen.'],
  'form/filler.js': ['Datei nicht erhalten', 'Keine Antwort'],
  'lib/apply.js': ['Dieser Tab gehört nicht mehr zum Bewerben.', 'Die Datei ist zu gross.', 'Die Felder fehlen.',
    'Bitte in der App nochmals auf „Bewerben“ klicken.'],
  'lib/rav.js': ['Es läuft schon ein Durchgang fürs RAV; der Tab ist jetzt vorn.', 'Bitte zuerst Bewerbungen ankreuzen.'],
  'lib/app.js': ['Verbindung zur App unterbrochen.', 'Fehler in der App'],
  'lib/kununu.js': ['Der Firmenname fehlt.'],
  'lib/missing-ads.js': ['Während einer Suche holt die Erweiterung keine Inserate. Nach der Suche bitte nochmals „Alle prüfen“ drücken.'],
  [HOST]: ['Die App startet nicht. Bitte den Bewerbungsbegleiter von Hand öffnen.', 'Die App antwortet nicht.',
    'Unerwarteter Fehler in der App, Details im Protokoll.', 'Antwort zu gross', 'Unbekannte Nachricht',
    'Die Anfrage hat eine unbekannte Form.', 'Diese Anfrage ist für die Erweiterung nicht erlaubt.'],
  'background.js': ['Die Seite lädt nicht.', 'Die App läuft nicht.', 'Das Inserat fehlt.', 'Es läuft schon eine Prüfung bei kununu.',
    'Die Firma fehlt.', 'Dieser Tab gehört nicht zum Bewerben.', 'Nur die App und das Popup dürfen die Suche starten.'],
};

test('every note and error message of the list is still written that way, and the list knows it', () => {
  for (const [path, texts] of Object.entries(NOTES)) {
    const code = source(path);
    for (const text of texts) {
      assert.ok(code.includes(text), `${path} no longer writes: ${text}`);
      assert.ok(Object.hasOwn(PAGE_TEXTS, text), `no French or English for: ${text}`);
    }
  }
});

for (const language of ['fr', 'en']) {
  test(`${language}: every note and error message has its words, without German`, () => {
    for (const [german, words] of Object.entries(PAGE_TEXTS)) {
      const text = words[language];
      assert.ok(text && text !== german, `${language}: ${german}`);
      assert.deepEqual(germanIn(text.replace(/\{\w+\}/g, ''), language), [], `${language}: ${text}`);
      assert.deepEqual(text.match(/\{\w+\}/g), german.match(/\{\w+\}/g), `the same placeholders: ${text}`);
    }
  });
}

test('de: a text stays as it is; an unknown text and an unknown language as well', () => {
  assert.equal(translatePage('Pensum bitte selbst wählen.', 'de'), 'Pensum bitte selbst wählen.');
  assert.equal(translatePage('Pensum bitte selbst wählen.', 'it'), 'Pensum bitte selbst wählen.');
  assert.equal(translatePage('Pensum bitte selbst wählen.', null), 'Pensum bitte selbst wählen.');
  assert.equal(translatePage('La connexion a échoué.', 'fr'), 'La connexion a échoué.', 'what the app wrote is in its language');
  assert.equal(translatePage(undefined, 'fr'), undefined);
});

test('fr and en: a note with a value keeps the value, and a known reason inside it is translated as well', () => {
  assert.equal(translatePage('Pensum bitte selbst wählen.', 'fr'), "Merci de choisir le taux d'activité soi-même.");
  assert.equal(translatePage('Datei nicht hochgeladen: Die Datei ist zu gross.', 'fr'), `Fichier non téléversé${NBSP}: le fichier est trop volumineux.`);
  assert.equal(translatePage('Datei nicht hochgeladen: Quota exceeded', 'en'), 'File not uploaded: Quota exceeded');
  assert.equal(translatePage('KI-Hilfe: Keine Antwort', 'en'), 'AI help: No response', 'English keeps the capital');
  assert.equal(translatePage('Datei nicht hochgeladen: Die Datei ist zu gross.', 'de'), 'Datei nicht hochgeladen: Die Datei ist zu gross.');
  assert.equal(translatePage('„lebenslauf.pdf“ ist 9 MB gross. Manche Formulare nehmen weniger.', 'en'), '“lebenslauf.pdf” is 9 MB. Some forms take less.');
  assert.equal(translatePage('KI-Hilfe: Keine Antwort', 'fr'), `Aide de l'IA${NBSP}: pas de réponse`);
});

test('fr: a reason the app wrote keeps its first letter; only a sentence from the list starts in lower case', () => {
  assert.equal(translatePage('Datei nicht hochgeladen: PDF introuvable.', 'fr'), `Fichier non téléversé${NBSP}: PDF introuvable.`);
  assert.equal(translatePage('KI-Hilfe: Claude ne répond pas.', 'fr'), `Aide de l'IA${NBSP}: Claude ne répond pas.`);
  assert.equal(translatePage('KI-Hilfe: Job-Room ne répond pas.', 'fr'), `Aide de l'IA${NBSP}: Job-Room ne répond pas.`);
  assert.equal(translatePage('KI-Hilfe: Die App antwortet nicht.', 'fr'), `Aide de l'IA${NBSP}: l'app ne répond pas.`);
  assert.equal(translatePage('KI-Hilfe: Die App antwortet nicht.', 'en'), "AI help: The app is not responding.");
});

test('fr and en: what the native host answers without the app is in the language of the app', () => {
  assert.equal(translatePage('Die App antwortet nicht.', 'fr'), "L'app ne répond pas.");
  assert.equal(translatePage('Die App startet nicht. Bitte den Bewerbungsbegleiter von Hand öffnen.', 'en'),
    'The app does not start. Please open Bewerbungsbegleiter yourself.');
  assert.equal(translatePage('Die App antwortet mit Fehler 502.', 'fr'), "L'app répond avec l'erreur 502.");
});

test('fr: a bar leaves the service worker with French notes and the words of its buttons', () => {
  const bar = forPage({ titel: 'Die Seite lädt nicht.', fehler: true, hinweise: ['Pensum bitte selbst wählen.', 'Note de l’app'], knoepfe: ['stoppen'] }, 'fr');
  assert.equal(bar.titel, 'La page ne se charge pas.');
  assert.deepEqual(bar.hinweise, ["Merci de choisir le taux d'activité soi-même.", 'Note de l’app']);
  assert.deepEqual(bar.knoepfe, ['stoppen']);
  assert.deepEqual(bar.worte, barText('fr').ui);
});

test('de: a bar keeps its words and gets the German button words', () => {
  const balken = { titel: 'Suche läuft: jobs.ch.', text: 'x', hinweise: ['Pensum bitte selbst wählen.'], knoepfe: ['suche_abbrechen'] };
  assert.deepEqual(forPage(balken, 'de'), { ...balken, worte: barText('de').ui });
  assert.deepEqual(forPage(balken, null), { ...balken, worte: barText('de').ui });
});

test('the bar in the page takes the words it is given and keeps its German ones word for word', () => {
  const code = source('form/bar.js');
  assert.match(code, /balken\.worte/);
  const german = barText('de').ui;
  for (const text of [...Object.values(german.knoepfe), ...german.legende, german.kopieren, german.kopiert, german.vonHand,
    german.pfadText, german.imDialog, german.nachOben, german.nachUnten, german.schliessen]) {
    assert.ok(code.includes(`'${text}'`), `form/bar.js: ${text}`);
  }
});

/** app-bridge.js in a page of the app whose <html lang> is the app's language. */
function bridgeAnswer(lang) {
  const posted = [];
  let onMessage = null;
  const window = {
    postMessage: (message) => posted.push(message),
    addEventListener: (type, listener) => { if (type === 'message') onMessage = listener; },
  };
  const context = {
    window, location: { origin: 'http://127.0.0.1:5000' },
    document: { documentElement: { lang, dataset: {} }, querySelector: () => ({}) },
    chrome: { runtime: {
      id: 'ext',
      getManifest: () => ({ version: '0.4.0', update_url: 'x' }),
      connect: () => { throw new Error('reloaded'); },
      sendMessage: () => Promise.reject(new Error('gone')),
    } },
  };
  window.window = window;
  vm.runInNewContext(source('app-bridge.js'), context);
  onMessage({ source: window, origin: 'http://127.0.0.1:5000', data: { quelle: 'bewerbungsbegleiter-seite', art: 'status' } });
  return new Promise((resolve) => setTimeout(() => resolve(posted.find((m) => m.art === 'antwort')), 10));
}

test('the page of the app hears that the extension does not answer, in the page language', async () => {
  assert.equal((await bridgeAnswer('de')).antwort.fehler, 'Die Erweiterung antwortet nicht. Bitte die Seite neu laden.');
  assert.equal((await bridgeAnswer('fr')).antwort.fehler, "L'extension ne répond pas. Merci de recharger la page.");
  assert.equal((await bridgeAnswer('en')).antwort.fehler, 'The extension is not responding. Please reload the page.');
  assert.equal((await bridgeAnswer('')).antwort.fehler, 'Die Erweiterung antwortet nicht. Bitte die Seite neu laden.');
});
