// Meine Angaben as build_template.py builds it, in one sandbox with a stand-in for the app (#432): for the tests of
// the page around the form. Invented data only.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeNode, findAll } = require("./fake_dom.cjs");
const { catalogFor } = require("./catalog_for.cjs");

const SRC = path.join(__dirname, "..", "src");
const SEITEN = path.join(__dirname, "..", "..", "bewerbungen", "seiten");
const FORM = fs.readFileSync(path.join(__dirname, "..", "form.json"), "utf8");
const SHARED = ["words.js", "validate.js", "model.js", "presets.js", "steps.js", "dom.js", "documents.js", "zip.js",
  "uploadstore.js", "uploads.js"];
const APP = ["kindguess.js", "droparea.js", "appuploads.js", "appestimate.js", "prefill.js", "replacechoice.js"];
const PAGE_SCRIPTS = ["texte.js", "dateien-logik.js", "treffer-logik.js"];

/** A node that takes plain strings among its children, as the DOM does (app.js gives replaceChildren text too). */
class PageNode extends FakeNode {
  append(...nodes) { super.append(...nodes.map(PageNode.text)); }
  replaceChildren(...nodes) { super.replaceChildren(...nodes.map(PageNode.text)); }
  static text(node) { return typeof node === "string" ? { textContent: node } : node; }
}

const byTag = (node, tag) => findAll(node, (n) => n.tagName === tag);
const texts = (node, tag) => byTag(node, tag).map((n) => n.textContent);
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

/**
 * The page in one sandbox, as build_template.py inlines it; `language` sets the catalog before the scripts run, as
 * /uebersetzung.js does. Without a backend it is the file for sharing, which loads no script of the app.
 */
async function openPage({ language = null, backend = null } = {}) {
  const fixed = Object.fromEntries(["main", "steps", "autosave"].map((id) => [id, Object.assign(new PageNode("div"), { id })]));
  fixed.main.querySelectorAll = () => [];
  fixed.main.querySelector = () => null;
  const definition = Object.assign(new PageNode("script"), { text: FORM });
  const document = {
    createElement: (tag) => new PageNode(tag),
    createTextNode: (text) => ({ textContent: text }),
    getElementById: (id) => (id === "form-definition" ? definition : fixed[id]
      ?? [fixed.main, fixed.steps].flatMap((root) => findAll(root, (n) => n.id === id))[0] ?? null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    body: { append() {} },
    activeElement: null,
  };
  const page = vm.createContext({
    document, console, URLSearchParams, TextEncoder, TextDecoder, setImmediate,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { hash: "", pathname: "/angaben", search: "" }, history: { replaceState() {} },
    addEventListener() {}, setTimeout: () => 0, clearTimeout() {}, scrollTo() {},
    ...(backend ? { createAppBackend: backend } : {}),
  });
  page.window = page;
  const run = (folder, name) => vm.runInContext(fs.readFileSync(path.join(folder, name), "utf8"), page, { filename: name });
  if (backend) PAGE_SCRIPTS.forEach((name) => run(SEITEN, name));
  SHARED.forEach((name) => run(SRC, name));
  if (backend) APP.forEach((name) => run(SRC, name));
  if (language) page.Texte.setzeSprache(language, catalogFor(language));
  run(SRC, "app.js");
  await settle();
  const at = (step) => { vm.runInContext(`goTo(${step})`, page); return fixed.main; };
  return { page, main: fixed.main, nav: fixed.steps, at, eval: (code) => vm.runInContext(code, page) };
}

module.exports = { PageNode, openPage, settle, byTag, texts };
