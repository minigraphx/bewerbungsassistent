// Every German text the scripts in a page and the service worker write for a bar, a note or an error message has its
// French and English (#96, verifier's reject): the test reads the sources, so a new German text without a translation
// fails here. A text with a value (a file name, a status code) needs an entry with a placeholder for it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { translatePage } from '../lib/page-text.js';
import { germanIn } from './german-words.mjs';

// Where such texts are written. The popup and the run lines of a search (lib/progress.js, lib/search.js and the like)
// belong to #547; form/bar.js gets its words with every bar.
const SOURCES = [
  'background.js', 'form/fields.js', 'form/filler.js', 'form/rav-fields.js', 'form/rav-filler.js', 'lib/apply.js', 'lib/app.js',
  'lib/code-pairing.js', 'lib/kununu.js', 'lib/link-pairing.js', 'lib/local-app.js', 'lib/missing-ads.js', 'lib/rav.js',
];

// The native host answers the extension itself when the app is not there (verifier's second reject); the app's own
// messages are in its language already (bewerbungen/server.py, ui_texts.uebersetze)
const PYTHON_SOURCES = ['../desktop/native_host.py'];

// German in these sources that is not a text for the person, each with the reason
const NOT_FOR_THE_PERSON = new Map([
  ['arbeitsbemühung gespeichert', 'a title Job-Room shows, matched to see that it saved'],
  ['noch offen', 'a result Job-Room shows, matched to fill its form'],
  ['Dieser Tab gehört nicht zum Eintragen im RAV.', 'only answered to the Job-Room script, which stops on it and shows nothing'],
  ['Nachricht zu gross', 'the host only logs it and ends; the extension sees a closed connection'],
  ['Nachricht muss ein Objekt sein', 'the host only logs it and ends; the extension sees a closed connection'],
  ['unbekannter Fehler', 'a failed ad load; the app keeps it in its log and words the reason itself (missing_ads._failed, #527)'],
]);

const SAMPLE = 'Q7'; // stands in for a value; no catalog text holds it
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;

/** The string literals of a source outside comments and log lines, each value of a template filled with SAMPLE. */
function literalsOf(code) {
  const lines = code.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && !/console\.(warn|info|log|error)/.test(line));
  const texts = [];
  for (const line of lines) {
    for (const found of line.replace(/\/\/ .*$/, '').matchAll(LITERAL)) {
      const text = found[1] ?? found[2] ?? found[3].replace(/\$\{[^}]*\}/g, SAMPLE);
      texts.push(text);
    }
  }
  return texts;
}

const PY_LITERAL = /"((?:[^"\\\n]|\\.)*)"/g;

/** The string literals of a Python source outside comments, docstrings and log lines, each {value} filled with SAMPLE. */
function pythonLiteralsOf(code) {
  const lines = code.split('\n').filter((line) => !/^\s*#/.test(line) && !line.includes('"""') && !/\blog\.\w+\(/.test(line));
  return lines.flatMap((line) => [...line.replace(/\s#\s.*$/, '').matchAll(PY_LITERAL)].map((found) => found[1].replace(/\{[^}]*\}/g, SAMPLE)));
}

// A text for the person has words with spaces between them; keys, paths and message names have none
const isGerman = (text) => /\p{L}{2,} \p{L}{2,}/u.test(text) && germanIn(text, 'en').length > 0;

test('every German text of a bar, a note or an error message has French and English', () => {
  const missing = [];
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const texts = [...SOURCES.map((path) => [path, literalsOf(read(path))]), ...PYTHON_SOURCES.map((path) => [path, pythonLiteralsOf(read(path))])];
  for (const [path, literals] of texts) {
    for (const text of literals.filter(isGerman)) {
      if (NOT_FOR_THE_PERSON.has(text)) continue;
      for (const language of ['fr', 'en']) {
        const said = translatePage(text, language);
        if (said === text) missing.push(`${path} (${language}): ${text}`);
        else assert.deepEqual(germanIn(said.replaceAll(SAMPLE, ''), language), [], said);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('the sweep reads the native host, and sees what it answers the extension', () => {
  const said = pythonLiteralsOf(readFileSync(new URL('../../desktop/native_host.py', import.meta.url), 'utf8'));
  for (const text of ['Die App antwortet nicht.', 'Die App antwortet mit Fehler Q7.', 'Antwort zu gross', 'Die Anfrage hat eine unbekannte Form.']) {
    assert.ok(said.includes(text), text);
  }
  assert.ok(!said.some((text) => text.startsWith('App für die Erweiterung')), 'a log line is not for the person');
});

test('the sweep sees a text with a value, as the verifier found it', () => {
  assert.notEqual(translatePage('„Z.zip“ passt nicht in dieses Feld.', 'fr'), '„Z.zip“ passt nicht in dieses Feld.');
  assert.equal(translatePage('Die App antwortet mit Fehler 500.', 'en'), 'The app answers with error 500.');
});
