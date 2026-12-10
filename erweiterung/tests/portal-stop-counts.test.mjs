// #555, from the verify of #528: a portal that stops after some of its searches found hits keeps those counts. Its
// summary, which the app stores and the popup words, says how many it found and how many of them the app took as new,
// never «0 gefunden». Hits that never reached the app read «… nicht übernommen» with the catch-up sentence (UI/UX
// ruling 10.12.2026); 0 found and a normal run keep «… gefunden, … neu». Wording as in run-words.js. Invented data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { reasonSentence } from '../lib/portal-status.js';
import { runWords } from '../lib/run-words.js';
import { SEND_SIZE, searchPortal } from '../lib/search.js';

const PORTAL = 'jobs.ch';
const TERMS = ['Begriff1', 'Begriff2'];
const PLACES = ['Nordstadt', 'Südstadt'];
// four searches in one stage
const PLAN = {
  art: 'stelle', portale: [PORTAL], stichworte: TERMS, nischen: [], kantone: ['BE'], orte: PLACES,
  plz: [], regionen: [], max_seiten: 1, etappe_abfragen: 4, etappe_pause_sekunden: 10,
};
const PAGE_SIZE = 5;
const CHANGED = { ok: false, fehler: 'Die Treffer haben eine unbekannte Form.', changed: true };
// how many of each part of texts the app takes as new
const NEW_PER_PART = 3;

const hit = (id) => ({ portal: PORTAL, portal_id: id, stelle: `Stelle ${id}`, firma: 'Muster AG', link: `https://example.org/${id}` });

/** Each search finds its own hits, a short page, so no search looks like another. */
function ownHits([query]) {
  const prefix = `${query.keyword}-${query.place || 'ch'}`;
  return { ok: true, value: { hits: Array.from({ length: PAGE_SIZE }, (_, i) => hit(`${prefix}-${i}`)), more: false } };
}

/**
 * The app wants every hit with its text and takes NEW_PER_PART of each part as new. Since #576 a stop still sends the
 * hits found, so only an app that cannot be reached (`down`) leaves them «nicht übernommen».
 */
function fakeApp({ down = false } = {}) {
  return {
    async request(method, path, data) {
      if (down) throw new Error('Die App antwortet nicht.');
      if (path === '/api/suche/sichten') return { holen: data.treffer.map((h) => `${h.portal}:${h.portal_id}`), nah: [] };
      if (path === '/api/suche/treffer') return { neu: Math.min(NEW_PER_PART, data.treffer.length) };
      return {};
    },
  };
}

/** `list(n)` answers the n-th list, `details(n)` the n-th ad text. */
function fakeBrowser({ list, details = () => ({ ok: true, value: { text: 'Inseratstext' } }) }) {
  const asked = { list: 0, details: 0 };
  return {
    async openTab() { return 7; },
    async inject() {},
    async run(tab, portal, method, args) {
      if (method !== 'list' && method !== 'details') return { ok: true, value: {} };
      asked[method] += 1;
      return method === 'list' ? list(asked.list, args) : details(asked.details);
    },
    async closeTab() {},
  };
}

const deps = (browser, more = {}) => ({ app: fakeApp(), browser, report() {}, sleep: async () => {}, ...more });
const unreachable = (browser, more = {}) => deps(browser, { app: fakeApp({ down: true }), ...more });
const lineOf = (summary, language) => describeRun({ zustand: 'fertig', ergebnis: { portale: { [PORTAL]: summary } } }, language).portals[0];

test('a page that changes on the third search keeps the hits of the first two', async () => {
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(summary.abfragen.length, 2);
  // #576: the hits still go to the app after the stop
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('a page that changes on the third search with the app unreachable: the hits stay «nicht übernommen»', async () => {
  const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
  const summary = await searchPortal(PORTAL, PLAN, unreachable(browser));
  // the hits never reached the app, so none is new yet, and the popup must not say «0 neu» about them
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, 0);
  assert.equal(summary.nicht_uebernommen, true);
});

test('a page that changes while reading texts keeps what the app already took as new', async () => {
  const browser = fakeBrowser({ list: (n, args) => ownHits(args), details: (n) => (n > SEND_SIZE ? CHANGED : { ok: true, value: { text: 'Inseratstext' } }) });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(summary.treffer, 4 * PAGE_SIZE);
  // #576: the unread second part goes to the app without text after the stop
  assert.equal(summary.neu, 2 * NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('a cancel after a search with hits keeps its counts', async () => {
  let searches = 0;
  const browser = fakeBrowser({ list: (n, args) => { searches = n; return ownHits(args); } });
  const summary = await searchPortal(PORTAL, PLAN, deps(browser, { cancelled: () => searches >= 2 }));
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('«nicht übernommen» in each language, with the singular for one hit', () => {
  assert.deepEqual(['de', 'fr', 'en'].map((language) => [1, 10].map((n) => runWords(language).dropped(n))), [
    ['1 gefunden, nicht übernommen', '10 gefunden, nicht übernommen'],
    ['1\u00a0trouvée, pas reprise', '10\u00a0trouvées, pas reprises'],
    ['1\u00a0found, not added', '10\u00a0found, not added'],
  ]);
});

for (const language of ['de', 'fr', 'en']) {
  const words = runWords(language);
  const reason = reasonSentence(PORTAL, 'seite-geaendert', language);

  test(`${language}: stopped after hits that never reached the app: «nicht übernommen», the reason, then the catch-up once`, async () => {
    const browser = fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, unreachable(browser)), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.dropped(2 * PAGE_SIZE)}. ${reason} ${words.catchUp}`);
    assert.equal(line.level, 'hinweis');
    // after a fallback as well, the catch-up sentence comes once
    const fellBack = lineOf({ ...(await searchPortal(PORTAL, PLAN, unreachable(fakeBrowser({ list: (n, args) => (n === 3 ? CHANGED : ownHits(args)) })))),
      rueckfall: true }, language);
    assert.equal(fellBack.text.split(words.catchUp).length, 2);
  });

  test(`${language}: cancelled after hits that never reached the app: «nicht übernommen» and the catch-up`, async () => {
    let searches = 0;
    const browser = fakeBrowser({ list: (n, args) => { searches = n; return ownHits(args); } });
    const line = lineOf(await searchPortal(PORTAL, PLAN, unreachable(browser, { cancelled: () => searches >= 2 })), language);
    assert.ok(line.text.startsWith(`${PORTAL}${words.colon} ${words.dropped(2 * PAGE_SIZE)} – `), line.text);
    assert.ok(line.text.endsWith(` ${words.catchUp}`), line.text);
  });

  test(`${language}: stopped after a search without hits keeps «0 gefunden, 0 neu»`, async () => {
    const empty = { ok: true, value: { hits: [], more: false } };
    const browser = fakeBrowser({ list: (n) => (n === 2 ? CHANGED : empty) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser)), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(0, 0)}. ${reason}`);
  });

  test(`${language}: stopped after the app took some hits keeps «… gefunden, … neu»`, async () => {
    const browser = fakeBrowser({ list: (n, args) => ownHits(args), details: (n) => (n > SEND_SIZE ? CHANGED : { ok: true, value: { text: 'Inseratstext' } }) });
    const line = lineOf(await searchPortal(PORTAL, PLAN, deps(browser)), language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(4 * PAGE_SIZE, 2 * NEW_PER_PART)}. ${reason}`);
  });

  // 20 hits go to the app in two parts of SEND_SIZE, each with NEW_PER_PART new
  test(`${language}: a run that finished keeps «… gefunden, … neu» and no line of its own`, async () => {
    const browser = fakeBrowser({ list: (n, args) => ownHits(args) });
    const summary = await searchPortal(PORTAL, PLAN, deps(browser));
    assert.equal(summary.nicht_uebernommen, undefined);
    const line = lineOf(summary, language);
    assert.equal(line.text, `${PORTAL}${words.colon} ${words.counts(4 * PAGE_SIZE, 2 * NEW_PER_PART)}`);
    assert.equal(line.problem, false);
  });
}
