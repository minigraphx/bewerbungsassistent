// An ad on LinkedIn without structured data (#495): signed in, the page text holds the result list and side sections,
// so only the head of the ad and its description are kept. The fixtures are invented pages, read as innerText.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sourceHint, toAd } from '../lib/page-ad.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const SEARCH = fixture('linkedin-suche.txt');
const VIEW = fixture('linkedin-stelle.txt');
const linkedin = (extra = {}) => ({ url: 'https://www.linkedin.com/jobs/search/?currentJobId=4242&keywords=python',
  title: '(2) Data Engineer | Beispiel Daten AG | LinkedIn', heading: 'Data Engineer', siteName: '', ogTitle: '', companyLink: '',
  structured: [], selection: '', text: SEARCH, ...extra });
const view = (extra = {}) => linkedin({ url: 'https://ch.linkedin.com/jobs/view/4243/', title: '(1) Senior Developer | Probe Software SA | LinkedIn',
  heading: 'Senior Developer', text: VIEW, ...extra });

const SEARCH_AD = [
  'Data Engineer',
  'Beispiel Daten AG',
  'Bern, Bern, Schweiz · vor 2 Tagen · 37 Bewerbungen',
  '',
  'Details zum Jobangebot',
  'Über uns',
  'Die Beispiel Daten AG baut Datenplattformen für Kundinnen in der ganzen Schweiz.',
  'Ihre Aufgaben',
  'Sie entwickeln Datenpipelines mit Python und SQL.',
  'Sie betreuen Schnittstellen zu unseren Partnern.',
  'Ihr Profil',
  'Abgeschlossenes Studium in Informatik oder gleichwertige Erfahrung.',
  'Gute Deutschkenntnisse, Englisch von Vorteil.',
].join('\n');

const VIEW_AD = [
  'Senior Developer',
  'Probe Software SA',
  'Lausanne, Vaud, Switzerland · 1 week ago · Over 100 applicants',
  '',
  'About the job',
  'Probe Software SA builds tools for schools.',
  'What you will do',
  'Design and build services in Python.',
  'Review the code of the team.',
  'Requirements',
  'Five years of experience with web services.',
  'French and English.',
].join('\n');

test('in the search view only the head and the description of the open ad are stored', () => {
  const ad = toAd(linkedin());

  assert.equal(ad.text, SEARCH_AD);
  assert.equal(ad.quelle, 'inserat');
  assert.equal(sourceHint(ad.quelle), '', 'no hint that more than the ad was read');
  for (const other of ['Backend-Entwickler Java', 'Muster Logistik AG', 'Bewerberstatistik', 'Über das Unternehmen', 'Neuigkeiten', 'Junior Analyst', 'Erika Musterfrau']) {
    assert.ok(!ad.text.includes(other), other);
  }
  assert.deepEqual([ad.stelle, ad.firma, ad.link], ['Data Engineer', 'Beispiel Daten AG', 'https://www.linkedin.com/jobs/view/4242/']);
});

test('the collection view keeps the same ad', () => {
  const ad = toAd(linkedin({ url: 'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4242' }));

  assert.equal(ad.text, SEARCH_AD);
});

test('on the page of the ad only the head and the description are stored', () => {
  const ad = toAd(view());

  assert.equal(ad.text, VIEW_AD);
  assert.equal(ad.quelle, 'inserat');
  for (const other of ['Premium', 'About the company', '876 followers', 'More jobs', 'Data Analyst', 'Apply']) {
    assert.ok(!ad.text.includes(other), other);
  }
});

test('the description heading and its end are known in French and Italian, also with an inline end', () => {
  const french = VIEW.replace('About the job', 'À propos de l’offre d’emploi').replace('French and English.\nShow more', 'French and English. … plus');
  const italian = VIEW.replace('About the job', 'Informazioni sull’offerta di lavoro').replace('Show more', 'Mostra di più');

  assert.equal(toAd(view({ text: french })).text, VIEW_AD.replace('About the job', 'À propos de l’offre d’emploi'));
  assert.equal(toAd(view({ text: italian })).text, VIEW_AD.replace('About the job', 'Informazioni sull’offerta di lavoro'));
});

test('a description opened in full ends at its own end or at the section about the company', () => {
  const opened = VIEW.replace('Show more', 'Show less');
  const without = VIEW.replace('Show more\nPremium\nSee how you compare to 100 other applicants\n', '');

  assert.equal(toAd(view({ text: opened })).text, VIEW_AD);
  assert.equal(toAd(view({ text: without })).text, VIEW_AD);
});

test('without the place line the head has title and company', () => {
  const text = VIEW.replace('Lausanne, Vaud, Switzerland · 1 week ago · Over 100 applicants\n', '');

  assert.equal(toAd(view({ text })).text, VIEW_AD.replace('Lausanne, Vaud, Switzerland · 1 week ago · Over 100 applicants\n', ''));
});

test('without heading or end the whole page stays and says so', () => {
  const noHeading = VIEW.replace('About the job', 'Job');
  const noEnd = VIEW.replace('Show more\n', '').replace('About the company', 'Company');

  for (const text of [noHeading, noEnd]) {
    const ad = toAd(view({ text }));
    assert.equal(ad.text, text.trim());
    assert.equal(ad.quelle, 'seite');
    assert.match(sourceHint(ad.quelle), /ganzen Seite/);
  }
});

test('marked text and structured data still go first on LinkedIn', () => {
  const selection = 'Nur dieser markierte Teil des Inserats mit genug Text. '.repeat(3).trim();
  const posting = JSON.stringify({ '@type': 'JobPosting', title: 'Data Engineer', description: '<p>Beschreibung aus den strukturierten Daten</p>' });

  assert.deepEqual([toAd(linkedin({ selection })).text, toAd(linkedin({ selection })).quelle], [selection, 'markiert']);
  assert.equal(toAd(linkedin({ structured: [posting] })).quelle, 'strukturiert');
});

test('other portals keep their page text, even with the same words', () => {
  const ad = toAd(linkedin({ url: 'https://karriere.example.ch/stelle/7', title: 'Data Engineer – Beispiel Daten AG' }));

  assert.equal(ad.text, SEARCH.trim());
  assert.equal(ad.quelle, 'seite');
});

test('a long page is cut quickly', () => {
  const huge = `${'Weitere Stelle\nFirma\n'.repeat(5000)}${SEARCH}`;
  const start = performance.now();

  assert.equal(toAd(linkedin({ text: huge })).text, SEARCH_AD);
  assert.ok(performance.now() - start < 500, `${performance.now() - start} ms`);
});
