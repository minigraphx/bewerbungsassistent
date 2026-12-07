// #520 (0.4.0 design review M3): a portal's run that ends early reports a reason code in `grund`, never the raw text
// of the reason, and the popup turns the code into the app's catalog sentence in its language: «{portal}: {n} gefunden,
// {m} neu. {Satz}», the catch-up sentence after it where it applies. Invented portals' data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import * as status from '../lib/portal-status.js';
import { searchPortal } from '../lib/search.js';
import { popupWith } from './popup-harness.mjs';

const PLAN = {
  art: 'stelle', portale: ['jobs.ch'], stichworte: ['Begriff1'], nischen: [], kantone: ['BE'], orte: ['Nordstadt'],
  plz: [], regionen: [], max_seiten: 1,
};
const CHANGED = 'Die Treffer haben eine unbekannte Form.';
const NOT_LOADING = 'Die Seite lädt nicht.';
const LANGUAGES = ['de', 'fr', 'en'];
const NBSP = String.fromCharCode(0xa0);
const UNKNOWN = 'ganz-neuer-grund';
const CATCH_UP = 'Die nächste Suche holt die übrigen Inserate nach.';
// German words of a reason that must never reach a French or English line
const GERMAN = ['Seite', 'Suche', 'Treffer', 'verändert', 'geklappt', 'geantwortet', 'gefunden', 'nicht', 'lädt'];

// The criterion's sentences, word for word
const SENTENCES = {
  de: {
    timeout: 'Die Seite von jobs.ch hat zu lange nicht geantwortet.',
    'seite-geaendert': 'Die Seite von jobs.ch hat sich verändert; die App konnte dort nicht fertig suchen.',
    [UNKNOWN]: 'Die Suche auf jobs.ch hat nicht geklappt.',
  },
  fr: {
    timeout: 'Le site de jobs.ch a mis trop de temps à répondre.',
    'seite-geaendert': `Le site de jobs.ch a changé${NBSP}; l'app n'a pas pu y terminer la recherche.`,
    [UNKNOWN]: "La recherche sur jobs.ch n'a pas abouti.",
  },
  en: {
    timeout: 'jobs.ch took too long to respond.',
    'seite-geaendert': 'The jobs.ch site has changed; the app could not finish searching there.',
    [UNKNOWN]: "The search on jobs.ch didn't work.",
  },
};
// UI/UX ruling on #520 (M1): with hits counted, the changed-page sentence must not say none were read
const CONTRADICTING = ['keine Treffer', 'aucun résultat', 'any results'];

function fakeApp() {
  return {
    async request(method, path) {
      if (path === '/api/suche/sichten') return { holen: [], bekannt: 0, gefiltert: [] };
      return {};
    },
  };
}

/** Simulated tabs: `openTab` and the list answer as the test says. */
function fakeBrowser({ open = async () => 7, list = async () => ({ ok: true, value: { hits: [], more: false } }) } = {}) {
  return {
    openTab: open,
    async inject() {},
    async navigate() {},
    async run(tab, portal, method, args) {
      return method === 'list' ? list(portal, args) : { ok: true, value: { text: '' } };
    },
    async closeTab() {},
  };
}

const deps = (browser) => ({ app: fakeApp(), browser, report: () => {}, sleep: async () => {} });

test('a changed page ends the run with the code seite-geaendert and no raw reason', async () => {
  const browser = fakeBrowser({ list: async () => ({ ok: false, fehler: CHANGED, changed: true }) });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.equal(summary.grund, 'seite-geaendert');
  assert.ok(!summary.problem.includes(CHANGED.replace(/\.$/, '')), summary.problem);
  assert.ok(!summary.problem.includes('hat sich verändert'), summary.problem);
});

test('a page that does not load in time ends the run with the code timeout and no raw reason', async () => {
  const browser = fakeBrowser({ open: async () => { throw Object.assign(new Error(NOT_LOADING), { timeout: true }); } });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.equal(summary.grund, 'timeout');
  assert.ok(!summary.problem.includes('lädt'), summary.problem);
});

test('any other error ends the run with a code that is neither, and no raw reason', async () => {
  const browser = fakeBrowser({ open: async () => { throw new Error('Interner Fehler 7 im Tab'); } });
  const summary = await searchPortal('jobs.ch', PLAN, deps(browser));
  assert.match(summary.grund, /^[a-z0-9-]{1,40}$/);
  assert.ok(!['timeout', 'seite-geaendert'].includes(summary.grund), summary.grund);
  assert.ok(!summary.problem.includes('Interner Fehler'), summary.problem);
});

test('the background script marks its load timeout as such', () => {
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const body = background.slice(background.indexOf('function waitForLoad('), background.indexOf('function', background.indexOf('function waitForLoad(') + 1));
  assert.match(body, /timeout: true/);
});

test('the sentences per code are the app catalog entries, byte for byte, in each language', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../bewerbungen/sprachen/suche.json', import.meta.url), 'utf8'));
  const german = status.REASON_SENTENCES;
  assert.deepEqual(Object.keys(german || {}).sort(), ['seite-geaendert', 'timeout', 'unknown']);
  for (const [code, text] of Object.entries(german)) {
    assert.ok(Object.hasOwn(catalog, text), text);
    for (const language of LANGUAGES) {
      const asked = code === 'unknown' ? UNKNOWN : code;
      // the catalog's key is the German text
      const expected = language === 'de' ? text : catalog[text][language];
      assert.equal(status.reasonSentence('jobs.ch', asked, language), expected.replaceAll('{portal}', 'jobs.ch'));
    }
  }
});

for (const language of LANGUAGES) {
  for (const code of ['timeout', 'seite-geaendert', UNKNOWN]) {
    test(`${language}: the code ${code} is the catalog sentence, naming the portal`, () => {
      assert.equal(status.reasonSentence?.('jobs.ch', code, language), SENTENCES[language][code]);
    });

    test(`${language}: the popup line for ${code} is the counts, then the sentence`, () => {
      const run = { zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 0, neu: 0, problem: '', grund: code } } } };
      const [line] = describeRun(run, language).portals;
      assert.ok(line.problem);
      assert.ok(line.text.startsWith('jobs.ch'), line.text);
      assert.ok(line.text.endsWith(`. ${SENTENCES[language][code]}`), line.text);
      if (language !== 'de') for (const word of GERMAN) assert.ok(!line.text.includes(word), `${language}: ${line.text}`);
    });
  }
}

test('de: the popup line reads «{portal}: {n} gefunden, {m} neu. {Satz}», the catch-up after it', () => {
  const portal = { treffer: 0, neu: 0, problem: '', grund: 'timeout' };
  const line = (p) => describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': p } } }, 'de').portals[0].text;
  assert.equal(line(portal), `jobs.ch: 0 gefunden, 0 neu. ${SENTENCES.de.timeout}`);
  assert.equal(line({ ...portal, treffer: 4, neu: 2, rueckfall: true }), `jobs.ch: 4 gefunden, 2 neu. ${SENTENCES.de.timeout} ${CATCH_UP}`);
});

// Coordinator, #2427: French agrees in number (0 and 1 take the singular), English stays invariant
test('fr and en: the counts in the popup language, the catch-up sentence after the reason', () => {
  const portal = { treffer: 0, neu: 0, problem: '', grund: 'timeout' };
  const line = (p, language) => describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': p } } }, language).portals[0].text;
  const fr = SENTENCES.fr.timeout;
  assert.equal(line(portal, 'fr'), `jobs.ch${NBSP}: 0 trouvée, 0 nouvelle. ${fr}`);
  assert.equal(line({ ...portal, treffer: 1, neu: 1 }, 'fr'), `jobs.ch${NBSP}: 1 trouvée, 1 nouvelle. ${fr}`);
  assert.equal(line({ ...portal, treffer: 4, neu: 1 }, 'fr'), `jobs.ch${NBSP}: 4 trouvées, 1 nouvelle. ${fr}`);
  assert.equal(line({ ...portal, treffer: 4, neu: 2, rueckfall: true }, 'fr'),
    `jobs.ch${NBSP}: 4 trouvées, 2 nouvelles. ${fr} La prochaine recherche rattrape les autres annonces.`);
  const en = SENTENCES.en.timeout;
  assert.equal(line(portal, 'en'), `jobs.ch: 0 found, 0 new. ${en}`);
  assert.equal(line({ ...portal, treffer: 4, neu: 2, rueckfall: true }, 'en'),
    `jobs.ch: 4 found, 2 new. ${en} The next search catches up on the other ads.`);
});

test('stopped before any search ended, the line keeps «nicht durchsucht» (#498), in the popup language', () => {
  const portal = { treffer: 0, neu: 0, problem: '', grund: 'timeout', abfragen: [] };
  const line = (language) => describeRun({ zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': portal } } }, language).portals[0].text;
  assert.equal(line('de'), `jobs.ch: nicht durchsucht. ${SENTENCES.de.timeout}`);
  assert.equal(line('fr'), `jobs.ch${NBSP}: pas parcouru. ${SENTENCES.fr.timeout}`);
  assert.equal(line('en'), `jobs.ch: not searched. ${SENTENCES.en.timeout}`);
});

test('without a language the popup line stays German', () => {
  const run = { zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 2, neu: 1, problem: '', grund: 'timeout' } } } };
  assert.equal(describeRun(run).portals[0].text, `jobs.ch: 2 gefunden, 1 neu. ${SENTENCES.de.timeout}`);
});

test('the popup gives describeRun its language', () => {
  const popup = readFileSync(new URL('../popup.js', import.meta.url), 'utf8');
  assert.doesNotMatch(popup, /describeRun\(run\)/);
  assert.match(popup, /describeRun\(run, [a-zA-Z.()]+\)/);
});

test('Job-Room is named Job-Room in the sentence', () => {
  const run = { zustand: 'fertig', ergebnis: { portale: { 'job-room': { treffer: 1, neu: 0, problem: '', grund: 'timeout' } } } };
  assert.equal(describeRun(run, 'de').portals[0].text, 'Job-Room: 1 gefunden, 0 neu. Die Seite von Job-Room hat zu lange nicht geantwortet.');
});

test('a raw text in grund gets the general sentence and never shows itself', () => {
  for (const language of LANGUAGES) {
    const run = { zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 0, neu: 0, problem: '', grund: NOT_LOADING } } } };
    const [line] = describeRun(run, language).portals;
    assert.ok(line.text.endsWith(SENTENCES[language][UNKNOWN]), line.text);
  }
});

// UI/UX ruling on #520 (M1): a changed page after 12 hits must not claim the app read none
const CHANGED_RUN = { zustand: 'fertig', ergebnis: { portale: { 'job-room': { treffer: 12, neu: 3, problem: '', grund: 'seite-geaendert' } } } };
const CHANGED_LINES = {
  de: 'Job-Room: 12 gefunden, 3 neu. Die Seite von Job-Room hat sich verändert; die App konnte dort nicht fertig suchen.',
  fr: `Job-Room${NBSP}: 12 trouvées, 3 nouvelles. Le site de Job-Room a changé${NBSP}; l'app n'a pas pu y terminer la recherche.`,
  en: 'Job-Room: 12 found, 3 new. The Job-Room site has changed; the app could not finish searching there.',
};

for (const language of LANGUAGES) {
  test(`${language}: a changed page after 12 hits, 3 new, reads as the ruling says`, () => {
    assert.equal(describeRun(CHANGED_RUN, language).portals[0].text, CHANGED_LINES[language]);
  });
}

test('no sentence or popup line says no hits were read, in any language or for any code', () => {
  for (const language of LANGUAGES) {
    for (const code of ['timeout', 'seite-geaendert', UNKNOWN]) {
      const run = { zustand: 'fertig', ergebnis: { portale: { 'jobs.ch': { treffer: 4, neu: 1, problem: '', grund: code, rueckfall: true } } } };
      const outputs = [status.reasonSentence('jobs.ch', code, language), describeRun(run, language).portals[0].text];
      for (const text of outputs) for (const phrase of CONTRADICTING) assert.ok(!text.includes(phrase), `${language}/${code}: ${text}`);
    }
  }
});

// M2 (WCAG 3.1.2): popup.html stays lang="de" until #547, so a portal line in French or English names its language
const POPUP_PLAN = { art: 'stelle', portale: ['job-room', 'jobs.ch', 'ictjobs'] };
function finishedPopup(sprache) {
  const portale = {
    'job-room': { treffer: 12, neu: 3, problem: '', grund: 'seite-geaendert' },
    'jobs.ch': { treffer: 4, neu: 1, problem: '', grund: 'timeout', rueckfall: true },
    ictjobs: { treffer: 7, neu: 2, problem: '' },
  };
  return popupWith({
    verbunden: true, version: '1', app: 'http://127.0.0.1:1', sprache, gekoppelt: true, zustand: 'gekoppelt', plan: POPUP_PLAN,
    lauf: { zustand: 'fertig', beginn: '2026-12-06T07:58:00', ende: '2026-12-06T08:12:00', ergebnis: { portale, hinweise: ['Ein Hinweis der App.'] } },
  });
}

for (const language of ['fr', 'en']) {
  test(`${language}: every portal line in #hinweise carries lang="${language}", the app's own notes none`, async () => {
    const popup = await finishedPopup(language);
    const items = popup.$('hinweise').children;
    // #528: a portal line has its colour as a class (`hinweis` here, both searched), the app's own note none
    const portals = items.filter((item) => item.className !== '');
    assert.equal(portals.length, 2, items.map((item) => item.textContent).join(' | '));
    for (const item of portals) assert.equal(item.getAttribute('lang'), language, item.textContent);
    for (const item of items.filter((item) => item.className === '')) assert.equal(item.getAttribute('lang'), null, item.textContent);
  });
}

test('de: no line in #hinweise has a lang attribute', async () => {
  const popup = await finishedPopup('de');
  const items = popup.$('hinweise').children;
  assert.equal(items.length, 3);
  for (const item of items) assert.equal(item.getAttribute('lang'), null, item.textContent);
});
