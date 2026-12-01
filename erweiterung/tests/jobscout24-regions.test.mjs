// G107, #380, #462: jobscout24 searches once per term in all chosen regions, or else in the cantons of the postcodes,
// never once per postcode; invented data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { buildQueries, JOBSCOUT24_OLDER_APP, placeOf } from '../lib/queries.js';
import { searchPortal } from '../lib/search.js';

const require = createRequire(import.meta.url);
const common = require('../portals/common.js');
const jobscout24 = require('../portals/jobscout24.js');

const REGIONS = [{ id: '3', name: 'Region Bern (BE/FR/SO)' }, { id: '14', name: 'Homeoffice / Remote' }];
const PLAN = {
  art: 'stelle', portale: ['jobscout24'], stichworte: ['Kursplaner', 'Lernbegleiter', 'Datenpfleger'], nischen: ['Nische1'],
  kantone: ['BE'], orte: ['Nordstadt'], plz: ['1111', '2222', '3333'], regionen: [], schweizweit: false,
  regionen_jobscout24: [REGIONS[0]], kantone_jobscout24: ['BE', 'FR', 'SO'], max_seiten: 3, max_seiten_regionen: 10,
};

/** The plan of a released app from before #462 (v0.3.3, v0.3.4): it never sends kantone_jobscout24. */
function olderApp(changes = {}) {
  const plan = { ...PLAN, ...changes };
  delete plan.kantone_jobscout24;
  return plan;
}

test('with one region, jobscout24 runs one search per term instead of one per postcode and term', () => {
  const { queries } = buildQueries('jobscout24', PLAN);
  assert.equal(queries.length, PLAN.stichworte.length);
  assert.deepEqual(queries.map((query) => query.keyword), PLAN.stichworte);
  assert.ok(queries.every((query) => !query.postalCode && query.regionIds.join() === '3'));
});

test('all chosen regions go into the same search, with the cantons the app named for them', () => {
  const both = buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: REGIONS, kantone_jobscout24: [] }).queries;
  assert.equal(both.length, 3);
  assert.deepEqual(both[0].regionIds, ['3', '14']);
  assert.deepEqual(both[0].cantons, []);
  assert.equal(placeOf(both[0]), 'Region Bern (BE/FR/SO), Homeoffice / Remote');
});

test('without a region, the cantons of the postcodes make one search per term, never one per postcode (#462)', () => {
  const plan = { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: ['BE', 'SO'] };
  const { queries } = buildQueries('jobscout24', plan);
  assert.equal(queries.length, 3);
  assert.ok(queries.every((query) => !query.postalCode && !query.regionIds && query.cantons.join() === 'BE,SO'));
  assert.equal(placeOf(queries[0]), 'BE, SO');
});

test('postcodes without a known canton search nowhere, not the whole of Switzerland (#462)', () => {
  assert.equal(buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: [] }).queries.length, 0);
  const nowhere = { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: [], plz: [] };
  assert.equal(buildQueries('jobscout24', nowhere).queries.length, 3, 'no place at all: the whole of Switzerland');
  const nationwide = { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: [], schweizweit: true };
  assert.equal(buildQueries('jobscout24', nationwide).queries.length, 3);
});

const UNPLACED = 'jobscout24: Zur PLZ 9990 kennt die App keinen Kanton und sucht darum nicht dort.';

/** A run of jobscout24 alone with this plan, through the whole search of one portal. */
async function runAlone(plan) {
  const lists = [];
  const deps = {
    app: { async request(method, path) { return path === '/api/suche/sichten' ? { holen: [], bekannt: 0, gefiltert: [] } : {}; } },
    browser: {
      async openTab() { return 1; },
      async inject() {},
      async run(tab, portal, method, args) {
        if (method === 'list') lists.push(args[0]);
        return { ok: true, value: { hits: [], more: false } };
      },
      async closeTab() {},
    },
    report() {},
    sleep: async () => {},
  };
  return { summary: await searchPortal('jobscout24', plan, deps), lists };
}

test('postcodes the app knows no canton for are a problem of the run, so it does not count as a success (#462)', async () => {
  const plan = { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: [], probleme_jobscout24: [UNPLACED] };
  assert.equal(buildQueries('jobscout24', plan).problem, UNPLACED);
  const { summary, lists } = await runAlone(plan);
  assert.deepEqual(lists, []);
  assert.equal(summary.problem, UNPLACED);
});

test('with some postcodes unknown, the known cantons are searched and the rest is still a problem (#462)', async () => {
  const plan = { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: ['BE'], probleme_jobscout24: [UNPLACED] };
  const { summary, lists } = await runAlone({ ...plan, stichworte: ['Kursplaner'] });
  assert.equal(lists.length, 1);
  assert.equal(summary.problem, UNPLACED);
});

test('an older app that sends regions but no cantons is a problem, not a silent search of all Switzerland (#462)', async () => {
  for (const regions of [[REGIONS[0]], REGIONS]) {
    const older = olderApp({ regionen_jobscout24: regions });
    const { problem, queries } = buildQueries('jobscout24', older);
    assert.deepEqual(queries, []);
    assert.equal(problem, JOBSCOUT24_OLDER_APP);
    const { summary, lists } = await runAlone(older);
    assert.equal(lists.length, 0, 'no list request, so no search without the chosen region');
    assert.equal(summary.problem, JOBSCOUT24_OLDER_APP);
  }
});

test('an older app without regions and postcodes searches all of Switzerland, as it always did (#462)', async () => {
  for (const older of [olderApp({ regionen_jobscout24: [], plz: [] }), olderApp({ plz: [], schweizweit: true, regionen_jobscout24: undefined })]) {
    const { problem, queries } = buildQueries('jobscout24', older);
    assert.equal(queries.length, 3);
    assert.ok(queries.every((query) => !query.cantons && !query.regionIds && !query.postalCode));
    assert.equal(problem, '');
  }
});

test('an older app that sends postcodes but no cantons is a problem, not a silent run without searches (#462)', async () => {
  const older = olderApp({ regionen_jobscout24: [] });
  const { problem, queries } = buildQueries('jobscout24', older);
  assert.equal(queries.length, 0);
  assert.equal(problem, 'jobscout24: Die Erweiterung ist neuer als die App und sucht darum diesmal nicht auf '
    + 'jobscout24. Nach dem nächsten Update der App geht es wieder.');
  const { summary } = await runAlone(older);
  assert.equal(summary.problem, problem);
});

test('known cantons, regions or no postcode at all give jobscout24 no problem (#462)', () => {
  assert.equal(buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: ['BE'] }).problem, '');
  assert.equal(buildQueries('jobscout24', PLAN).problem, '');
  assert.equal(buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: [], plz: [] }).problem, '');
  assert.equal(buildQueries('jobs.ch', { ...PLAN, probleme_jobscout24: [UNPLACED] }).problem, '');
});

test('a search in regions or cantons reads more pages, since it covers what several postcodes did', () => {
  assert.equal(buildQueries('jobscout24', PLAN).queries[0].maxPages, 10);
  assert.equal(buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: [], kantone_jobscout24: ['BE'] }).queries[0].maxPages, 10);
});

test('the other portals ignore the jobscout24 regions', () => {
  assert.equal(buildQueries('jobs.ch', PLAN).queries.length, 3 + 1);
});

test('the list request names the cantons of all regions once, without a postcode', async (t) => {
  const asked = [];
  const empty = { '@type': 'SearchResultsPage', mainEntity: { numberOfItems: 0, itemListElement: [] } };
  const script = { textContent: JSON.stringify(empty) };
  const page = { querySelectorAll: (selector) => (selector === 'script[type="application/ld+json"]' ? [script] : []) };
  t.mock.method(common, 'fetchPage', async (url) => { asked.push(url); return page; });
  const [query] = buildQueries('jobscout24', { ...PLAN, regionen_jobscout24: [REGIONS[0], { id: '1', name: 'Nordwestschweiz' }],
    kantone_jobscout24: ['BE', 'FR', 'SO', 'AG', 'BL', 'BS'] }).queries;
  await jobscout24.list(query, 2);
  const params = new URL(asked[0], 'https://www.jobscout24.ch').searchParams;
  assert.equal(JSON.parse(params.get('geo_shapes')).length, 6, 'BE, FR, SO, AG, BL and BS');
  assert.equal(params.get('psz'), null);
  assert.equal(params.get('page'), '2');
});

test('the run reads a region search up to its own page limit', async () => {
  const pages = [];
  const deps = {
    app: { async request(method, path) { return path === '/api/suche/sichten' ? { holen: [], bekannt: 0, gefiltert: [] } : {}; } },
    browser: {
      async openTab() { return 1; },
      async inject() {},
      async run(tab, portal, method, args) {
        if (method === 'list') pages.push(args[1]);
        return { ok: true, value: { hits: [], more: true } };
      },
      async closeTab() {},
    },
    report() {},
    sleep: async () => {},
  };
  await searchPortal('jobscout24', { ...PLAN, stichworte: ['Kursplaner'] }, deps);
  assert.deepEqual(pages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
