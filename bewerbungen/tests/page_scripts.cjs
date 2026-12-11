// A page of the app with all its own scripts, for page_layout.cjs: the scripts in the order the page loads them, the
// catalog of a language as /uebersetzung.js hands it over, and data safe to put into the test's inline script.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";

const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));

/** The sources of the scripts `page` loads, in its order. */
const pageScripts = (page) => [...fs.readFileSync(path.join(SEITEN, page), "utf8").matchAll(/<script src="\/([^"]+)"><\/script>/g)]
  .map((found) => fs.readFileSync(path.join(SEITEN, found[1]), "utf8"));

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) saetze[key.slice(SET_PREFIX.length)] = entry[language];
    else texte[key] = entry[language];
  }
  return { sprache: language, texte, saetze };
}

/** A plain text of the catalog in one language; German is the key. */
const word = (german, language) => (language === "de" ? german : entries[german][language]);

/** JSON for the test's inline script: a «</script>» inside a text must not end that script. */
const inline = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * Runs first in the page: its language, fetch answered from `answers` by path (404 for the rest), postMessage kept
 * from leaving (the extension answers only as the test says), the extension mark if `extension`, then the page's
 * scripts. `asked` holds what the page sent the extension.
 */
// lessMotion: the person asked for less motion. A test that measures where a scroll ends needs it: this headless
// Chrome runs on virtual time and draws no frames, so a smooth scroll never moves the page (#600).
const startPage = (page, { language, answers, extension = false, search = "", lessMotion = false }) => `
  ${search ? `history.replaceState(null, "", ${inline(search)});` : ""}
  if (${lessMotion}) {
    const pageMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => query === "(prefers-reduced-motion: reduce)"
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} } : pageMatchMedia(query);
  }
  document.documentElement.lang = ${inline(language)};
  if (${inline(language)} !== "de") window.Uebersetzung = ${inline(catalogFor(language))};
  const answers = ${inline(answers)};
  window.fetch = async (input) => {
    const answer = answers[new URL(String(input), "http://app.invalid/").pathname];
    return new Response(JSON.stringify(answer || { fehler: "Erfunden: nicht da" }), { status: answer ? 200 : 404,
      headers: { "Content-Type": "application/json" } });
  };
  const asked = [];
  window.postMessage = (message) => { asked.push(message); };
  if (${extension}) document.documentElement.dataset.bewerbungsbegleiterErweiterung = "1";
  for (const source of ${inline(pageScripts(page))}) {
    const node = document.createElement("script");
    node.textContent = source;
    document.body.append(node);
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const answer = async (frage, antwort) => {
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: location.origin,
      data: { quelle: "bewerbungsbegleiter-erweiterung", art: "antwort", frage, antwort } }));
    await wait(300);
  };
  const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const said = (node) => node.querySelector(".status__text")?.textContent.trim() ?? node.textContent.trim();
  const inLiveRegion = (node) => Boolean(node.parentElement.closest('[role="status"], [role="alert"], [role="log"], [aria-live]'));`;

module.exports = { pageScripts, catalogFor, word, inline, startPage };
