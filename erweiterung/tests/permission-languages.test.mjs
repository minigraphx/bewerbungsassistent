// The page that asks for access to all pages, in the app's language (#96); German word for word as before.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { permissionText } from '../lib/permission-text.js';
import { germanIn, textsOf } from './german-words.mjs';

const SETS = ['stelle-sie', 'stelle-du', 'lehrstelle-du'];
const html = readFileSync(new URL('../erlauben.html', import.meta.url), 'utf8');

test('de: the page keeps its words, also without a language', () => {
  for (const set of SETS) {
    for (const purpose of ['formulare', 'suche']) assert.deepEqual(permissionText(purpose, set, 'de'), permissionText(purpose, set));
  }
  const words = permissionText('suche', 'stelle-du', 'de');
  assert.equal(words.text, 'Du hast in den Erweiterten Einstellungen Karriereseiten hinzugefügt. Damit die Erweiterung dort Stellen finden kann, braucht sie deine Erlaubnis. Der Browser fragt dafür nach allen Seiten; genutzt werden nur deine.');
  assert.equal(words.does[0], 'Stellenanzeigen auf deinen Seiten lesen, wenn du die Suche startest');
  const page = permissionText('formulare', 'stelle-sie', 'de').page;
  for (const text of [page.title, page.doesTitle, page.neverTitle, page.allow, page.refuse]) assert.ok(html.includes(text), text);
  assert.equal(page.allowedSearch, 'Erlaubt. Die weiteren Seiten kommen bei der nächsten Suche dazu.');
  assert.equal(page.failed('x'), 'Das hat nicht geklappt: x');
});

for (const language of ['fr', 'en']) {
  test(`${language}: the page has no German word`, () => {
    for (const set of SETS) {
      for (const purpose of ['formulare', 'suche']) {
        const words = permissionText(purpose, set, language);
        for (const text of textsOf({ ...words, failed: words.page.failed('…') })) assert.deepEqual(germanIn(text, language), [], text);
      }
    }
  });
}

test('fr: vous with Sie, tu with du, and the apprenticeship words only for an apprenticeship', () => {
  assert.match(permissionText('formulare', 'stelle-sie', 'fr').text, /votre autorisation/);
  assert.match(permissionText('formulare', 'stelle-du', 'fr').text, /ton autorisation/);
  assert.match(permissionText('suche', 'lehrstelle-du', 'fr').text, /places d'apprentissage/);
  assert.match(permissionText('suche', 'stelle-du', 'fr').text, /trouver des postes/);
  assert.equal(permissionText('formulare', 'stelle-sie', 'fr').page.allow, "Donner l'autorisation");
  assert.equal(permissionText('suche', 'stelle-sie', 'fr').foot,
    "Ensuite, le navigateur la demande encore une fois lui-même. Si vous retirez votre clé API personnelle, l'extension rend l'autorisation.");
  assert.equal(permissionText('suche', 'stelle-du', 'fr').does[1], 'remplir des formulaires de candidature quand tu le demandes');
  assert.match(permissionText('formulare', 'lehrstelle-du', 'fr').text, /a besoin, une seule fois, de ton autorisation/);
});

test('en: apprenticeships only for an apprenticeship', () => {
  assert.match(permissionText('suche', 'lehrstelle-du', 'en').text, /apprenticeships/);
  assert.match(permissionText('suche', 'stelle-sie', 'en').text, /find jobs there/);
  assert.equal(permissionText('formulare', 'stelle-sie', 'en').question, 'May the extension fill in application forms?');
  assert.equal(permissionText('suche', 'stelle-sie', 'en').foot,
    'The browser then asks once more on its own. If you remove your personal API key, the extension gives the permission back.');
  assert.equal(permissionText('formulare', 'stelle-sie', 'en').does[0], 'fill in forms in tabs you open from the app with “Open the form”');
});

test('the page takes its words and its language from the script', () => {
  const script = readFileSync(new URL('../erlauben.js', import.meta.url), 'utf8');
  assert.match(script, /documentElement\.lang/);
  assert.match(script, /'sprache'/);
  for (const id of ['tut-h', 'nie-h', 'erlauben', 'ablehnen']) assert.ok(html.includes(`id="${id}"`), id);
});
