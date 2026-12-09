// #462: jobscout24 as rebuilt in November 2026: result pages carry their hits as structured data (SearchResultsPage)
// and show the place on the card, the ad text is the description of the detail page. Invented pages, no request leaves.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { searchPortal } from '../lib/search.js';

const require = createRequire(import.meta.url);
const common = require('../portals/common.js');
const jobscout24 = require('../portals/jobscout24.js');

const TODAY = new Date('2026-11-30T12:00:00Z');
const BERN = 'DDD56CEF-0E61-4EED-85ED-F67A459C93ED';
const AARGAU = 'E11CD2CA-2E2D-415C-8789-C10D7C26E441';
const LD_JSON = 'script[type="application/ld+json"]';
const CARDS = '[data-testid="vacancy-search-result"]';

function element({ text = '', attributes = {}, one = {}, all = {} } = {}) {
  return {
    textContent: text,
    getAttribute: (name) => attributes[name] ?? null,
    querySelector: (selector) => one[selector] ?? null,
    querySelectorAll: (selector) => all[selector] ?? [],
  };
}

function page({ scripts = [], cards = [] } = {}) {
  const blocks = scripts.map((data) => element({ text: typeof data === 'string' ? data : JSON.stringify(data) }));
  return element({ all: { [LD_JSON]: blocks, [CARDS]: cards } });
}

/** One hit as the structured data of a result page lists it. */
function listed(id, { name = `Stelle ${id}`, company = 'Muster AG', date = '2026-11-28', workload = '80-100%', place } = {}) {
  const properties = [{ '@type': 'PropertyValue', name: 'workload', value: workload }];
  if (place) properties.push({ '@type': 'PropertyValue', name: 'location', value: place });
  const url = `https://www.jobscout24.ch/de/job/${id}/`;
  return {
    '@type': 'ListItem', url, name: `${name} – ${company}`,
    item: {
      '@type': 'WebPage', url, name, datePublished: date,
      about: [{ '@type': 'Organization', name: company }, { '@type': 'DefinedTerm', name: 'Muster-Kategorie' }],
      additionalProperty: properties,
    },
  };
}

function results(items, total = items.length) {
  return { '@type': 'SearchResultsPage', mainEntity: { '@type': 'ItemList', numberOfItems: total, itemListElement: items } };
}

/** A rendered card: company and, when the ad names one, the place below it. */
function card(id, company, place) {
  const lines = [element({ text: company }), ...(place ? [element({ text: place })] : [])];
  return element({
    one: { 'a[href*="/job/"]': element({ attributes: { href: `/de/job/${id}/` } }) },
    all: { '[class*="companydetails"] p': lines },
  });
}

async function asked(t, query, number = 1) {
  const urls = [];
  t.mock.method(common, 'fetchPage', async (url) => { urls.push(url); return page({ scripts: [results([])] }); });
  await jobscout24.list(query, number);
  return new URL(urls[0], 'https://www.jobscout24.ch');
}

test('the list asks with the new parameters: term and page, none of the old ones', async (t) => {
  const first = await asked(t, { keyword: 'Kursplaner' }, 1);
  assert.equal(first.pathname, '/de/jobs/');
  assert.equal(first.searchParams.get('term'), 'Kursplaner');
  assert.equal(first.searchParams.get('page'), null);
  for (const old of ['ft', 'sort', 'regidl', 'psz', 'p']) assert.equal(first.searchParams.get(old), null, old);
  t.mock.restoreAll();
  assert.equal((await asked(t, { keyword: 'Kursplaner' }, 3)).searchParams.get('page'), '3');
});

test('the cantons of a query become the site\'s places, each once, all in one search', async (t) => {
  const url = await asked(t, { keyword: 'Kursplaner', cantons: ['BE', 'FR', 'SO', 'AG', 'BE', 'XX'] }, 2);
  const shapes = JSON.parse(url.searchParams.get('geo_shapes'));
  assert.equal(shapes.length, 4, 'BE, FR, SO and AG, each once');
  assert.ok(shapes.includes(BERN) && shapes.includes(AARGAU));
  assert.equal(url.searchParams.get('page'), '2');
});

test('the region ids alone choose no place: the app names the cantons', async (t) => {
  const url = await asked(t, { keyword: 'Kursplaner', regionIds: ['3'] });
  assert.equal(url.searchParams.get('geo_shapes'), null);
});

test('a query without cantons searches the whole of Switzerland', async (t) => {
  for (const cantons of [[], undefined]) {
    const url = await asked(t, { keyword: 'Kursplaner', regionIds: ['14'], cantons });
    assert.equal(url.searchParams.get('geo_shapes'), null);
    assert.equal(url.searchParams.get('location'), null);
    t.mock.restoreAll();
  }
});

test('the days since the last run narrow the list by publication date, as the site cannot sort by date', async (t) => {
  const filterFor = async (maxAge) => (await asked(t, { keyword: 'Kursplaner', maxAge })).searchParams.get('publication_date');
  assert.equal(await filterFor(2), 'past_week');
  t.mock.restoreAll();
  assert.equal(await filterFor(20), 'past_month');
  t.mock.restoreAll();
  assert.equal(await filterFor(40), null);
  t.mock.restoreAll();
  assert.equal(await filterFor(undefined), null);
});

test('a result page gives title, company, place, workload, age and link of each hit', () => {
  const doc = page({
    scripts: [{ '@type': 'BreadcrumbList' }, results([
      listed('a1', { name: 'Kursplanerin', company: 'Muster AG', date: '2026-11-28' }),
      listed('b2', { company: 'Beispiel GmbH', date: '2026-10-31', workload: '100%', place: 'Nordstadt, BE' }),
    ], 2)],
    cards: [card('a1', 'Muster AG', 'Musterstadt'), card('b2', 'Beispiel GmbH')],
  });
  const { hits, more } = jobscout24.parseList(doc, 1, TODAY);
  assert.deepEqual(hits, [
    { portal: 'jobscout24', portal_id: 'a1', stelle: 'Kursplanerin', firma: 'Muster AG', ort: 'Musterstadt', pensum: '80–100 %',
      link: 'https://www.jobscout24.ch/de/job/a1/', alter_tage: 2 },
    { portal: 'jobscout24', portal_id: 'b2', stelle: 'Stelle b2', firma: 'Beispiel GmbH', ort: 'Nordstadt, BE', pensum: '100 %',
      link: 'https://www.jobscout24.ch/de/job/b2/', alter_tage: 30 },
  ]);
  assert.equal(more, false);
});

test('more pages follow while the count of the search goes beyond this page', () => {
  const twenty = Array.from({ length: 20 }, (_, i) => listed(`id-${i}`));
  assert.equal(jobscout24.parseList(page({ scripts: [results(twenty, 41)] }), 1, TODAY).more, true);
  assert.equal(jobscout24.parseList(page({ scripts: [results(twenty, 41)] }), 2, TODAY).more, true);
  assert.equal(jobscout24.parseList(page({ scripts: [results(twenty.slice(0, 1), 41)] }), 3, TODAY).more, false);
});

test('an empty search is no change of the site, and the cards it recommends are no hits', () => {
  const doc = page({ scripts: [results([], 0)], cards: [card('x9', 'Andere AG', 'Anderswo')] });
  assert.deepEqual(jobscout24.parseList(doc, 1, TODAY), { hits: [], more: false });
});

test('a page in neither the old nor the new shape raises PortalChanged', () => {
  const unknown = [
    page(),
    page({ scripts: ['{ not json', { '@type': 'WebSite' }] }),
    page({ scripts: [{ '@type': 'SearchResultsPage' }] }),
    element({ all: { 'li.job-list-item': [element({ attributes: { 'data-job-id': '1' } })] } }),
  ];
  for (const doc of unknown) assert.throws(() => jobscout24.parseList(doc, 1, TODAY), (error) => error.changed === true);
  const odd = page({ scripts: [results([{ '@type': 'ListItem', item: { name: 'ohne Link' } }])] });
  assert.throws(() => jobscout24.parseList(odd, 1, TODAY), (error) => error.changed === true);
});

function detail(scripts) {
  return page({ scripts });
}

test('the ad text is the description of the detail page', async (t) => {
  const text = 'Kurz gesagt: eine Stelle.\n\nDie Muster AG sucht\n- eine Kursplanerin\n- mit Erfahrung';
  const fetchPage = t.mock.method(common, 'fetchPage', async () => detail([
    { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', name: 'Kursplanerin', description: text }, { '@type': 'BreadcrumbList' }] },
  ]));
  const result = await jobscout24.details({ link: 'https://www.jobscout24.ch/de/job/a1/' });
  assert.deepEqual(result, { text });
  assert.equal(fetchPage.mock.calls[0].arguments[0], '/de/job/a1/');
});

test('a detail page without readable text gives an empty text, an unknown page a changed portal', () => {
  const empty = detail([{ '@type': 'WebPage', name: 'Kursplanerin', description: '  ' }]);
  assert.deepEqual(jobscout24.parseDetails(empty), { text: '' });
  for (const unknown of [detail([]), detail([{ '@type': 'BreadcrumbList' }]), detail(['{ not json'])]) {
    assert.throws(() => jobscout24.parseDetails(unknown), (error) => error.changed === true);
  }
});

// #478: about a third of the ad pages carry only a JobPosting, next to a BreadcrumbList, and no WebPage
test('the ad text is the description of a JobPosting when the page has no WebPage', () => {
  const html = '<p>Die Muster AG sucht eine <strong>Kursplanerin</strong> ab sofort.</p><ul><li>mit Erfahrung</li></ul>';
  const posting = { '@type': 'JobPosting', title: 'Kursplanerin', description: html, hiringOrganization: { '@type': 'Organization', name: 'Muster AG' } };
  const shapes = [
    [{ '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList' }, posting] }],
    [[{ '@context': 'https://schema.org', '@type': 'BreadcrumbList' }, { '@context': 'https://schema.org', ...posting }]],
    [{ '@type': 'BreadcrumbList' }, { '@context': 'https://schema.org', ...posting, '@type': ['JobPosting'] }],
  ];
  for (const scripts of shapes) {
    const { text } = jobscout24.parseDetails(detail(scripts));
    assert.match(text, /Die Muster AG sucht eine Kursplanerin ab sofort\./);
    assert.match(text, /mit Erfahrung/);
    assert.doesNotMatch(text, /<|>/);
  }
});

test('a JobPosting with an empty description gives an empty text, as a WebPage does (#462)', () => {
  const empty = detail([{ '@type': 'BreadcrumbList' }, { '@type': 'JobPosting', title: 'Kursplanerin', description: ' ' }]);
  assert.deepEqual(jobscout24.parseDetails(empty), { text: '' });
  const noField = detail([{ '@type': 'JobPosting', title: 'Kursplanerin' }]);
  assert.throws(() => jobscout24.parseDetails(noField), (error) => error.changed === true, 'no description at all is another shape');
});

// The tab runs an adapter method like background.js: a thrown error comes back as { ok: false }.
function inTab(call) {
  try {
    return { ok: true, value: call() };
  } catch (error) {
    return { ok: false, fehler: String(error.message), changed: Boolean(error.changed) };
  }
}

test('an ad without readable text is sent once, so the app keeps it and later runs do not try it again (#462)', async () => {
  const sent = [];
  const app = {
    async request(method, path, data) {
      if (path === '/api/suche/sichten') return { holen: data.treffer.map((h) => `${h.portal}:${h.portal_id}`), bekannt: 0, gefiltert: [] };
      if (path === '/api/suche/treffer') {
        sent.push(...data.treffer);
        return { neu: data.treffer.length };
      }
      return {};
    },
  };
  const hit = { portal: 'jobscout24', portal_id: 'a1', stelle: 'Kursplanerin', firma: 'Muster AG', link: 'https://www.jobscout24.ch/de/job/a1/' };
  const empty = detail([{ '@type': 'WebPage', name: 'Kursplanerin', description: '' }]);
  const browser = {
    async openTab() { return 7; },
    async inject() {},
    async closeTab() {},
    async run(tab, portal, method) {
      return method === 'list' ? { ok: true, value: { hits: [hit], more: false } } : inTab(() => jobscout24.parseDetails(empty));
    },
  };
  const plan = { portale: ['jobscout24'], stichworte: ['Kursplanerin'], nischen: [], kantone_jobscout24: ['BE'], max_seiten: 1 };
  const summary = await searchPortal('jobscout24', plan, { app, browser, report: () => {}, sleep: async () => {} });
  assert.deepEqual(sent.map((h) => [h.portal_id, h.text]), [['a1', '']]);
  assert.deepEqual(summary.notizen, [{ code: 'ohne-text', anzahl: 1 }]);
});
