// The entry of the extension in the Chrome and Edge stores in German, French and English (#96): the manifest names
// its name and description through _locales; the German stays word for word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { germanIn } from './german-words.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const MAX_DESCRIPTION = 132; // what the stores take
const manifest = read('manifest.json');
const messages = (language) => read(`_locales/${language}/messages.json`);

test('the manifest names its name and description through the language files, German first', () => {
  assert.equal(manifest.default_locale, 'de');
  assert.equal(manifest.name, '__MSG_appName__');
  assert.equal(manifest.description, '__MSG_appDesc__');
  assert.equal(manifest.action.default_title, '__MSG_appName__');
});

test('de: name and description word for word as before', () => {
  assert.equal(messages('de').appName.message, 'Bewerbungsbegleiter');
  assert.equal(messages('de').appDesc.message,
    'Sucht Stellen und Lehrstellen nach dem Suchprofil, prüft Inserate auf Klick und gibt sie an die App Bewerbungsbegleiter.');
});

test('fr and en: the description UI/UX chose, the French one at the limit of 132', () => {
  assert.equal(messages('fr').appDesc.message,
    "Cherche postes et places d'apprentissage selon le profil de recherche, évalue les annonces et les passe à l'app Bewerbungsbegleiter.");
  assert.equal(messages('fr').appDesc.message.length, MAX_DESCRIPTION);
  assert.equal(messages('en').appDesc.message,
    'Searches jobs and apprenticeships using the search profile, rates ads in one click and passes them to the Bewerbungsbegleiter app.');
});

for (const language of ['de', 'fr', 'en']) {
  test(`${language}: a name and a description the stores take`, () => {
    const { appName, appDesc } = messages(language);
    assert.ok(appName.message && appDesc.message);
    assert.ok(appDesc.message.length <= MAX_DESCRIPTION, `${appDesc.message.length} characters`);
    if (language !== 'de') {
      assert.deepEqual(germanIn(appName.message, language), []);
      assert.deepEqual(germanIn(appDesc.message, language), [], appDesc.message);
    }
  });
}
