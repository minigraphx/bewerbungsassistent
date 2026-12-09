// #513 (UI/UX 5.12.2026, from #507): the popup ends each reason of a portal's problem as a sentence before the next one,
// and words a status «Antwort {code}» as the app does on Stellen, by the class of the code. The sentences are the German
// texts of the app's catalog, byte for byte. Since #547 a search's own reason is stored as a code; older runs keep text.
// Invented portals' reasons only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { describeRun } from '../lib/progress.js';
import { STATUS_SENTENCES } from '../lib/portal-status.js';

const CATCH_UP = 'Die nächste Suche holt die übrigen Inserate nach.';

/** The popup's line of one portal after a finished run. */
function line(name, portal) {
  return describeRun({ zustand: 'fertig', ergebnis: { portale: { [name]: portal } } }).portals[0].text;
}

const failed = (problem, extra = {}) => ({ treffer: 0, neu: 0, problem, ...extra });

test('a status is the sentence of its class, naming the portal', () => {
  const said = (code) => line('jobscout24', failed(`jobscout24: Antwort ${code}`));
  const head = 'jobscout24: 0 gefunden, 0 neu – ';
  assert.equal(said(500), `${head}Die Seite von jobscout24 hat gerade ein Problem (Fehler 500).`);
  assert.equal(said(503), `${head}Die Seite von jobscout24 hat gerade ein Problem (Fehler 503).`);
  assert.equal(said(429), `${head}jobscout24 lässt gerade keine weiteren Anfragen zu (Fehler 429).`);
  assert.equal(said(401), `${head}jobscout24 hat die Anfrage abgelehnt (Fehler 401).`);
  assert.equal(said(403), `${head}jobscout24 hat die Anfrage abgelehnt (Fehler 403).`);
  assert.equal(said(404), `${head}jobscout24 hat die Seite nicht gefunden (Fehler 404).`);
  assert.equal(said(410), `${head}jobscout24 hat die Seite nicht gefunden (Fehler 410).`);
  assert.equal(said(418), `${head}jobscout24 hat mit Fehler 418 geantwortet.`);
});

// #547: a search's own reason is stored as a code, not as the raw text this test kept before; the line says its sentence
const unknownQuery = (extra = {}) => ({ treffer: 0, neu: 0, problem: '', notizen: [{ code: 'unbekannt' }], ...extra });

test('a reason of its own is a code and ends as a sentence before the next one, without the portal again', () => {
  assert.equal(line('jobs.ch', unknownQuery({ treffer: 4, neu: 2, rueckfall: true })),
    `jobs.ch: 4 gefunden, 2 neu – Eine Suche hat nicht geklappt. ${CATCH_UP}`);
  assert.equal(line('jobs.ch', unknownQuery()), 'jobs.ch: 0 gefunden, 0 neu – Eine Suche hat nicht geklappt.');
  assert.equal(line('jobs.ch', { ...unknownQuery(), notizen: [{ code: 'status', status: 503 }, { code: 'unbekannt' }] }),
    'jobs.ch: 0 gefunden, 0 neu – Die Seite von jobs.ch hat gerade ein Problem (Fehler 503). Eine Suche hat nicht geklappt.');
});

test('a reason of its own never names the portal twice in one line (UI/UX on #513)', () => {
  for (const [key, name] of [['jobs.ch', 'jobs.ch'], ['jobscout24', 'jobscout24'], ['ictjobs', 'ictjobs'], ['job-room', 'Job-Room']]) {
    const said = line(key, unknownQuery({ treffer: 2, neu: 1, notizen: [{ code: 'unbekannt' }, { code: 'abgebrochen' }] }));
    assert.equal(said.split(name).length - 1, 1, said);
  }
});

test('Job-Room is named Job-Room at the start of its line and in a status sentence (UI/UX on #513)', () => {
  const said = line('job-room', failed('job-room: Antwort 502 job-room: Zeitüberschreitung', { treffer: 3, neu: 1 }));
  assert.ok(said.startsWith('Job-Room: '), said);
  assert.equal(said, 'Job-Room: 3 gefunden, 1 neu – Die Seite von Job-Room hat gerade ein Problem (Fehler 502). Zeitüberschreitung.');
  assert.equal(line('job-room', failed('job-room: Antwort 500 kein Inhalt', { treffer: 1 })),
    'Job-Room: 1 gefunden, 0 neu – Die Seite von Job-Room hat gerade ein Problem (Fehler 500). kein Inhalt.');
  assert.equal(line('job-room', { treffer: 80, neu: 3, problem: '' }), 'Job-Room: 80 gefunden, 3 neu');
  assert.equal(describeRun({ zustand: 'laeuft', schritt: { portal: 'job-room', phase: 'texte', fertig: 0, von: 3 } }).step,
    'Job-Room: lese Inserat 1 von 3');
});

test('a portal stopped before any search ended is «nicht durchsucht»; with a search that ended it keeps its counts', () => {
  const status = 'Die Seite von jobscout24 hat gerade ein Problem (Fehler 500).';
  // the run records each search that ran to its end in `abfragen`, none too (G103); a failed one is not there
  assert.equal(line('jobscout24', failed('jobscout24: Antwort 500', { abfragen: [] })), `jobscout24: nicht durchsucht – ${status}`);
  assert.equal(line('job-room', failed('job-room: Antwort 503', { abfragen: [] })),
    'Job-Room: nicht durchsucht – Die Seite von Job-Room hat gerade ein Problem (Fehler 503).');
  const ended = [{ stichwort: 'Begriff1', ort: 'Nordstadt', treffer: 0 }];
  assert.equal(line('jobscout24', failed('jobscout24: Antwort 500', { abfragen: ended })), `jobscout24: 0 gefunden, 0 neu – ${status}`);
  assert.equal(line('jobscout24', failed('jobscout24: Antwort 500', { treffer: 4, neu: 1, abfragen: [] })),
    `jobscout24: 4 gefunden, 1 neu – ${status}`, 'hits of a page before the error keep the counts');
  assert.equal(line('jobscout24', { treffer: 0, neu: 0, problem: '', abfragen: ended }), 'jobscout24: 0 gefunden, 0 neu');
  assert.equal(line('jobscout24', failed('jobscout24: Antwort 500')), `jobscout24: 0 gefunden, 0 neu – ${status}`,
    'a run without the record of its searches (before G103, a further site) keeps the counts');
});

test('a note without the portal in front stays as it is, and a sentence keeps its stop', () => {
  assert.equal(line('jobscout24', failed('1 Inserate ohne lesbaren Text.', { treffer: 5, neu: 5 })),
    'jobscout24: 5 gefunden, 5 neu – 1 Inserate ohne lesbaren Text.');
  const fallback = 'Die gründliche Suche ging diesmal nicht. Gefunden wurden nur Inserate, die den Suchbegriff genau so enthalten.';
  assert.equal(line('jobs.ch', failed(`jobs.ch: ${fallback}`, { treffer: 4, neu: 2, rueckfall: true })),
    `jobs.ch: 4 gefunden, 2 neu – ${fallback} ${CATCH_UP}`);
  assert.equal(line('jobs.ch', { treffer: 4, neu: 2, problem: '' }), 'jobs.ch: 4 gefunden, 2 neu');
});

test('what the extension stored stays as it is', () => {
  const portale = { jobscout24: failed('jobscout24: Antwort 500', { rueckfall: true }) };
  const stored = structuredClone(portale);
  describeRun({ zustand: 'fertig', ergebnis: { portale } });
  assert.deepEqual(portale, stored);
});

test('the sentences are the German texts of the app, byte for byte (#507)', () => {
  const app = readFileSync(new URL('../../bewerbungen/seiten/portal-status.js', import.meta.url), 'utf8');
  const body = app.slice(app.indexOf('function sentence('), app.indexOf('function', app.indexOf('function sentence(') + 1));
  const appSentences = [...body.matchAll(/Texte\.t\("([^"]+)"/g)].map(([, text]) => text);
  assert.deepEqual(Object.values(STATUS_SENTENCES), appSentences);
  const catalog = JSON.parse(readFileSync(new URL('../../bewerbungen/sprachen/suche.json', import.meta.url), 'utf8'));
  for (const text of Object.values(STATUS_SENTENCES)) assert.ok(Object.hasOwn(catalog, text), text);
});
