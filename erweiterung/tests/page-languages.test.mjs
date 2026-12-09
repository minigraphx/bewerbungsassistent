// The bars on portal and application pages in the app's language (#96): German word for word as before, French with
// vous or tu as the app speaks, English; no German word in a French or English text.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as bars from '../lib/bar-text.js';
import { barText } from '../lib/bar-text.js';
import { ApplyRun } from '../lib/apply.js';
import { RavRun } from '../lib/rav.js';
import { germanIn, textsOf } from './german-words.mjs';

const NBSP = String.fromCharCode(0xa0);
const SETS = ['stelle-sie', 'stelle-du', 'lehrstelle-du'];
const ENTRY = { firma: 'Alpenblick SA', stelle: 'Analyst', beworben_am: '2026-12-01' };
const MERGED = { felder: 7, gefuellt: 5, offen: 2, einwilligungen: 1, entwuerfe: 1, kiDateien: 2, ki: 1 };
const DAY = new Date('2026-12-07T10:00:00');

/** Every text the bars of one language can show, for one text set. */
function everything(words, set) {
  return [
    words.yoursToSend(set), words.filledTitle(MERGED), words.filledTitle({ gefuellt: 1, offen: 0 }),
    words.loginBar(set), words.noFormBar(set), words.newAddressBar(set, ENTRY, 'apply.example.org'), words.folderText(set),
    words.sentBar(set, true, DAY), words.sentBar(set, false, DAY), words.stoppedBar(), words.aiLimit(set),
    words.ravEntryBar(set, 1, 3, ENTRY), words.watchingBar(set, 'jobs.ch'), words.ui,
    words.rav.waiting, words.rav.noFormTitle, words.rav.noForm, words.rav.changed, words.rav.notRecorded,
    words.rav.failed('Alpenblick SA', 'x'), words.rav.noted('Alpenblick SA'), words.rav.skipped('Alpenblick SA'), words.rav.next('Alpenblick SA'),
    words.rav.done(1, 2), words.rav.done(3, 0),
  ];
}

test('de: the bars keep their German words, also for an unknown language', () => {
  for (const language of ['de', undefined, null, 'it']) {
    const words = barText(language);
    for (const set of SETS) {
      assert.equal(words.loginBar(set).text, bars.loginBar(set).text);
      assert.deepEqual(words.sentBar(set, false, DAY), bars.sentBar(set, false, DAY));
      assert.deepEqual(words.watchingBar(set, 'jobs.ch'), bars.watchingBar(set, 'jobs.ch'));
    }
    assert.equal(words.filledTitle(MERGED), bars.filledTitle(MERGED));
  }
  assert.equal(barText('de').rav.waiting, 'Warte auf das Formular der Arbeitsbemühungen …');
  assert.deepEqual(barText('de').rav.done(2, 1), { titel: 'Fertig: 2 eingetragen, 1 übersprungen.', text: 'Die Übersicht in der App zeigt es.' });
  assert.equal(barText('de').ui.knoepfe.abgeschickt, 'Abgeschickt? Ja');
  assert.equal(barText('de').ui.sprache, 'de');
});

for (const language of ['fr', 'en']) {
  test(`${language}: no German word in any bar text`, () => {
    const words = barText(language);
    assert.equal(words.ui.sprache, language);
    for (const set of SETS) {
      for (const text of textsOf(everything(words, set))) assert.deepEqual(germanIn(text, language), [], `${set}: ${text}`);
    }
  });

  test(`${language}: the buttons and the legend have a word for every German one`, () => {
    const german = barText('de').ui;
    const words = barText(language).ui;
    assert.deepEqual(Object.keys(words.knoepfe).sort(), Object.keys(german.knoepfe).sort());
    assert.equal(words.legende.length, german.legende.length);
    for (const key of Object.keys(german).filter((k) => k !== 'sprache')) assert.ok(words[key], key);
  });
}

test('fr: the bars say vous with Sie and tu with du, and put a no-break space before the colon', () => {
  const words = barText('fr');
  assert.equal(words.loginBar('stelle-sie').text, "C'est à vous de le faire. Ensuite, le remplissage reprend.");
  assert.equal(words.loginBar('lehrstelle-du').text, "C'est à toi de le faire. Ensuite, le remplissage reprend.");
  assert.equal(words.yoursToSend('stelle-sie'), "L'envoi reste entre vos mains.");
  assert.equal(words.yoursToSend('stelle-du'), "L'envoi reste entre tes mains.");
  assert.equal(words.filledTitle(MERGED),
    "5 champs remplis, dont 1 brouillon de l'IA et 2 fichiers attribués par l'IA. 2 à compléter, 1 case de consentement à vérifier soi-même, l'IA examine les champs à compléter.");
  assert.equal(words.filledTitle({ gefuellt: 1, offen: 0 }), '1 champ rempli. 0 à compléter.');
  assert.deepEqual(words.newAddressBar('stelle-sie', ENTRY, 'apply.example.org'), {
    titel: `Formulaire de candidature détecté${NBSP}: Alpenblick SA, Analyst.`,
    text: `Nouvelle adresse${NBSP}: apply.example.org. L'extension remplit ce qu'elle connaît. L'envoi reste entre vos mains.`,
  });
  assert.deepEqual(words.sentBar('stelle-du', false, DAY), {
    titel: `Consigné${NBSP}: candidature envoyée le 07.12.2026. La version envoyée se trouve dans l'app.`,
    text: `Prochaine étape${NBSP}: attendre la réponse. L'app te rappelle de relancer l'entreprise.`,
  });
  assert.equal(words.sentBar('stelle-sie', true, DAY).text, `Prochaine étape${NBSP}: saisir dans Job-Room.`);
  assert.equal(words.ravEntryBar('stelle-sie', 1, 3, ENTRY).titel, `Entrée 1 sur 3${NBSP}: Alpenblick SA, Analyst, 01.12.2026.`);
  assert.match(words.watchingBar('lehrstelle-du', 'jobs.ch').text, /Tu peux continuer dans un autre onglet\.$/);
  assert.equal(words.ui.knoepfe.abgeschickt, `Envoyée${NBSP}? Oui`);
  assert.equal(words.ui.knoepfe.rav_ja, `Saisie${NBSP}? Oui`);
  assert.equal(words.ui.knoepfe.ordner, 'Afficher les fichiers dans un dossier', 'as the app says it');
  assert.match(words.noFormBar('stelle-sie').text, new RegExp(`«${NBSP}Envoyée${NBSP}\\? Oui${NBSP}»`));
  assert.deepEqual([words.ui.nachOben, words.ui.nachUnten], ['Barre vers le haut', 'Barre vers le bas']);
  assert.deepEqual(words.rav.done(1, 2), { titel: `Terminé${NBSP}: 1 saisie, 2 passées.`, text: "L'aperçu dans l'app le montre." });
});

test('en: the bars read as English sentences', () => {
  const words = barText('en');
  assert.equal(words.filledTitle(MERGED),
    '5 fields filled, of which 1 draft by the AI and 2 files assigned by the AI. 2 open, 1 consent box to check yourself, the AI is looking at open fields.');
  assert.equal(words.filledTitle({ gefuellt: 1, offen: 0 }), '1 field filled. 0 open.');
  assert.deepEqual(words.noFormBar('stelle-sie'), {
    titel: 'No form found here.', text: 'Open the form yourself and it will be filled in. Already sent? Then “Sent? Yes”.',
  });
  assert.deepEqual(words.sentBar('stelle-sie', true, DAY), {
    titel: 'Recorded: applied on 07.12.2026. The version sent is in the app.', text: 'Next step: enter it in Job-Room.',
  });
  assert.deepEqual(words.watchingBar('stelle-sie', 'jobs.ch'), {
    titel: 'Search running: jobs.ch.',
    text: "This tab belongs to the search right now. Please don't click anything or close it, or the search ends. You can keep working in another tab.",
  });
  assert.equal(words.ui.knoepfe.hier, 'Fill in here');
  assert.equal(words.ui.knoepfe.ordner, 'Show files in a folder', 'as the app says it');
  assert.deepEqual(words.rav.done(1, 2), { titel: 'Done: 1 entered, 2 skipped.', text: 'The overview in the app shows it.' });
});

const READY = { id: 'a', firma: 'Alpenblick SA', stelle: 'Analyst', link: 'https://apply.example.org/job' };

function applyRun(language) {
  const shown = [];
  let forms = {};
  const answers = {
    '/api/bewerben/start': () => ({ bereit: [READY], abgelehnt: [], doppelt: [], textsatz: 'stelle-sie' }),
    '/api/bewerben/stand': () => ({}),
    '/api/bewerben/daten': () => ({ werte: {}, dateien: [] }),
    '/api/bewerben/abgeschickt': () => ({ hinweise: [] }),
  };
  const run = new ApplyRun({
    ask: async (method, path) => answers[path](),
    tabs: {
      blank: async () => 10, navigate: async () => {}, activate: async () => {}, url: async () => 'https://other.example.net/',
      inject: async () => [{ frameId: 0, documentId: 'D' }],
      fill: async () => [{ frameId: 0, result: { felder: 3, gefuellt: 2, offen: 1, hinweise: [] } }],
      follow: async () => ({}), permissionPage: async () => {},
      bar: async (tabId, balken) => { shown.push(balken); }, end: async (tabId, balken) => { shown.push(balken); },
    },
    store: { get: async () => forms, set: async (next) => { forms = next; } },
    pending: { get: async () => null, set: async () => {} },
    hasPermission: async () => true,
    sleep: async () => {},
    language: async () => language,
  });
  return { run, shown };
}

test('fr: a form run shows its bars in French', async () => {
  const { run, shown } = applyRun('fr');
  await run.start({ ids: ['a'] });
  await run.loaded(10, 'https://apply.example.org/job');
  assert.equal(shown.at(-1).titel, "2 champs remplis. 1 à compléter.");
  await run.loaded(10, 'https://other.example.net/');
  assert.equal(shown.at(-1).titel, `Formulaire de candidature détecté${NBSP}: Alpenblick SA, Analyst.`);
  await run.stop(10);
  assert.deepEqual(shown.at(-1), barText('fr').stoppedBar());
});

test('en: the bar after sending is English', async () => {
  const { run, shown } = applyRun('en');
  await run.start({ ids: ['a'] });
  await run.sent(10);
  assert.match(shown.at(-1).titel, /^Recorded: applied on /);
});

test('without a language the form run stays German', async () => {
  const { run, shown } = applyRun(null);
  await run.start({ ids: ['a'] });
  await run.loaded(10, 'https://apply.example.org/job');
  assert.equal(shown.at(-1).titel, '2 Felder ausgefüllt. 1 offen.');
});

function ravRun(language) {
  const shown = [];
  let state = null;
  const answers = {
    '/api/rav/start': () => ({ bereit: [{ id: 'r1', ...ENTRY }, { id: 'r2', ...ENTRY }], abgelehnt: [], textsatz: 'stelle-du' }),
    '/api/rav/eingetragen': () => ({}),
    '/api/rav/angaben': () => { throw new Error('Verbindung zur App unterbrochen.'); },
  };
  const run = new RavRun({
    ask: async (method, path) => answers[path](),
    tabs: {
      blank: async () => 7, navigate: async () => {}, activate: async () => {}, exists: async () => false, inject: async () => {},
      bar: async (tabId, balken) => { shown.push(balken); }, end: async (tabId, balken) => { shown.push(balken); },
    },
    store: { get: async () => state, set: async (next) => { state = next; } },
    sleep: async () => {},
    language: async () => language,
  });
  return { run, shown };
}

test('fr and en: the Job-Room run speaks the app language', async () => {
  const fr = ravRun('fr');
  await fr.run.start({ ids: ['r1', 'r2'] });
  await fr.run.waiting(7);
  assert.equal(fr.shown.at(-1).titel, "En attente du formulaire des recherches d'emploi…");
  await fr.run.report(7, { id: 'r1', hinweise: [] });
  assert.equal(fr.shown.at(-1).text, `Vérifie l'entrée. Tu te connectes et enregistres toi-même${NBSP}; c'est ainsi qu'elle part à l'ORP.`);
  await fr.run.entered(7, 'r1');
  assert.equal(fr.shown.at(-1).titel, `Noté${NBSP}: Alpenblick SA.`);

  const en = ravRun('en');
  await en.run.start({ ids: ['r1', 'r2'] });
  await en.run.noForm(7);
  assert.equal(en.shown.at(-1).titel, 'No form for the job search efforts.');
  await en.run.stop(7);
  assert.deepEqual(en.shown.at(-1), { titel: 'Done: 0 entered, 0 skipped.', text: 'The overview in the app shows it.' });
});

test('fr: a broken way to the app is told in French on the Job-Room bar', async () => {
  const { run, shown } = ravRun('fr');
  await run.start({ ids: ['r1', 'r2'] });
  await run.values(7);
  assert.equal(shown.at(-1).titel, `Alpenblick SA${NBSP}: connexion à l'app interrompue.`);
});
