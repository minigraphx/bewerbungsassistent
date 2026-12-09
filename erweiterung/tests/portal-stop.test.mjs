// #498: a portal whose page changed, or that answers every search alike, is not asked again in the same run; invented data.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { noteSentence } from '../lib/run-notes.js';
import { portalName } from '../lib/queries.js';
import { runSearch, searchPortal } from '../lib/search.js';

const TERMS = ['Begriff1', 'Begriff2', 'Begriff3', 'Begriff4'];
const PLACES = ['Nordstadt', 'Südstadt', 'Oststadt', 'Weststadt'];
// 16 searches on each portal, in four stages of four with a pause in between
const PLAN = {
  art: 'stelle', portale: ['jobs.ch', 'job-room'], stichworte: TERMS, nischen: [], kantone: ['BE'], orte: PLACES,
  plz: [], regionen: [], max_seiten: 1, etappe_abfragen: 4, etappe_pause_sekunden: 10,
};
const SEARCHES = TERMS.length * PLACES.length;
const CHANGED = 'Die Treffer haben eine unbekannte Form.';
// #547: the run notes a portal set aside as a code; its German sentence is the text it wrote before
const SET_ASIDE = [{ code: 'ausgesetzt' }];
const SET_ASIDE_PROBLEM = 'jobs.ch liefert gerade für jede Suche dieselben Stellen. Die App sucht dort darum vorerst nicht; '
  + 'die anderen Portale suchen normal weiter.';

function hit(portal, id) {
  return { portal, portal_id: id, stelle: `Stelle ${id}`, firma: 'Muster AG', link: `https://example.org/${portal}/${id}` };
}

/** A full first page of hits, so the list says more follow. */
function page(portal, prefix, size = 20) {
  return { hits: Array.from({ length: size }, (_, i) => hit(portal, `${prefix}-${i}`)), more: true };
}

/** Each search finds its own hits: the term and the place are part of every id. */
function ownHits(portal, args) {
  const [query] = args;
  return { ok: true, value: page(portal, `${query.keyword}-${query.place || query.cantons?.join('+') || 'ch'}`) };
}

function fakeApp() {
  const calls = [];
  return {
    calls,
    async request(method, path, data) {
      calls.push([method, path, data]);
      if (path === '/api/suche/plan') return { plan: PLAN };
      if (path === '/api/suche/sichten') return { holen: [], bekannt: 0, gefiltert: [] };
      return {};
    },
  };
}

/** Simulated tabs: `lists(portal, args, n)` answers the n-th list request of a portal. */
function fakeBrowser(lists) {
  const asked = {};
  const log = [];
  return {
    log,
    async openTab() { return 7; },
    async inject() {},
    async run(tab, portal, method, args) {
      log.push([portal, method]);
      if (method !== 'list') return { ok: true, value: { text: '' } };
      asked[portal] = (asked[portal] || 0) + 1;
      return lists(portal, args, asked[portal]);
    },
    async closeTab() {},
  };
}

function recorded(browser, app = fakeApp()) {
  const reports = [];
  return { reports, deps: { app, browser, report: (step) => reports.push(step), sleep: async () => {} } };
}

const listsOn = (log, portal) => log.filter(([p, method]) => p === portal && method === 'list').length;
const pausesOn = (reports, portal) => reports.filter((s) => s.portal === portal && s.phase === 'pause');
const sameEverywhere = (portal) => ({ ok: true, value: page(portal, 'immer') });

test('a changed page on the first search runs no further search on that portal and says so once', async () => {
  const browser = fakeBrowser((portal, args, n) => (n === 1 ? { ok: false, fehler: CHANGED, changed: true } : ownHits(portal, args)));
  const { reports, deps } = recorded(browser);
  const summary = await searchPortal('jobs.ch', PLAN, deps);
  assert.equal(listsOn(browser.log, 'jobs.ch'), 1);
  // #520: said once, as a code the app and the popup word; the adapter's own reason stays out
  assert.equal(summary.grund, 'seite-geaendert');
  assert.doesNotMatch(summary.problem, /unbekannte Form/);
  assert.deepEqual(pausesOn(reports, 'jobs.ch'), []);
});

test('the same hits from two different searches set the portal aside after the second, said in its own words', async () => {
  const browser = fakeBrowser((portal) => sameEverywhere(portal));
  const { deps } = recorded(browser);
  const summary = await searchPortal('jobs.ch', PLAN, deps);
  assert.equal(listsOn(browser.log, 'jobs.ch'), 2);
  // the app adds from when the next run catches up, so the sentence about it is not here
  assert.deepEqual(summary.notizen, SET_ASIDE);
  assert.equal(noteSentence(summary.notizen[0], 'jobs.ch', 'de'), SET_ASIDE_PROBLEM);
  assert.equal(summary.ausgesetzt, true);
});

test('a job-room run names Job-Room inside the sentences it composes (#513)', async () => {
  const changed = await searchPortal('job-room', PLAN, recorded(fakeBrowser(() => ({ ok: false, fehler: CHANGED, changed: true }))).deps);
  // #520: a changed page is a code; the popup names Job-Room in its sentence (tests/portal-reason-code.test.mjs)
  assert.equal(changed.grund, 'seite-geaendert');
  assert.equal(changed.problem, '');
  const aside = await searchPortal('job-room', { ...PLAN, kantone: [] }, recorded(fakeBrowser((portal) => sameEverywhere(portal))).deps);
  assert.deepEqual(aside.notizen, SET_ASIDE);
  assert.equal(noteSentence(aside.notizen[0], portalName('job-room'), 'de'), 'Job-Room liefert gerade für jede Suche dieselben '
    + 'Stellen. Die App sucht dort darum vorerst nicht; die anderen Portale suchen normal weiter.');
  assert.equal(aside.ausgesetzt, true);
});

test('a stopped portal leaves out its remaining stages and their pauses', async () => {
  const browser = fakeBrowser((portal) => sameEverywhere(portal));
  const { reports, deps } = recorded(browser);
  await searchPortal('jobs.ch', PLAN, deps);
  assert.deepEqual(pausesOn(reports, 'jobs.ch'), []);
  assert.deepEqual(reports.filter((s) => s.phase === 'suche').map((s) => s.nummer), [1, 2]);
});

test('identical hits stop only their own portal: the other portal runs every search', async () => {
  const browser = fakeBrowser((portal, args) => (portal === 'jobs.ch' ? sameEverywhere(portal) : ownHits(portal, args)));
  const { reports, deps } = recorded(browser);
  const result = await runSearch(deps);
  assert.equal(listsOn(browser.log, 'jobs.ch'), 2);
  assert.deepEqual(result.portale['jobs.ch'].notizen, SET_ASIDE);
  // job-room searches every term once in all cantons, so it has four searches in one stage
  assert.equal(listsOn(browser.log, 'job-room'), TERMS.length);
  assert.equal(result.portale['job-room'].problem, '');
  assert.equal(result.portale['job-room'].treffer, TERMS.length * 20);
  assert.deepEqual(pausesOn(reports, 'job-room'), []);
});

test('searches without hits, or with fewer than a full page, never count as the same hits', async () => {
  const short = { ok: true, value: { hits: [hit('jobs.ch', 'eine')], more: false } };
  for (const answer of [{ ok: true, value: { hits: [], more: false } }, short]) {
    const browser = fakeBrowser(() => answer);
    const { deps } = recorded(browser);
    const summary = await searchPortal('jobs.ch', PLAN, deps);
    assert.equal(listsOn(browser.log, 'jobs.ch'), SEARCHES);
    assert.equal(summary.problem, '');
    assert.equal(summary.ausgesetzt, undefined);
  }
});

test('the popup says a portal is set aside in place of its counts; the other portals keep theirs', () => {
  const run = {
    zustand: 'fertig',
    ergebnis: {
      portale: {
        'job-room': { treffer: 80, neu: 3, problem: '' },
        jobscout24: { treffer: 0, neu: 0, problem: SET_ASIDE_PROBLEM, ausgesetzt: true },
        'jobs.ch': { treffer: 5, neu: 1, problem: 'jobs.ch: Antwort 500' },
      },
      hinweise: [],
    },
  };
  assert.deepEqual(describeRun(run).portals, [
    { text: 'Job-Room: 80 gefunden, 3 neu', problem: false, level: '' },
    { text: 'jobscout24: ausgesetzt – liefert für jede Suche dieselben Stellen. Die App versucht es bei der nächsten Suche wieder.', problem: true, level: 'hinweis' },
    // #513: a status as the app words it on Stellen
    { text: 'jobs.ch: 5 gefunden, 1 neu – Die Seite von jobs.ch hat gerade ein Problem (Fehler 500).', problem: true, level: 'hinweis' },
  ]);
});
