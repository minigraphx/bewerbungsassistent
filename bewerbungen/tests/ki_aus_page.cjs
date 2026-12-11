// Runs a page's scripts on the stand-in DOM of fake_dom.cjs with a stand-in app, for the tests of pages without a
// switched-off AI feature (#599). Every GET and POST is recorded, so a test can say no request went out. Not a test
// file itself. Invented data only.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const AI_SCRIPTS = ["ki-verwenden-logik.js", "ki-funktion-aus-logik.js", "ki-funktion-aus.js"];

/**
 * scripts: the page's own scripts after the AI scripts; routes: path → answer (or function of the query) for GET;
 * ki: the answer to GET /api/ki/status; window: more globals of the page; ids: elements the page expects with a tag.
 */
async function runPage(scripts, { routes = {}, ki, satz = "stelle-sie", window: extra = {}, ids = {}, hash = "", search = "" } = {}) {
  const document = createDocument();
  for (const [id, tag] of Object.entries(ids)) {
    const element = document.createElement(tag);
    element.id = id;
    document.body.append(element);
  }
  const asked = [];
  const sent = [];
  const answer = (pfad, query) => {
    if (pfad === "/api/ki/status") return structuredClone(ki);
    if (!(pfad in routes)) throw new Error(`not in this test: ${pfad}`);
    const found = routes[pfad];
    return structuredClone(typeof found === "function" ? found(query) : found);
  };
  const window = {
    App: {
      holen: async (pfad, query) => { asked.push(pfad); return answer(pfad, query); },
      senden: async (pfad, body, query) => { sent.push(pfad); return answer(pfad, query); },
      el: elOf(document), status: (target, text = "") => { target.textContent = text; }, datum: String, beobachten() {},
      textsatz: async () => satz, url: (pfad, werte) => `${pfad}?${new URLSearchParams(werte)}`,
      bestaetigen: (button, frage, aktion) => button.addEventListener("click", aktion), kiEinrichten: async () => {},
    },
    Texte: require("../seiten/texte.js"),
    Meldungen: { zeige: (target, text) => { target.textContent = [text].flat().join(""); }, leere: target => target.replaceChildren() },
    addEventListener() {}, postMessage() {}, matchMedia: () => ({ matches: false }),
    ...extra,
  };
  const location = { origin: "http://127.0.0.1:1", hash, pathname: "/", search, href: "" };
  const context = vm.createContext({ window, document, location, URLSearchParams, console, history: { replaceState() {} },
    setTimeout: () => 0, clearTimeout() {}, CustomEvent: class { constructor(type) { this.type = type; } } });
  for (const file of [...AI_SCRIPTS, ...scripts]) vm.runInContext(fs.readFileSync(path.join(SEITEN, file), "utf8"), context);
  await settle();
  await settle();
  const $ = id => document.getElementById(id);
  return { document, window, $, asked, sent };
}

module.exports = { runPage };
