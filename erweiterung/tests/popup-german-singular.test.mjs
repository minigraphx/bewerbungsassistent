// #557, from the UI/UX check of #547: the popup's German run notes and counts use the singular for one, and a no-break
// space joins the number to the word after it, as French and English already do. Invented counts only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { popupWords } from '../lib/popup-words.js';
import { noteSentence } from '../lib/run-notes.js';

const NBSP = String.fromCharCode(0xa0);
const NOTES = [
  ['spaeter', {}, `1${NBSP}weiteres neues Inserat kommt bei der nächsten Suche dran.`,
    `2${NBSP}weitere neue Inserate kommen bei der nächsten Suche dran.`],
  ['ohne-text', {}, `1${NBSP}Inserat ohne lesbaren Text.`, `2${NBSP}Inserate ohne lesbaren Text.`],
  ['nicht-geladen', {}, `1${NBSP}Inserat nicht geladen, es kommt bei der nächsten Suche wieder.`,
    `2${NBSP}Inserate nicht geladen, sie kommen bei der nächsten Suche wieder.`],
  ['seite-spaeter', {}, `1${NBSP}Inserat kommt bei der nächsten Suche dran.`, `2${NBSP}Inserate kommen bei der nächsten Suche dran.`],
  ['ausgelassen', { hoechstens: 10 }, `1${NBSP}Suche ausgelassen (höchstens 10).`, `2${NBSP}Suchen ausgelassen (höchstens 10).`],
];

for (const [code, more, one, two] of NOTES) {
  test(`de: the popup words ${code} in the singular for one and in the plural for two`, () => {
    assert.equal(noteSentence({ code, anzahl: 1, ...more }, 'jobs.ch', 'de'), one);
    assert.equal(noteSentence({ code, anzahl: 2, ...more }, 'jobs.ch', 'de'), two);
  });
}

test('de: the end of a run counts one new hit in the singular', () => {
  const words = popupWords('de');
  assert.equal(words.done(1), `Fertig: 1${NBSP}neuer Treffer.`);
  assert.equal(words.done(2), `Fertig: 2${NBSP}neue Treffer.`);
  assert.equal(words.stoppedAt(1), `Abgebrochen: 1${NBSP}neuer Treffer bis dahin.`);
  assert.equal(words.stoppedAt(2), `Abgebrochen: 2${NBSP}neue Treffer bis dahin.`);
});
