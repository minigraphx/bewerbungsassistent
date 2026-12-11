// #589, like #576 for portals: a search on a further site (a company's careers page) that stops partway (the page
// changed, the person cancelled, or reading ad texts stopped) still screens the hits it found and sends the wanted
// ones to the app; a hit whose text was not read goes without text, as one whose page has none. The line then counts
// as usual instead of «0 gefunden»; «nicht übernommen» stays for hits the app could not take. Nothing is ever
// submitted on a site, and a stopped site's pages are not opened again. Invented site and data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { reasonSentence } from '../lib/portal-status.js';
import { noteSentences } from '../lib/run-notes.js';
import { runWords } from '../lib/run-words.js';
import { MAX_SITE_TEXTS, searchSite } from '../lib/sites.js';

const SITE = { portal: 'beispielfirma.ch', adresse: 'https://www.beispielfirma.ch/jobs?q={begriff}' };
// three searches on the site, PAGE_SIZE hits each
const PLAN = { stichworte: ['Begriff1', 'Begriff2', 'Begriff3'], nischen: [], orte: [], portale: [], weitere_seiten: [SITE],
  eigener_schluessel: true };
const SEARCHES = PLAN.stichworte.length;
const PAGE_SIZE = 4;
// the app takes this many of each part it gets as new: the 12 hits of all searches go in two parts, 10 and 2
const NEW_PER_PART = 2;
const AD_TEXT = 'Inseratstext';

const job = (id) => ({ portal: SITE.portal, portal_id: id, stelle: `Stelle ${id}`, link: `https://www.beispielfirma.ch/stelle/${id}` });
const isAd = (url) => url.includes('/stelle/');
const changed = () => Object.assign(new Error('Skript lief nicht.'), { changed: true });

/** The app reads `perPage` hits from each list page, wants all of them, takes NEW_PER_PART of each part as new. */
function fakeApp({ down = false, perPage = PAGE_SIZE } = {}) {
  const sent = [];
  const screened = [];
  let pages = 0;
  return {
    sent,
    screened,
    async request(method, path, data) {
      if (path === '/api/suche/seite-lesen') {
        pages += 1;
        return { treffer: Array.from({ length: perPage }, (_, i) => job(`${pages}-${i}`)) };
      }
      if (down) throw Object.assign(new Error('Die App antwortet nicht.'), { appDown: true });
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

/** `listPage(n)` and `adPage(n)` answer the n-th list and ad page (an Error throws); every address opened is kept. */
function fakeBrowser({ listPage = () => ({}), adPage = () => ({}) } = {}) {
  const opened = [];
  let current = '';
  const count = (which) => opened.filter(which).length;
  const go = async (url) => { opened.push(url); current = url; };
  return {
    opened,
    lists: () => count((url) => !isAd(url)),
    ads: () => count(isAd),
    async openTab(url) { await go(url); return 7; },
    async navigate(tab, url) { await go(url); },
    async readOpen() {
      const ad = isAd(current);
      const answer = ad ? adPage(count(isAd)) : listPage(count((url) => !isAd(url)));
      if (answer instanceof Error) throw answer;
      return { title: 'T', text: ad ? AD_TEXT : 'Liste', links: [], wall: '', host: 'www.beispielfirma.ch', ...answer };
    },
    async showWatching() {},
    async closeTab() {},
  };
}

const deps = (browser, app, more = {}) => ({ app, browser, report() {}, sleep: async () => {}, ...more });
const withoutText = (sent) => sent.filter((h) => h.text === '').length;
const codesOf = (summary) => summary.notizen.map((item) => item.code);
const lineOf = (summary, language) => describeRun({ zustand: 'fertig', ergebnis: { portale: { [SITE.portal]: summary } } }, language).portals[0];
// a stop for a reason writes its cause to the service worker's log (steps.reasonOf); not part of what is checked
const quietly = async (run) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await run();
  } finally {
    console.warn = warn;
  }
};
const changesOnThirdSearch = () => fakeBrowser({ listPage: (n) => (n === 3 ? changed() : {}) });
const changesOnFifthAd = () => fakeBrowser({ adPage: (n) => (n === 5 ? changed() : {}) });

test('a page that changes on the third search: the hits of the first two are screened and sent without text', async () => {
  const app = fakeApp();
  const browser = changesOnThirdSearch();
  const summary = await quietly(() => searchSite(SITE, PLAN, deps(browser, app)));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(app.screened.length, 2 * PAGE_SIZE);
  assert.equal(app.sent.length, 2 * PAGE_SIZE);
  assert.equal(withoutText(app.sent), 2 * PAGE_SIZE);
  assert.equal(browser.ads(), 0, 'the changed site is not opened again for texts');
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('a page that changes while reading ad texts: the read ones keep their text, the unread go without', async () => {
  const app = fakeApp();
  const browser = changesOnFifthAd();
  const summary = await quietly(() => searchSite(SITE, PLAN, deps(browser, app)));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.equal(browser.ads(), 5, 'no ad page is opened after the stop');
  assert.ok(browser.opened.every((url) => url.startsWith('https://www.beispielfirma.ch/')), browser.opened.join());
  assert.deepEqual(app.sent.map((h) => h.portal_id).sort(), app.screened.map((h) => h.portal_id).sort());
  assert.equal(app.sent.length, SEARCHES * PAGE_SIZE);
  assert.equal(app.sent.filter((h) => h.text === AD_TEXT).length, 4);
  assert.equal(withoutText(app.sent), SEARCHES * PAGE_SIZE - 4);
  assert.equal(summary.treffer, SEARCHES * PAGE_SIZE);
  assert.equal(summary.neu, 2 * NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('a check on an ad page stops the reading: the unread hits go without text and the check stays in the line', async () => {
  const app = fakeApp();
  const browser = fakeBrowser({ adPage: (n) => (n === 3 ? { wall: 'pruefung', text: 'Bitte bestätigen' } : {}) });
  const summary = await searchSite(SITE, PLAN, deps(browser, app));
  assert.equal(browser.ads(), 3, 'no ad page is opened after the check');
  assert.equal(app.sent.length, SEARCHES * PAGE_SIZE);
  assert.equal(app.sent.filter((h) => h.text === AD_TEXT).length, 2);
  assert.equal(withoutText(app.sent), SEARCHES * PAGE_SIZE - 2, 'the check page\'s text never goes as an ad');
  assert.equal(summary.treffer, SEARCHES * PAGE_SIZE);
  assert.equal(summary.neu, 2 * NEW_PER_PART);
  assert.ok(codesOf(summary).includes('pruefung'), codesOf(summary).join());
});

test('a cancel during the searches: the hits found so far reach the app, the cancel stays in the line', async () => {
  const app = fakeApp();
  const browser = fakeBrowser();
  const summary = await searchSite(SITE, PLAN, deps(browser, app, { cancelled: () => browser.lists() >= 2 }));
  assert.equal(browser.lists(), 2);
  assert.equal(app.sent.length, 2 * PAGE_SIZE);
  assert.equal(withoutText(app.sent), 2 * PAGE_SIZE);
  assert.equal(browser.ads(), 0);
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, NEW_PER_PART);
  assert.equal(summary.nicht_uebernommen, undefined);
  assert.deepEqual(codesOf(summary), ['abgebrochen']);
});

test('a cancel while reading texts: the unread hits go without text and no further ad page opens', async () => {
  const app = fakeApp();
  const browser = fakeBrowser();
  const summary = await searchSite(SITE, PLAN, deps(browser, app, { cancelled: () => browser.ads() >= 3 }));
  assert.equal(browser.ads(), 3);
  assert.equal(app.sent.length, SEARCHES * PAGE_SIZE);
  assert.equal(withoutText(app.sent), SEARCHES * PAGE_SIZE - 3);
  assert.equal(summary.treffer, SEARCHES * PAGE_SIZE);
  assert.equal(summary.neu, 2 * NEW_PER_PART);
  assert.deepEqual(codesOf(summary), ['abgebrochen']);
});

test('the limit of ad texts per run holds after a stop as in a full run', async () => {
  const app = fakeApp({ perPage: MAX_SITE_TEXTS });
  const summary = await quietly(() => searchSite(SITE, PLAN, deps(changesOnThirdSearch(), app)));
  assert.equal(app.sent.length, MAX_SITE_TEXTS);
  assert.equal(new Set(app.sent.map((h) => h.portal_id)).size, MAX_SITE_TEXTS);
  assert.equal(summary.treffer, 2 * MAX_SITE_TEXTS);
});

test('a stop after hits the app already knows: «… gefunden, 0 neu», not «nicht übernommen»', async () => {
  const app = fakeApp();
  const knowsAll = { ...app, request: async (method, path, data) => (path === '/api/suche/sichten' ? { holen: [], nah: [] } : app.request(method, path, data)) };
  const summary = await quietly(() => searchSite(SITE, PLAN, deps(changesOnThirdSearch(), knowsAll)));
  assert.equal(app.sent.length, 0);
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, 0);
  assert.equal(summary.nicht_uebernommen, undefined);
});

test('the app unreachable after a stop: the hits stay «nicht übernommen»', async () => {
  const summary = await quietly(() => searchSite(SITE, PLAN, deps(changesOnThirdSearch(), fakeApp({ down: true }))));
  assert.equal(summary.treffer, 2 * PAGE_SIZE);
  assert.equal(summary.neu, 0);
  assert.equal(summary.nicht_uebernommen, true);
  assert.equal(summary.grund, 'seite-geaendert');
});

for (const language of ['de', 'fr', 'en']) {
  const words = runWords(language);
  const reason = reasonSentence(SITE.portal, 'seite-geaendert', language);

  test(`${language}: stopped in the searches, the line counts the hits the app took`, async () => {
    const line = lineOf(await quietly(() => searchSite(SITE, PLAN, deps(changesOnThirdSearch(), fakeApp()))), language);
    assert.equal(line.text, `${SITE.portal}${words.colon} ${words.counts(2 * PAGE_SIZE, NEW_PER_PART)}. ${reason}`);
  });

  test(`${language}: stopped while reading ad texts, the line counts every hit sent`, async () => {
    const line = lineOf(await quietly(() => searchSite(SITE, PLAN, deps(changesOnFifthAd(), fakeApp()))), language);
    assert.equal(line.text, `${SITE.portal}${words.colon} ${words.counts(SEARCHES * PAGE_SIZE, 2 * NEW_PER_PART)}. ${reason}`);
  });

  test(`${language}: cancelled, the line counts the hits and says it was cancelled`, async () => {
    const browser = fakeBrowser();
    const line = lineOf(await searchSite(SITE, PLAN, deps(browser, fakeApp(), { cancelled: () => browser.lists() >= 2 })), language);
    const cancelled = noteSentences([{ code: 'abgebrochen' }], SITE.portal, language).join(' ');
    assert.equal(line.text, `${SITE.portal}${words.colon} ${words.counts(2 * PAGE_SIZE, NEW_PER_PART)} – ${cancelled}`);
  });

  test(`${language}: the app unreachable after a stop keeps «nicht übernommen»`, async () => {
    const line = lineOf(await quietly(() => searchSite(SITE, PLAN, deps(changesOnThirdSearch(), fakeApp({ down: true })))), language);
    assert.equal(line.text, `${SITE.portal}${words.colon} ${words.dropped(2 * PAGE_SIZE)}. ${reason} ${words.catchUp}`);
  });
}
