// The popup's French and English words as UI/UX ruled on #547 (9.12.2026): the run's stop and cancel words, a few
// English sentences, and a number never parted from its noun at a line end (a no-break space, fr and en only).
// German stays byte for byte. Invented values only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { popupWords } from '../lib/popup-words.js';
import { noteSentence } from '../lib/run-notes.js';
import { runWords } from '../lib/run-words.js';

const NBSP = String.fromCharCode(0xa0);
const LANGUAGES = ['de', 'fr', 'en'];
const COUNTED = ['spaeter', 'ohne-text', 'nicht-geladen', 'seite-spaeter', 'ausgelassen'];
// Arguments that every word of the popup takes without failing
const ARGS = ['Wert1', 2, 3, 4];

/** Every text a popup word makes: plain words as they are, functions called with sample values. */
function said(value) {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return said(value(...ARGS));
  if (Array.isArray(value)) return value.flatMap(said);
  if (value && typeof value === 'object') return Object.values(value).flatMap(said);
  return [];
}

for (const language of LANGUAGES) {
  test(`${language}: no popup word holds a placeholder that was never filled in`, () => {
    for (const text of said(popupWords(language))) assert.ok(!text.includes('${'), text);
  });
}

test('fr: the cannot-read line has its no-break space before the colon', () => {
  assert.equal(popupWords('fr').unreadable,
    `Impossible de lire cette page. Si elle charge encore${NBSP}: attendre un instant et rouvrir l'extension.`);
});

test('fr: a run that broke off was interrupted', () => {
  assert.equal(popupWords('fr').failed, "La recherche s'est interrompue.");
  assert.equal(popupWords('fr').lastFailed, "La dernière recherche s'est interrompue.");
  assert.equal(popupWords('en').failed, 'The search stopped.');
  assert.equal(popupWords('en').lastFailed, 'The last search stopped.');
});

test('the stop button cancels the search, as the bar of #96 says it', () => {
  assert.equal(popupWords('fr').searchAbort, 'Annuler la recherche');
  assert.equal(popupWords('en').searchAbort, 'Cancel search');
  assert.equal(popupWords('de').searchAbort, 'Suche abbrechen');
});

test('en: a cancelled run says cancelled', () => {
  assert.equal(popupWords('en').stopped, ' (cancelled)');
  assert.equal(popupWords('en').stoppedAt(3), `Cancelled: 3${NBSP}new results by then.`);
});

test('en: the start, the rating foot and missing access read as UI/UX worded them', () => {
  assert.equal(popupWords('en').starting, 'Starting search…');
  assert.equal(popupWords('en').ratingFoot, "The AI's assessment; it can be wrong");
  assert.equal(noteSentence({ code: 'zugriff-fehlt' }, 'jobs.ch', 'en'),
    'Access is missing. A page of the extension asks for it; search again after allowing it.');
});

test('the ads that follow at the next search', () => {
  const later = (anzahl, language) => noteSentence({ code: 'seite-spaeter', anzahl }, 'beispiel.ch', language);
  assert.equal(later(1, 'en'), `1${NBSP}ad follows in the next search.`);
  assert.equal(later(3, 'en'), `3${NBSP}ads follow in the next search.`);
  assert.equal(later(1, 'fr'), `1${NBSP}annonce suivra à la prochaine recherche.`);
  assert.equal(later(3, 'fr'), `3${NBSP}annonces suivront à la prochaine recherche.`);
  assert.equal(later(3, 'de'), `3${NBSP}Inserate kommen bei der nächsten Suche dran.`);
});

for (const language of ['fr', 'en']) {
  test(`${language}: a number and its noun never part at a line end`, () => {
    for (const n of [1, 3]) {
      assert.ok(popupWords(language).newHits(n).startsWith(`${n}${NBSP}`), popupWords(language).newHits(n));
      for (const code of COUNTED) {
        const sentence = noteSentence({ code, anzahl: n, hoechstens: 10 }, 'jobs.ch', language);
        assert.ok(sentence.startsWith(`${n}${NBSP}`), sentence);
      }
    }
    const [found, fresh] = runWords(language).counts(4, 2).split(', ');
    assert.ok(found.startsWith(`4${NBSP}`) && fresh.startsWith(`2${NBSP}`), runWords(language).counts(4, 2));
  });
}

// Since #557 (UI/UX on #547) a German count keeps its noun as fr and en do; «4 gefunden, 2 neu» has no noun and keeps
// its ordinary space
test('de: a count keeps its noun, found and new keep their ordinary space', () => {
  assert.equal(popupWords('de').newHits(3), `3${NBSP}neue Treffer`);
  assert.equal(runWords('de').counts(4, 2), '4 gefunden, 2 neu');
  for (const code of COUNTED) assert.ok(noteSentence({ code, anzahl: 3, hoechstens: 10 }, 'jobs.ch', 'de').startsWith(`3${NBSP}`), code);
});
