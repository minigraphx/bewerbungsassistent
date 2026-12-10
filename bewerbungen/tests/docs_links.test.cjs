// Links built by scripts open the docs in the app language (#580): the ways to the AI (ki-zugang.js) and the FAQ
// links of App.fragenLink. The map comes with the catalog (/uebersetzung.js, `links`); its content is tested in
// test_docs_links.py, so the map here is a stand-in with the same shape.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Texte = require("../seiten/texte.js");
const access = require("../seiten/ki-zugang.js");

const BASE = "https://github.com/minigraphx/bewerbungsassistent/blob/main/docs";
const KEY = `${BASE}/installation.md#eigener-api-schlüssel-freiwillig`;
const FAQ = `${BASE}/fragen.md#was-ersetzt-die-app`;
const LINKS = {
  fr: { [`${BASE}/eigenes-abo.md`]: `${BASE}/eigenes-abo.fr.md`, [KEY]: `${BASE}/installation.fr.md#votre-propre-clé-api-facultatif`,
        [FAQ]: `${BASE}/fragen.fr.md#que-remplace-lapp-` },
  en: { [`${BASE}/eigenes-abo.md`]: `${BASE}/eigenes-abo.en.md`, [KEY]: `${BASE}/installation.en.md#your-own-api-key-optional`,
        [FAQ]: `${BASE}/fragen.en.md#what-does-the-app-replace` },
};

function inLanguage(language, run) {
  Texte.setzeSprache(language, language === "de" ? null : { sprache: language, texte: {}, saetze: {}, links: LINKS[language] });
  try { return run(); } finally { Texte.setzeSprache(); }
}

/** App.fragenLink as app.js defines it, with a plain element builder. */
function fragenLink() {
  const source = fs.readFileSync(path.join(__dirname, "..", "seiten", "app.js"), "utf8");
  const url = /const FRAGEN_URL = ("[^"]+");/.exec(source)[1];
  const start = source.indexOf("  function fragenLink(");
  const end = source.indexOf("\n  }\n", start) + 4;
  const context = vm.createContext({ window: { Texte }, el: (tag, attrs, ...kids) => ({ tag, attrs, kids }) });
  return vm.runInContext(`const FRAGEN_URL = ${url};\n(${source.slice(start, end).trim()})`, context);
}

test("Texte.link maps a German doc address to the one of the app language, and leaves the rest", () => {
  inLanguage("fr", () => {
    assert.equal(Texte.link(KEY), LINKS.fr[KEY]);
    assert.equal(Texte.link("https://bewerbungsbegleiter.ch/hilfe.html#kontakt"), "https://bewerbungsbegleiter.ch/hilfe.html#kontakt");
    assert.equal(Texte.link("constructor"), "constructor");
  });
  inLanguage("de", () => assert.equal(Texte.link(KEY), KEY));
});

for (const language of ["fr", "en"]) {
  test(`the ways to the AI link the guide and the subscription page in ${language}`, () => {
    const [, abo, key] = inLanguage(language, () => access.options({ abo: true }));
    assert.equal(abo.link.href, `${BASE}/eigenes-abo.${language}.md`);
    assert.equal(key.link.href, LINKS[language][KEY]);
  });

  test(`a FAQ link opens the FAQ in ${language}`, () => {
    const link = inLanguage(language, () => fragenLink()("was-ersetzt-die-app", "Text"));
    assert.equal(link.attrs.href, LINKS[language][FAQ]);
  });
}

test("in German the links stay on the German docs", () => {
  const [, abo, key] = inLanguage("de", () => access.options({ abo: true }));
  assert.equal(abo.link.href, `${BASE}/eigenes-abo.md`);
  assert.equal(key.link.href, KEY);
  assert.equal(inLanguage("de", () => fragenLink()("was-ersetzt-die-app", "Text")).attrs.href, FAQ);
});
