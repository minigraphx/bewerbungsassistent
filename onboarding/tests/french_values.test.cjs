// Meine Angaben keeps the French of a value in several languages (#440, G12). Since #98 cv.yaml may hold
// { de, en, fr }; the page edits German and English, and whatever it does to them, fr goes out as it came in.
// All data is invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const model = require("../src/model.js");
const { fieldRules } = require("../src/validate.js");
const { findAll, loadScripts } = require("./fake_dom.cjs");

const form = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "form.json"), "utf8"));
const NOW = new Date("2026-12-09T10:00:00Z");
const page = loadScripts(["validate.js", "model.js", "dom.js"]);
const section = (id) => form.sections.find((s) => s.id === id);
const field = (sectionId, id) => section(sectionId).fields.find((f) => f.id === id);
const plain = (value) => JSON.parse(JSON.stringify(value));
const byTag = (node, tag) => findAll(node, (n) => n.tagName === tag);
const byClass = (node, name) => findAll(node, (n) => String(n.className || "").split(" ").includes(name));
const buttonNamed = (node, pattern) => byTag(node, "button").find((b) => pattern.test(b.getAttribute("aria-label") || b.textContent));
const inputsOf = (node) => findAll(node, (n) => n.tagName === "input" || n.tagName === "textarea");

const POSITION = { de: "Entwicklerin", en: "Developer", fr: "Développeuse" };
const LABEL = { de: "Entwicklerin", fr: "Développeuse" };

function view(sectionId, id, value, changes) {
  const rules = fieldRules(form, section(sectionId), field(sectionId, id));
  return page.fieldView(rules, {
    track: "job", value, path: `${sectionId}.0.${id}`, onChange: (v) => changes.push(plain(v)), onBlur: () => {},
  });
}

const type = (input, value) => input.oninput({ target: { value } });

test("a text in three languages shows German and English, and editing either keeps the French", () => {
  const changes = [];
  const shown = view("work", "position", POSITION, changes);
  const [german, english] = inputsOf(shown);
  assert.equal(inputsOf(shown).length, 2);
  assert.equal(german.value, "Entwicklerin");
  assert.equal(english.value, "Developer");

  type(german, "Senior-Entwicklerin");
  assert.deepEqual(changes.at(-1), { de: "Senior-Entwicklerin", en: "Developer", fr: "Développeuse" });
  type(english, "Senior developer");
  assert.deepEqual(changes.at(-1), { de: "Senior-Entwicklerin", en: "Senior developer", fr: "Développeuse" });
});

test("dropping the English of a text keeps the French; the German stays in one input", () => {
  const changes = [];
  const shown = view("work", "position", POSITION, changes);

  buttonNamed(shown, /Englisch entfernen/).click();
  assert.deepEqual(changes.at(-1), LABEL);
  const inputs = inputsOf(shown);
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].value, "Entwicklerin");
});

test("a text in German and French shows the German alone; typing and adding English keep the French", () => {
  const changes = [];
  const shown = view("person", "label", LABEL, changes);
  const [german] = inputsOf(shown);
  assert.equal(inputsOf(shown).length, 1);
  assert.equal(german.value, "Entwicklerin");

  type(german, "Senior-Entwicklerin");
  assert.deepEqual(changes.at(-1), { de: "Senior-Entwicklerin", fr: "Développeuse" });
  buttonNamed(shown, /Englisch ergänzen/).click();
  type(inputsOf(shown)[1], "Senior developer");
  assert.deepEqual(changes.at(-1), { de: "Senior-Entwicklerin", en: "Senior developer", fr: "Développeuse" });
});

test("a long text in three languages keeps the French when its English changes", () => {
  const changes = [];
  const summary = { de: "Zehn Jahre Praxis.", en: "Ten years of practice.", fr: "Dix ans de pratique." };
  const shown = view("summary", "summary", summary, changes);

  type(inputsOf(shown)[1], "Ten years of experience.");
  assert.deepEqual(changes.at(-1), { ...summary, en: "Ten years of experience." });
});

test("a highlight with tags in three languages keeps the French and its tags", () => {
  const changes = [];
  const line = { text: { de: "Schulungen", en: "Training", fr: "Formations" }, tags: ["bildung"] };
  const shown = view("work", "highlights", [line, { de: "Plattform", fr: "Plateforme" }], changes);
  const rows = byClass(shown, "tagged-line");

  type(byTag(rows[0], "input")[0], "Schulungen intern");
  assert.deepEqual(changes.at(-1)[0], { text: { de: "Schulungen intern", en: "Training", fr: "Formations" }, tags: ["bildung"] });
  type(byTag(rows[1], "input")[0], "Plattform für Daten");
  // an edited line goes out with its tags, as every line of highlights does
  assert.deepEqual(changes.at(-1)[1], { text: { de: "Plattform für Daten", fr: "Plateforme" }, tags: [] });
});

test("a keyword with a level and an interest in three languages keep the French", () => {
  const changes = [];
  const keyword = { text: { de: "Lohnwesen", en: "Payroll", fr: "Paie" }, level: "4" };
  const keywords = view("skills", "keywords", [keyword], changes);
  type(byTag(byClass(keywords, "tagged-line")[0], "input")[1], "Payroll accounting");
  assert.deepEqual(changes.at(-1), [{ text: { de: "Lohnwesen", en: "Payroll accounting", fr: "Paie" }, level: "4" }]);

  const interests = view("interests", "interests", [{ de: "Wandern", en: "Hiking", fr: "Randonnée" }], changes);
  buttonNamed(interests, /Englisch aus Zeile 1 entfernen/).click();
  assert.deepEqual(changes.at(-1), [{ de: "Wandern", fr: "Randonnée" }]);
  buttonNamed(interests, /Zeile 1 auf Englisch ergänzen/).click();
  assert.deepEqual(changes.at(-1), [{ de: "Wandern", en: "", fr: "Randonnée" }]);
});

test("the page opens on French values and sends them back as they came", () => {
  const cv = {
    person: { label: LABEL },
    work: [{ position: POSITION, name: "Beispiel AG", startDate: "2022-06",
      highlights: [{ de: "Plattform", en: "Platform", fr: "Plateforme" }] }],
    interests: { interests: [{ de: "Wandern", fr: "Randonnée" }] },
  };

  const state = model.fillFromCv(form, { track: "job", data: {} }, cv);
  const data = model.collectBundle(form, state, NOW).data;

  assert.deepEqual(data.person.label, LABEL);
  assert.deepEqual(data.work[0].position, POSITION);
  assert.deepEqual(data.work[0].highlights, cv.work[0].highlights);
  assert.deepEqual(data.interests, cv.interests);
});
