// #556 guard (and, from the UI/UX ruling, M2: the German singular «1 Inserat ohne lesbaren Text»): in the popup a portal's line with counted notes alone already names the portal first and has no
// catch-up sentence, which only a fallback brings. Invented runs only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { noteSentence } from '../lib/run-notes.js';
import { runWords } from '../lib/run-words.js';

const portal = { treffer: 12, neu: 3, problem: '', notizen: [{ code: 'spaeter', anzahl: 3 }], abfragen: [{ stichwort: 'Begriff1', treffer: 12 }] };

for (const language of ['de', 'fr', 'en']) {
  test(`${language}: a line of counted notes alone names its portal first and does not promise a catch-up`, () => {
    const words = runWords(language);
    const [line] = describeRun({ zustand: 'fertig', ergebnis: { portale: { ictjobs: portal } } }, language).portals;
    assert.ok(line.text.startsWith(`ictjobs${words.colon} ${words.counts(12, 3)} – `), line.text);
    assert.ok(!line.text.includes(words.catchUp), line.text);
  });
}

test('de: one ad without readable text is «1 Inserat», two are «2 Inserate»', () => {
  assert.equal(noteSentence({ code: 'ohne-text', anzahl: 1 }, 'jobs.ch', 'de'), `1${String.fromCharCode(0xa0)}Inserat ohne lesbaren Text.`);
  assert.equal(noteSentence({ code: 'ohne-text', anzahl: 2 }, 'jobs.ch', 'de'), `2${String.fromCharCode(0xa0)}Inserate ohne lesbaren Text.`);
});
