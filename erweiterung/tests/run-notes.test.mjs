// A portal's run line in the person's language (#547): what the run notes is stored as codes (`notizen`), never as
// German text, and the popup and the app's page Stellen each word a code from the same catalog sentence. German stays
// word for word as the run wrote it before. Invented portals' data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { GERMAN_NOTES, GERMAN_ONE, NOTE, noteSentence } from '../lib/run-notes.js';
import { searchPortal } from '../lib/search.js';
import { germanIn } from './german-words.mjs';

const PLAN = {
  art: 'stelle', portale: ['jobs.ch'], stichworte: ['Begriff1'], nischen: [], kantone: ['BE'], orte: ['Nordstadt'],
  plz: [], regionen: [], max_seiten: 1,
};
const LANGUAGES = ['de', 'fr', 'en'];
const CATALOG = JSON.parse(readFileSync(new URL('../../bewerbungen/sprachen/suche.json', import.meta.url), 'utf8'));
const WITH_COUNT = [NOTE.later, NOTE.unreadable, NOTE.notLoaded, NOTE.siteLater, NOTE.skipped];
const VALUES = { wert: 'Beruf7', host: 'anmelden.example', hoechstens: 10 };
// Every German text the run wrote before #547, as it wrote it
const OLD_GERMAN = ['weitere neue Inserate kommen', 'ohne lesbaren Text', 'nicht geladen, sie kommen', 'Suche abgebrochen',
  'gründliche Suche', 'liefert gerade für jede Suche', 'Zeitüberschreitung', 'kennt'];

function fakeApp(wanted = []) {
  return {
    async request(method, path, body) {
      if (path === '/api/suche/sichten') return { holen: wanted, bekannt: 0, gefiltert: [] };
      if (path === '/api/suche/treffer') return { neu: body.treffer.length };
      return {};
    },
  };
}

function fakeBrowser({ list, details = async () => ({ ok: true, value: { text: 'Text' } }) }) {
  return {
    openTab: async () => 7, async inject() {}, async navigate() {}, async closeTab() {},
    async run(tab, portal, method, args) {
      return method === 'list' ? list(args) : details(args);
    },
  };
}

const hit = (n) => ({ link: `https://jobs.example/${n}`, stelle: `Stelle ${n}`, firma: 'Firma7', portal: 'jobs.ch', portal_id: String(n) });
const deps = (browser, app = fakeApp(), extra = {}) => ({ app, browser, report: () => {}, sleep: async () => {}, ...extra });
const codesOf = (summary) => (summary.notizen || []).map((item) => item.code);
const noGerman = (summary) => OLD_GERMAN.forEach((text) => assert.ok(!JSON.stringify(summary).includes(text), `${text}: ${JSON.stringify(summary)}`));

test('a query that fails with its own reason is a code, not the raw text (#513 kept it raw)', async () => {
  const browser = fakeBrowser({ list: async () => ({ ok: false, fehler: 'Zeitüberschreitung beim Laden' }) });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.deepEqual(summary.notizen, [{ code: 'unbekannt' }]);
  assert.equal(summary.problem, '');
  noGerman(summary);
});

test('a status of the portal is a code with its number', async () => {
  const browser = fakeBrowser({ list: async () => ({ ok: false, fehler: 'Antwort 503', status: 503 }) });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.deepEqual(summary.notizen, [{ code: 'status', status: 503 }]);
  assert.equal(summary.problem, '');
});

test('an occupation the portal does not know is a code with the term', async () => {
  const browser = fakeBrowser({ list: async () => ({ ok: false, fehler: 'x', code: 'beruf-unbekannt' }) });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.deepEqual(summary.notizen, [{ code: 'beruf-unbekannt', wert: 'Begriff1' }]);
});

test('ads for later, without text and not loaded are codes with their counts', async () => {
  const hits = [1, 2, 3, 4].map(hit);
  let call = 0;
  const browser = fakeBrowser({
    list: async () => ({ ok: true, value: { hits, more: false } }),
    details: async () => {
      call += 1;
      return call === 1 ? { ok: false, fehler: 'Antwort 429' } : { ok: true, value: { text: call === 2 ? '' : 'Text' } };
    },
  });
  const summary = await searchPortal('jobs.ch', { ...PLAN, max_texte: 3 }, deps(browser, fakeApp(hits.map((h) => `jobs.ch:${h.portal_id}`))));
  assert.deepEqual(summary.notizen, [{ code: 'spaeter', anzahl: 1 }, { code: 'ohne-text', anzahl: 1 }, { code: 'nicht-geladen', anzahl: 1 }]);
  noGerman(summary);
});

test('a cancelled run, a fallback and a portal set aside are codes', async () => {
  const cancelled = await searchPortal('jobs.ch', PLAN, deps(fakeBrowser({ list: async () => ({ ok: true, value: { hits: [], more: false } }) }),
    fakeApp(), { cancelled: () => true }));
  assert.deepEqual(codesOf(cancelled), ['abgebrochen']);
  const fallback = await searchPortal('jobs.ch', PLAN, deps(fakeBrowser({ list: async () => ({ ok: true, value: { hits: [], more: false, fallback: 'x' } }) })));
  assert.deepEqual(codesOf(fallback), ['rueckfall']);
  assert.equal(fallback.rueckfall, true);
  const full = [1, 2].map(hit);
  const plan = { ...PLAN, orte: ['Nordstadt', 'Südstadt'] };
  const repeated = await searchPortal('jobs.ch', plan, deps(fakeBrowser({ list: async () => ({ ok: true, value: { hits: full, more: true } }) })));
  assert.deepEqual(codesOf(repeated), ['ausgesetzt']);
  [cancelled, fallback, repeated].forEach(noGerman);
});

test('each code has its German sentence in the app catalog, with French and English', () => {
  for (const [code, german] of Object.entries(GERMAN_NOTES)) {
    assert.ok(Object.hasOwn(CATALOG, german), `${code}: ${german}`);
    if (WITH_COUNT.includes(code)) {
      const one = oneOf(code, german);
      assert.ok(Object.hasOwn(CATALOG, one), `${code}: ${one}`);
    }
  }
});

// the catalog's sentence for exactly one: its own where German needs it (#556), else the plural with 1
function oneOf(code, german) {
  return Object.hasOwn(GERMAN_ONE, code) ? GERMAN_ONE[code] : german.replace('{anzahl}', '1');
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, name) => (values[name] === undefined ? all : String(values[name])));

for (const language of LANGUAGES) {
  test(`${language}: the popup words each code as the app's catalog does`, () => {
    for (const [code, german] of Object.entries(GERMAN_NOTES)) {
      for (const anzahl of WITH_COUNT.includes(code) ? [1, 5] : [undefined]) {
        const key = anzahl === 1 ? oneOf(code, german) : german;
        const values = { ...VALUES, anzahl, portal: 'jobs.ch' };
        const expected = fill(language === 'de' ? key : CATALOG[key][language], values);
        assert.equal(noteSentence({ code, ...VALUES, anzahl }, 'jobs.ch', language), expected);
      }
    }
  });
}

for (const language of ['fr', 'en']) {
  test(`${language}: no German word in a portal's line`, () => {
    const notizen = Object.keys(GERMAN_NOTES).map((code) => ({ code, ...VALUES, anzahl: 5 }));
    const line = describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 4, neu: 2, problem: '', notizen: [
      ...notizen, { code: 'status', status: 503 }] }, ictjobs: { treffer: 0, neu: 0, problem: '', ausgesetzt: true } } } }, language);
    for (const portal of line.portals) assert.deepEqual(germanIn(portal.text.replaceAll('Beruf7', ''), language), [], portal.text);
    assert.deepEqual(germanIn(line.step, language), [], line.step);
  });
}

test('de: a line with codes reads word for word as before', () => {
  const line = describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 4, neu: 2, problem: '', notizen: [
    { code: 'spaeter', anzahl: 3 }, { code: 'ohne-text', anzahl: 1 }] } } } }).portals[0].text;
  const nb = String.fromCharCode(0xa0); // a count keeps its noun since #557
  assert.equal(line, `jobs.ch: 4 gefunden, 2 neu – 3${nb}weitere neue Inserate kommen bei der nächsten Suche dran. 1${nb}Inserat ohne lesbaren Text.`);
});
