// #520 for further sites (verify reject on b11c405): a further site's run that ends early reports a reason code in
// `grund` like a portal does, never the raw text of the reason; the popup turns it into the catalog sentence. Only the
// app's own message, which the app sends in its language, stays as it is. Invented site and data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppConnection } from '../lib/app.js';
import { describeRun } from '../lib/progress.js';
import { searchSite } from '../lib/sites.js';

const SITE = { portal: 'beispielseite.ch', adresse: 'https://www.beispielseite.ch/suche?q={begriff}' };
const PLAN = { stichworte: ['Daten'], nischen: [], orte: [], portale: [], weitere_seiten: [SITE], eigener_schluessel: true };
const NBSP = String.fromCharCode(0xa0);
const NOT_LOADING = 'Die Seite lädt nicht.';
const RAW = [NOT_LOADING, 'lädt nicht', 'Interner Fehler', 'Skript', 'nicht erreichbar'];
const LANGUAGES = ['de', 'fr', 'en'];
const SENTENCES = {
  de: {
    timeout: 'Die Seite von beispielseite.ch hat zu lange nicht geantwortet.',
    'seite-geaendert': 'Die Seite von beispielseite.ch hat sich verändert; die App konnte dort nicht fertig suchen.',
    unbekannt: 'Die Suche auf beispielseite.ch hat nicht geklappt.',
  },
  fr: {
    timeout: 'Le site de beispielseite.ch a mis trop de temps à répondre.',
    'seite-geaendert': `Le site de beispielseite.ch a changé${NBSP}; l'app n'a pas pu y terminer la recherche.`,
    unbekannt: "La recherche sur beispielseite.ch n'a pas abouti.",
  },
  en: {
    timeout: 'beispielseite.ch took too long to respond.',
    'seite-geaendert': 'The beispielseite.ch site has changed; the app could not finish searching there.',
    unbekannt: "The search on beispielseite.ch didn't work.",
  },
};

function fakeApp({ readError = null } = {}) {
  return {
    async request(method, path, data) {
      if (path === '/api/suche/seite-lesen') {
        if (readError) throw readError;
        return { treffer: [] };
      }
      if (path === '/api/suche/sichten') return { holen: [], bekannt: 0, gefiltert: [] };
      if (path === '/api/suche/treffer') return { neu: data.treffer.length };
      return {};
    },
  };
}

function fakeBrowser(overrides = {}) {
  return {
    async openTab() { return 7; },
    async navigate() {},
    async readOpen() { return { title: 'T', text: 'Seitentext', links: [], wall: '' }; },
    async showWatching() {},
    async closeTab() {},
    async hasAllPages() { return true; },
    async askAllPages() {},
    ...overrides,
  };
}

const deps = ({ app = fakeApp(), browser = fakeBrowser() } = {}) => ({ app, browser, report: () => {}, sleep: async () => {} });
const quietly = async (run) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await run();
  } finally {
    console.warn = warn;
  }
};

const CASES = {
  timeout: () => deps({ browser: fakeBrowser({ openTab: async () => { throw Object.assign(new Error(NOT_LOADING), { timeout: true }); } }) }),
  'seite-geaendert': () => deps({ browser: fakeBrowser({ readOpen: async () => { throw Object.assign(new Error('Skript lief nicht.'), { changed: true }); } }) }),
  unbekannt: () => deps({ browser: fakeBrowser({ openTab: async () => { throw new Error('Interner Fehler 7 im Tab'); } }) }),
};

for (const [code, make] of Object.entries(CASES)) {
  test(`a further site that ends with ${code} reports the code and no raw reason`, async () => {
    const summary = await quietly(() => searchSite(SITE, PLAN, make()));
    assert.equal(summary.grund, code);
    for (const raw of RAW) assert.ok(!summary.problem.includes(raw), summary.problem);
  });

  for (const language of LANGUAGES) {
    test(`${language}: the popup line of a further site with ${code} ends in the catalog sentence`, async () => {
      const summary = await quietly(() => searchSite(SITE, PLAN, make()));
      const run = { zustand: 'fertig', ergebnis: { portale: { [SITE.portal]: summary }, hinweise: [] } };
      const [line] = describeRun(run, language).portals;
      assert.ok(line.text.endsWith(SENTENCES[language][code]), line.text);
      for (const raw of RAW) assert.ok(!line.text.includes(raw), line.text);
    });
  }
}

test('a failed request to the app is a code too, not the transport text', async () => {
  const app = fakeApp({ readError: new Error('Die App ist nicht erreichbar.') });
  const summary = await quietly(() => searchSite(SITE, PLAN, deps({ app })));
  assert.equal(summary.grund, 'unbekannt');
  assert.ok(!summary.problem.includes('nicht erreichbar'), summary.problem);
});

async function nativeRefusal(reply) {
  const listeners = {};
  const port = {
    onMessage: { addListener: (f) => { listeners.message = f; } },
    onDisconnect: { addListener: (f) => { listeners.disconnect = f; } },
    postMessage: (message) => queueMicrotask(() => listeners.message({ id: message.id, ok: false, ...reply })),
    disconnect() {},
  };
  const connection = new AppConnection({ connectNative: () => port, lastError: null });
  return connection.request('POST', '/api/suche/seite-lesen', {}).catch((error) => error);
}

test("over Native Messaging too, the app's own refusal is marked as the app's message", async () => {
  const refused = await nativeRefusal({ fehler: 'Le crédit ne suffit pas.', von_app: true });
  assert.equal(refused.message, 'Le crédit ne suffit pas.');
  assert.equal(refused.appMessage, true);
});

test("over Native Messaging, a text of the host itself is not the app's message", async () => {
  const refused = await nativeRefusal({ fehler: 'Die App antwortet nicht.' });
  assert.equal(refused.message, 'Die App antwortet nicht.');
  assert.notEqual(refused.appMessage, true);
});

test("the app's own message, sent in the app language, stays the site's problem", async () => {
  const app = fakeApp({ readError: Object.assign(new Error("Le crédit ne suffit pas."), { appMessage: true }) });
  const summary = await searchSite(SITE, PLAN, deps({ app }));
  assert.equal(summary.grund, undefined);
  assert.match(summary.problem, /Le crédit ne suffit pas\./);
});
