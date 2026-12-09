// #528 (0.4.0 design review S9): after a run the popup shows only a portal that was not searched in danger colours. A
// portal that searched and then stopped early, with hits or without, shows warning colours, #8a5a00 on #fff4dc, as the
// app's notices do (docs/design/system/tokens.json). Invented portals' data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { popupWith } from './popup-harness.mjs';

const CSS = readFileSync(new URL('../popup.css', import.meta.url), 'utf8');
const PLAN = { art: 'stelle', portale: ['job-room', 'jobs.ch', 'ictjobs', 'jobscout24'] };
const SEARCH = { stichwort: 'Begriff1', ort: 'Nordstadt', treffer: 0 };
const PORTALS = {
  // searched to the end, no problem: no line of its own
  ictjobs: { treffer: 7, neu: 2, problem: '', abfragen: [{ ...SEARCH, treffer: 7 }] },
  // hits, then a stop
  'job-room': { treffer: 12, neu: 3, problem: '', grund: 'timeout', abfragen: [{ ...SEARCH, treffer: 12 }] },
  // searched without a hit, then a stop: it was searched, so a warning too
  jobscout24: { treffer: 0, neu: 0, problem: '', grund: 'seite-geaendert', abfragen: [SEARCH] },
  // stopped before any search ended
  'jobs.ch': { treffer: 0, neu: 0, problem: '', grund: 'timeout', abfragen: [] },
};

const finished = (sprache) => popupWith({
  verbunden: true, version: '1', app: 'http://127.0.0.1:1', sprache, gekoppelt: true, zustand: 'gekoppelt', plan: PLAN,
  lauf: { zustand: 'fertig', beginn: '2026-12-06T07:58:00', ende: '2026-12-06T08:12:00',
    ergebnis: { portale: PORTALS, hinweise: ['Ein Hinweis der App.'] } },
});

for (const language of ['de', 'fr', 'en']) {
  test(`${language}: each state of a portal has its class in #hinweise`, async () => {
    const popup = await finished(language);
    const classOf = Object.fromEntries(popup.$('hinweise').children.map((item) => [item.textContent.split(/\s?:/)[0], item.className]));
    assert.deepEqual(classOf, {
      'Job-Room': 'hinweis', jobscout24: 'hinweis', 'jobs.ch': 'fehler', 'Ein Hinweis der App.': '',
    });
  });
}

test('describeRun names the level of each portal line: danger only when not searched', () => {
  const { portals } = describeRun({ zustand: 'fertig', ergebnis: { portale: PORTALS } });
  assert.deepEqual(portals.map(({ problem, level }) => ({ problem, level })), [
    { problem: false, level: '' }, { problem: true, level: 'hinweis' }, { problem: true, level: 'hinweis' },
    { problem: true, level: 'fehler' }]);
  // UI/UX on #547: a portal set aside searched and stopped on purpose, a warning even before any search ended
  const aside = describeRun({ zustand: 'fertig', ergebnis: { portale: { jobscout24: { treffer: 0, neu: 0, problem: '', ausgesetzt: true,
    notizen: [{ code: 'ausgesetzt' }], abfragen: [] } } } });
  assert.equal(aside.portals[0].level, 'hinweis');
  const older = describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 0, neu: 0, problem: 'jobs.ch: Antwort 500' } } } });
  assert.equal(older.portals[0].level, 'hinweis', 'a run without its searches listed cannot tell; it keeps its counts');
});

test('a warning line is #8a5a00 on #fff4dc, as the app; a danger line stays red', () => {
  const light = CSS.slice(0, CSS.indexOf('@media (prefers-color-scheme: dark)'));
  assert.match(light, /--warn: #8a5a00;/);
  assert.match(light, /--warn-soft: #fff4dc;/, 'the app\'s warning-bg (docs/design/system/tokens.json)');
  assert.match(CSS, /\n#hinweise li\.hinweis \{ color: var\(--warn\); background: var\(--warn-soft\); \}/);
  assert.match(CSS, /\.fehler \{ color: var\(--bad\); \}/, 'other red lines of the popup keep their colour');
});

test('a danger line has its own box too, #b3261e on #fde7e5, the app\'s danger-bg (UI/UX on #528)', () => {
  const light = CSS.slice(0, CSS.indexOf('@media (prefers-color-scheme: dark)'));
  assert.match(light, /--bad: #b3261e;/);
  assert.match(light, /--bad-soft: #fde7e5;/);
  assert.match(CSS.slice(CSS.indexOf('@media (prefers-color-scheme: dark)')), /--bad-soft: #3d1f1d;/);
  assert.match(CSS, /#hinweise li\.fehler \{ color: var\(--bad\); background: var\(--bad-soft\); \}/);
  assert.match(CSS, /#hinweise li\.fehler, #hinweise li\.hinweis \{ list-style: none; margin: 4px 0 4px -18px;/, 'the box is the marker');
});
