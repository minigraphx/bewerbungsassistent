// #576 (Andy, 10.12.2026), on top of #555: a portal search that stops partway (the page changed, the person cancelled,
// or reading ad texts stopped) still screens the hits it found and sends the wanted ones to the app; a hit whose text
// was not read goes without text, as one whose page has none, and the app loads it later (G37). The line then counts
// as usual; «nicht übernommen» stays for hits the app could not take. Nothing is ever submitted on a portal. Invented
// data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { reasonSentence } from '../lib/portal-status.js';
import { noteSentences } from '../lib/run-notes.js';
import { runWords } from '../lib/run-words.js';
import { SEND_SIZE, searchPortal } from '../lib/search.js';

const PORTAL = 'jobs.ch';
// four searches in one stage, five hits each
const PLAN = {
  art: 'stelle', portale: [PORTAL], stichworte: ['Begriff1', 'Begriff2'], nischen: [], kantone: ['BE'],
  orte: ['Nordstadt', 'Südstadt'], plz: [], regionen: [], max_seiten: 1, etappe_abfragen: 4, etappe_pause_sekunden: 10,
};
const PAGE_SIZE = 5;
const CHANGED = { ok: false, fehler: 'Die Treffer haben eine unbekannte Form.', changed: true };
const TEXT = { ok: true, value: { text: 'Inseratstext' } };
const NEW_PER_PART = 3;

const hit = (id) => ({ portal: PORTAL, portal_id: id, stelle: `Stelle ${id}`, firma: 'Muster AG', link: `https://example.org/${id}` });

function ownHits([query]) {
  const prefix = `${query.keyword}-${query.place || 'ch'}`;
  return { ok: true, value: { hits: Array.from({ length: PAGE_SIZE }, (_, i) => hit(`${prefix}-${i}`)), more: false } };
}

/** The app wants every hit with its text, takes NEW_PER_PART of each part as new and keeps what it got. */
function fakeApp({ down = false } = {}) {
  const sent = [];
  const screened = [];
  return {
    sent,
    screened,
    async request(method, path, data) {
      if (down && path !== '/api/suche/plan') throw Object.assign(new Error('Die App antwortet nicht.'), { appDown: true });
      if (path === '/api/suche/sichten') {
        screened.push(...data.treffer);
        return { holen: data.treffer.map((h) => `${h.portal}:${h.portal_id}`), nah: [] };
      }
      if (path === '/api/suche/treffer') {
        sent.push(...data.treffer);
        return { neu: Math.min(NEW_PER_PART, data.treffer.length) };
      }
      return {};
    },
  };
}

/** `list(n)` answers the n-th list, `details(n)` the n-th ad text; every call is recorded. */
function fakeBrowser({ list, details = () => TEXT }) {
  const asked = { list: 0, details: 0, other: [] };
  return {
    asked,
    async openTab() { return 7; },
    async inject() {},
    async run(tab, portal, method, args) {
      if (method !== 'list' && method !== 'details') {
        asked.other.push(method);
        return { ok: true, value: {} };
      }
      asked[method] += 1;
      return method === 'list' ? list(asked.list, args) : details(asked.details);
    },
    async closeTab() {},
  };
}

const deps = (browser, app, more = {}) => ({ app, browser, report() {}, sleep: async () => {}, ...more });
const lineOf = (summary, language) => describeRun({ zustand: 'fertig', ergebnis: { portale: { [PORTAL]: summary } } }, language).portals[0];
const withoutText = (sent) => sent.filter((h) => h.text === '').length;

test('a page that changes on the third search: the hits of the first two are screened and sent without text', async () => {
  const app = fakeApp();
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(app.screened.length, 2 * PAGE_SIZE);
  assert.equal(app.sent.length, 2 * PAGE_SIZE);
  assert.equal(withoutText(app.sent), 2 * PAGE_SIZE);
  // the changed page is not asked for texts any more
  assert.equal(browser.asked.details, 0);
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('a page that changes while reading texts: the unread hits go without text, none is dropped', async () => {
  const app = fakeApp();
  const browser = fakeBrowser({ list: (n, args) => ownHits(args), details: (n) => (n > SEND_SIZE ? CHANGED : TEXT) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(browser.asked.details, SEND_SIZE + 1);
  assert.deepEqual(app.sent.map((h) => h.portal_id).sort(), app.screened.map((h) => h.portal_id).sort());
  assert.equal(app.sent.length, 4 * PAGE_SIZE);
  assert.equal(withoutText(app.sent), 4 * PAGE_SIZE - SEND_SIZE);
  assert.equal(summary.treffer, 4 * PAGE_SIZE);
  assert.equal(summary.neu, 2 * NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('an ad that did not load before the stop is sent without text too, never dropped silently', async () => {
  const app = fakeApp();
  const failed = { ok: false, fehler: 'Zu viele Anfragen.' };
  const browser = fakeBrowser({ list: (n, args) => ownHits(args), details: (n) => (n === 2 ? failed : n === 4 ? CHANGED : TEXT) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app));
  assert.equal(app.sent.length, 4 * PAGE_SIZE);
  assert.equal(new Set(app.sent.map((h) => h.portal_id)).size, 4 * PAGE_SIZE);
  // read before the stop: the 1st and 3rd; the 2nd failed and the 4th met the changed page
  assert.equal(withoutText(app.sent), 4 * PAGE_SIZE - 2);
  assert.equal(summary.treffer, 4 * PAGE_SIZE);
});

test('the limit of texts per run holds after a stop as in a full run', async () => {
  const app = fakeApp();
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  await searchPortal(PORTAL, { ...PLAN, max_texte: 4 }, deps(browser, app));
  assert.equal(app.sent.length, 4);
});

test('a cancel during the searches: the hits found so far reach the app, the cancel stays in the line', async () => {
  const app = fakeApp();
  let searches = 0;
  const browser = fakeBrowser({ list: (n, args) => { searches = n; return ownHits(args); } });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app, { cancelled: () => searches >= 2 }));
  assert.equal(app.sent.length, 2 * PAGE_SIZE);
  assert.equal(browser.asked.details, 0);
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
  assert.deepEqual(summary.notizen.map((item) => item.code), ['abgebrochen']);
});

test('a cancel while reading texts: the unread hits go without text and no further text is read', async () => {
  const app = fakeApp();
  const browser = fakeBrowser({ list: (n, args) => ownHits(args) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app, { cancelled: () => browser.asked.details >= 3 }));
  assert.equal(browser.asked.details, 3);
  assert.equal(app.sent.length, 4 * PAGE_SIZE);
  assert.equal(withoutText(app.sent), 4 * PAGE_SIZE - 3);
  assert.equal(summary.neu, 2 * NEW_PER_PART);
});

test('a stop after hits the app already knows: «… gefunden, 0 neu», not «nicht übernommen»', async () => {
  const app = fakeApp();
  const knowsAll = { ...app, request: async (method, path, data) => (path === '/api/suche/sichten' ? { holen: [], nah: [] } : app.request(method, path, data)) };
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, knowsAll));
  assert.equal(app.sent.length, 0);
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, 0);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('the app unreachable after a stop: the hits stay «nicht übernommen»', async () => {
  const app = fakeApp({ down: true });
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, app));
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, 0);
  assert.equal(summary.nicht_uebernommen, true);
  assert.equal(summary.grund, 'seite-geaendert');
});

for (const language of ['de', 'fr', 'en']) {
  const words = runWords(language);
  const reason = reasonSentence(PORTAL, 'seite-geaendert', language);

  test(`${language}: stopped in the searches, the line counts the hits the app took`, async () => {
    const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser, fakeApp())), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(2 * PAGE_SIZE, NEW_PER_PART)}. ${reason}`);
  });

  test(`${language}: stopped while reading texts, the line counts every hit sent`, async () => {
    const browser = fakeBrowser({ list: (n, args) => ownHits(args), details: (n) => (n > SEND_SIZE ? CHANGED : TEXT) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser, fakeApp())), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(4 * PAGE_SIZE, 2 * NEW_PER_PART)}. ${reason}`);
  });

  test(`${language}: cancelled, the line counts the hits and says it was cancelled`, async () => {
    let searches = 0;
    const browser = fakeBrowser({ list: (n, args) => { searches = n; return ownHits(args); } });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser, fakeApp(), { cancelled: () => searches >= 2 })), language);
    const cancelled = noteSentences([{ code: 'abgebrochen' }], PORTAL, language).join(' ');
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(2 * PAGE_SIZE, NEW_PER_PART)} – ${cancelled}`);
  });

  test(`${language}: the app unreachable after a stop keeps «nicht übernommen» and the catch-up`, async () => {
    const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser, fakeApp({ down: true }))), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.dropped(2 * PAGE_SIZE)}. ${reason} ${words.catchUp}`);
  });
}
