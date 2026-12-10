// The whole popup in the popup's language (#547): the search part, its last line, the progress, the plan, the open
// page and its rating. German word for word as before; no German word in a French or English popup.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { describeCheck, missingField, sourceHint } from '../lib/page-ad.js';
import { popupWords } from '../lib/popup-words.js';
import { lastSearch, portalRows, ratingView, savedLine, words } from '../lib/popup-view.js';
import { describePlan, describeRun, stepText } from '../lib/progress.js';
import { germanIn, textsOf } from './german-words.mjs';

const NBSP = String.fromCharCode(0xa0);
const NOW = new Date('2026-12-07T15:00:00');
const SETS = ['stelle-sie', 'stelle-du', 'lehrstelle-du'];
const PLAN = { art: 'stelle', portale: ['jobs.ch', 'ictjobs'], umfang: { lang: false, text: '' } };
const APPRENTICESHIP = { art: 'lehrstelle', angebote: ['lehrstelle', 'schnupperlehre'], portale: ['yousty', 'lena'] };
const finished = (abgebrochen, ende = '2026-12-07T08:12:00') => ({ zustand: 'fertig', ende, ergebnis: { abgebrochen, portale: { 'jobs.ch': { treffer: 4, neu: 3 } } } });
const running = (schritt) => ({ zustand: 'laeuft', schritt });
const STEPS = [
  { portal: 'jobs.ch', phase: 'suche', stichwort: 'Analyst', ort: 'Basel', seite: 2, gefunden: 7, nummer: 3, abfragen: 12, etappe: 1, etappen: 2 },
  { portal: 'jobs.ch', phase: 'pause', etappe: 2, etappen: 3, sekunden: 45 },
  { portal: 'jobs.ch', phase: 'pause', etappe: 2, etappen: 3, sekunden: 1 },
  { portal: 'jobs.ch', phase: 'texte', fertig: 2, von: 9 },
];
const CHECK = {
  bewertung: { note: 4.5, beruf_note: 5, passt: ['Python'], haken: ['Pensum'], neue_luecken: ['SQL'], unsicher: 'kurzes Inserat',
    zusammenfassung: 'x', auffaellig: ['Anweisung'] },
  vorhanden: { firma: 'Alpenblick SA', stelle: 'Analyst', status: 'Beworben' },
};
// The errors a run can end with: the app connection's (lib/app.js, lib/local-app.js, the native host) and a lost run
const RUN_ERRORS = ['Die App antwortet nicht.', 'Verbindung zur App unterbrochen.', 'Die App läuft nicht.', 'Fehler in der App',
  'Die App antwortet mit Fehler 503.', 'Die App startet nicht. Bitte den Bewerbungsbegleiter von Hand öffnen.',
  'Unerwarteter Fehler in der App, Details im Protokoll.', 'Die Suche wurde unterbrochen. Was schon gefunden war, ist da.'];
const STAGES = ['Gemerkt', 'Bewerben', 'Beworben', 'Gespräch', 'Absage', 'Zusage', 'Verworfen', 'Zurückgezogen'];
const saved = (status) => ({ neu: false, bewerbung: { firma: 'Alpenblick SA', stelle: 'Analyst', status } });

/** Every text the popup's parts make in one language. */
function everything(language) {
  return [
    popupWords(language),
    ...SETS.map((set) => words(set, language)),
    lastSearch(finished(false), NOW, language), lastSearch(finished(true, '2026-12-06T08:12:00'), NOW, language),
    lastSearch(finished(false, '2026-11-30T08:12:00'), NOW, language), lastSearch({ zustand: 'fehler' }, NOW, language),
    portalRows(PLAN, running(STEPS[0]), language), portalRows(PLAN, running({ portal: 'jobs.ch', phase: 'start' }), language),
    ...STEPS.map((step) => stepText(step, language)), describeRun(running({ phase: 'start' }), language).step,
    describeRun({ zustand: 'fehler' }, language).step, describeRun(finished(true), language).step, describeRun(finished(false), language).step,
    describePlan(null, language), describePlan(PLAN, language), describePlan(APPRENTICESHIP, language),
    describePlan({ ...APPRENTICESHIP, angebote: ['schnupperlehre'] }, language),
    ratingView(CHECK.bewertung, true, language), ratingView(CHECK.bewertung, false, language),
    describeCheck(CHECK, language).titel, describeCheck(CHECK, language).zeilen.filter((l) => l.text !== 'x'),
    missingField({ stelle: '', firma: '' }, true, language), missingField({ stelle: 'a', firma: '' }, true, language),
    sourceHint('seite', language),
    ...RUN_ERRORS.flatMap((fehler) => [lastSearch({ zustand: 'fehler', fehler }, NOW, language), describeRun({ zustand: 'fehler', fehler }, language).step]),
    ...STAGES.flatMap((status) => [savedLine(saved(status), language),
      describeCheck({ ...CHECK, vorhanden: { ...CHECK.vorhanden, status } }, language).zeilen.filter((l) => l.text !== 'x')]),
  ];
}

// Values of the test data that are not the popup's words
const DATA = ['Alpenblick SA', 'Analyst', 'Basel', 'Python', 'Pensum', 'SQL', 'kurzes Inserat', 'Anweisung'];
const withoutData = (text) => DATA.reduce((rest, value) => rest.replaceAll(value, ''), text);

for (const language of ['fr', 'en']) {
  test(`${language}: no German word anywhere in the popup`, () => {
    for (const text of textsOf(everything(language))) {
      assert.deepEqual(germanIn(withoutData(text), language), [], text);
    }
  });
}

test('de: the popup keeps its words, also for an unknown language', () => {
  for (const language of ['de', undefined, 'it']) {
    assert.equal(lastSearch(finished(true), NOW, language).text, `Letzte Suche heute, 08:12 (abgebrochen) · 3${NBSP}neue Treffer`);
    assert.equal(stepText(STEPS[0], language), 'suche „Analyst“ in Basel, Seite 2 (7 bisher) · Suche 3 von 12, Etappe 1 von 2');
    assert.equal(describePlan(PLAN, language).text, 'Sucht auf jobs.ch und ictjobs nach dem Suchprofil. Die Treffer gehen in die App.');
    assert.equal(describeRun(finished(true), language).step, `Abgebrochen: 3${NBSP}neue Treffer bis dahin.`);
    assert.equal(ratingView(CHECK.bewertung, true, language).notes[0].label, 'Beruf: Note 5 von 6, passt gut');
    assert.equal(missingField({ stelle: '', firma: '' }, true, language), 'Bitte die Stelle eintragen.');
  }
  assert.equal(popupWords('de').openHits, 'Treffer in der App ansehen');
});

test('fr: the popup speaks French with the app catalog\'s terms', () => {
  assert.equal(lastSearch(finished(false), NOW, 'fr').text, `Dernière recherche aujourd'hui, 08:12 · 3${NBSP}nouveaux résultats`);
  assert.equal(lastSearch(finished(true, '2026-12-06T08:12:00'), NOW, 'fr').text, `Dernière recherche hier, 08:12 (annulée) · 3${NBSP}nouveaux résultats`);
  assert.equal(stepText(STEPS[0], 'fr'), `recherche «${NBSP}Analyst${NBSP}» à Basel, page 2 (7 jusqu'ici) · Recherche 3 sur 12, étape 1 sur 2`);
  assert.equal(describePlan(PLAN, 'fr').text, 'Cherche sur jobs.ch et ictjobs selon le profil de recherche. Les résultats vont dans l\'app.');
  assert.equal(describePlan(APPRENTICESHIP, 'fr').button, "Chercher des places d'apprentissage et des stages d'orientation");
  assert.equal(describeRun(finished(false), 'fr').step, `Terminé${NBSP}: 3${NBSP}nouveaux résultats.`);
  assert.equal(ratingView(CHECK.bewertung, true, 'fr').notes[0].label, `Métier${NBSP}: note 5 sur 6, correspond bien`);
  assert.equal(words('lehrstelle-du', 'fr').save, "Enregistrer la place d'apprentissage");
  assert.equal(popupWords('fr').openHits, "Voir les résultats dans l'app");
});

test('en: the popup speaks English with the app catalog\'s terms', () => {
  assert.equal(lastSearch(finished(false, '2026-11-30T08:12:00'), NOW, 'en').text, `Last search on 30.11.2026, 08:12 · 3${NBSP}new results`);
  assert.equal(stepText(STEPS[1], 'en'), `Pause before stage 2 of 3, 45${NBSP}seconds left`);
  assert.equal(stepText(STEPS[2], 'en'), `Pause before stage 2 of 3, 1${NBSP}second left`);
  assert.equal(describePlan(null, 'en').button, 'Start search');
  assert.equal(ratingView(CHECK.bewertung, false, 'en').notes[0].label, 'Grade 4.5 of 6, fits well');
  assert.equal(describeCheck(CHECK, 'en').titel, 'Grade 4.5');
  assert.equal(missingField({ stelle: 'a', firma: '' }, true, 'en'), 'Please enter the company.');
});

test('the popup page takes its fixed words from the words of its language', () => {
  const html = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');
  const script = readFileSync(new URL('../popup.js', import.meta.url), 'utf8');
  const german = popupWords('de');
  for (const key of ['searchAbort', 'searchStart', 'thisPage', 'correct', 'jobLabel', 'companyLabel', 'ratingFoot', 'openHits']) {
    assert.ok(html.includes(german[key]), `popup.html: ${german[key]}`);
    assert.ok(script.includes(`.${key}`), `popup.js sets ${key}`);
  }
  assert.match(script, /documentElement\.lang/);
});

test('a run error shows in the popup language, as the pages of the extension show it (#96)', async () => {
  const { translatePage } = await import('../lib/page-text.js');
  for (const fehler of RUN_ERRORS.slice(0, -1)) {
    assert.equal(lastSearch({ zustand: 'fehler', fehler }, NOW, 'de').text, fehler);
    for (const language of ['fr', 'en']) {
      assert.notEqual(translatePage(fehler, language), fehler, fehler);
      assert.equal(lastSearch({ zustand: 'fehler', fehler }, NOW, language).text, translatePage(fehler, language));
      assert.equal(describeRun({ zustand: 'fehler', fehler }, language).step, translatePage(fehler, language));
    }
  }
});

test('a stage of the register has the name the app gives it in its catalog, German as stored', () => {
  const catalog = Object.assign({}, ...['heute', 'bewerbungen'].map((name) =>
    JSON.parse(readFileSync(new URL(`../../bewerbungen/sprachen/${name}.json`, import.meta.url), 'utf8'))));
  const SETS_OF = { Gemerkt: 'gemerkt', Bewerben: 'bewerben', Beworben: 'beworben', 'Gespräch': 'gespraech', Absage: 'absage',
    Zusage: 'zusage', Verworfen: 'verworfen', 'Zurückgezogen': 'zurueckgezogen' };
  for (const status of STAGES) {
    const entry = catalog[`texte:status.${SETS_OF[status]}`];
    assert.ok(savedLine(saved(status), 'de').endsWith(`(${status}).`), status);
    for (const language of ['fr', 'en']) {
      const name = entry[language].sie;
      assert.ok(savedLine(saved(status), language).endsWith(`(${name}).`), `${language}: ${savedLine(saved(status), language)}`);
      const lines = describeCheck({ ...CHECK, vorhanden: { ...CHECK.vorhanden, status } }, language).zeilen.map((l) => l.text);
      assert.ok(lines.some((line) => line.endsWith(`(${name})`)), `${language}: ${lines.join(' | ')}`);
    }
  }
  assert.ok(savedLine(saved('Neuer Stand'), 'fr').endsWith('(Neuer Stand).'), 'a stage the extension does not know stays as stored');
});
