// #513 (UI/UX 5.12.2026, from #507): the popup ends each reason of a portal's problem as a sentence before the next one,
// and words a status «Antwort {code}» as the app does on Stellen, by the class of the code. The popup stays German, and
// the sentences are the German texts of the app's catalog, byte for byte. What the extension stores stays as it is.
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

test('a reason of its own ends with a full stop before the next sentence', () => {
  assert.equal(line('jobs.ch', failed('jobs.ch: Zeitüberschreitung beim Laden', { treffer: 4, neu: 2, rueckfall: true })),
    `jobs.ch: 4 gefunden, 2 neu – jobs.ch: Zeitüberschreitung beim Laden. ${CATCH_UP}`);
  assert.equal(line('jobs.ch', failed('jobs.ch: Zeitüberschreitung beim Laden')),
    'jobs.ch: 0 gefunden, 0 neu – jobs.ch: Zeitüberschreitung beim Laden.');
  assert.equal(line('jobs.ch', failed('jobs.ch: Seite leer!', { rueckfall: true })),
    `jobs.ch: 0 gefunden, 0 neu – jobs.ch: Seite leer! ${CATCH_UP}`);
  assert.equal(line('jobs.ch', failed('jobs.ch: Angemeldet?')), 'jobs.ch: 0 gefunden, 0 neu – jobs.ch: Angemeldet?');
});

test('several reasons each end as a sentence, a status among them too', () => {
  assert.equal(line('job-room', failed('job-room: Antwort 502 job-room: Zeitüberschreitung', { treffer: 3, neu: 1 })),
    'job-room: 3 gefunden, 1 neu – Die Seite von job-room hat gerade ein Problem (Fehler 502). job-room: Zeitüberschreitung.');
  assert.equal(line('job-room', failed('job-room: Antwort 500 kein Inhalt')),
    'job-room: 0 gefunden, 0 neu – Die Seite von job-room hat gerade ein Problem (Fehler 500). kein Inhalt.');
});

test('a note without the portal in front stays as it is, and a sentence keeps its stop', () => {
  assert.equal(line('jobscout24', failed('1 Inserate ohne lesbaren Text.', { treffer: 5, neu: 5 })),
    'jobscout24: 5 gefunden, 5 neu – 1 Inserate ohne lesbaren Text.');
  const fallback = 'jobs.ch: Die gründliche Suche ging diesmal nicht. Gefunden wurden nur Inserate, die den Suchbegriff genau so enthalten.';
  assert.equal(line('jobs.ch', failed(fallback, { treffer: 4, neu: 2, rueckfall: true })),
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
