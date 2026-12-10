// Meine Angaben: emptying the German and the English of a value deletes its French too (#563, follow-up to #440).
// While the field has focus the French stays, so clearing a field to retype it loses nothing; once the person leaves
// the field, or saves, the value is gone, and cv.yaml no longer holds it as { fr }. A value the person did not touch
// keeps its French as it came (#440). All data is invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const model = require("../src/model.js");
const { fieldRules, validateBundle } = require("../src/validate.js");
const { findAll, loadScripts } = require("./fake_dom.cjs");

const form = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "form.json"), "utf8"));
const NOW = new Date("2026-12-10T10:00:00Z");
const page = loadScripts(["validate.js", "model.js", "dom.js"]);
const section = (id) => form.sections.find((s) => s.id === id);
const field = (sectionId, id) => section(sectionId).fields.find((f) => f.id === id);
const plain = (value) => JSON.parse(JSON.stringify(value));
const byClass = (node, name) => findAll(node, (n) => String(n.className || "").split(" ").includes(name));
const inputsOf = (node) => findAll(node, (n) => n.tagName === "input" || n.tagName === "textarea");

const POSITION = { de: "Entwicklerin", en: "Developer", fr: "Développeuse" };

function view(sectionId, id, value, changes) {
  const rules = fieldRules(form, section(sectionId), field(sectionId, id));
  return page.fieldView(rules, {
    track: "job", value, path: `${sectionId}.0.${id}`, onChange: (v) => changes.push(plain(v)), onBlur: () => {},
  });
}

const type = (input, value) => input.oninput({ target: { value } });
const leave = (input, to = null) => input.onblur({ target: input, relatedTarget: to });
const hasFrench = (value) => JSON.stringify(value).includes("\"fr\"");

test("a text keeps its French while it is cleared and retyped, and loses it when the person leaves it empty", () => {
  const changes = [];
  const shown = view("work", "position", POSITION, changes);
  const [german, english] = inputsOf(shown);

  type(german, "");
  type(english, "");
  assert.deepEqual(changes.at(-1), { de: "", en: "", fr: "Développeuse" }, "still in the field: the French stays");
  leave(german, english);
  assert.ok(hasFrench(changes.at(-1)), "moving to the English of the same field keeps the French");
  type(english, "Senior developer");
  assert.deepEqual(changes.at(-1), { de: "", en: "Senior developer", fr: "Développeuse" });

  type(english, "");
  leave(english);
  assert.ok(!hasFrench(changes.at(-1)), "left empty: the French goes with it");
  type(german, "Projektleiterin");
  assert.equal(hasFrench(changes.at(-1)), false, "typing anew after leaving starts without the old French");
});

test("a text in German and French alone loses its French when its German is left empty", () => {
  const changes = [];
  const shown = view("person", "label", { de: "Entwicklerin", fr: "Développeuse" }, changes);
  const [german] = inputsOf(shown);

  type(german, "");
  assert.deepEqual(changes.at(-1), { de: "", fr: "Développeuse" });
  leave(german);
  assert.equal(hasFrench(changes.at(-1)), false);
});

test("a line of a list loses its French when both its languages are left empty", () => {
  const changes = [];
  const shown = view("interests", "interests", [{ de: "Wandern", en: "Hiking", fr: "Randonnée" }, "Lesen"], changes);
  const [german, english] = inputsOf(byClass(shown, "tagged-line")[0]);

  type(german, "");
  type(english, "");
  assert.ok(hasFrench(changes.at(-1)[0]), "still in the line: the French stays");
  leave(english);
  assert.equal(hasFrench(changes.at(-1)[0]), false);
  assert.equal(changes.at(-1)[1], "Lesen");
});

test("a highlight with tags loses its French when both its languages are left empty, and keeps its tags", () => {
  const changes = [];
  const line = { text: { de: "Schulungen", en: "Training", fr: "Formations" }, tags: ["bildung"] };
  const shown = view("work", "highlights", [line], changes);
  const [german, english] = inputsOf(byClass(shown, "tagged-line")[0]).slice(0, 2);

  type(german, "");
  type(english, "");
  leave(german);
  assert.equal(hasFrench(changes.at(-1)[0]), false);
  assert.deepEqual(changes.at(-1)[0].tags, ["bildung"]);
});

test("saving drops a text, a line and a highlight whose German and English are empty, French and all", () => {
  let state = model.fillFromCv(form, { track: "job", data: {} }, {
    person: { name: "Erika Beispiel", label: { de: "Entwicklerin", fr: "Développeuse" } },
    work: [{ position: POSITION, name: "Beispiel AG", startDate: "2022-06",
      highlights: [{ de: "Plattform", en: "Platform", fr: "Plateforme" }, "Wartung"] }],
    interests: { interests: [{ de: "Wandern", fr: "Randonnée" }, "Lesen"] },
  });
  state = model.setValue(state, ["person", "label"], { de: "", en: " ", fr: "Développeuse" });
  state = model.setValue(state, ["work", 0, "highlights"], [{ text: { de: " ", en: "", fr: "Plateforme" }, tags: [] }, "Wartung"]);
  state = model.setValue(state, ["interests", "interests"], [{ de: "", fr: "Randonnée" }, "Lesen"]);

  const saved = model.collectBundle(form, state, NOW).data;

  assert.equal(saved.person.name, "Erika Beispiel");
  assert.equal(saved.person.label, undefined);
  assert.deepEqual(saved.work[0].highlights, ["Wartung"]);
  assert.deepEqual(saved.interests.interests, ["Lesen"]);
  assert.deepEqual(saved.work[0].position, POSITION, "an untouched value keeps its French");
});

test("a value the person did not touch keeps its French alone", () => {
  const state = { track: "job", data: { person: { label: { fr: "Développeuse" } } } };
  assert.deepEqual(model.collectBundle(form, state, NOW).data.person.label, { fr: "Développeuse" });
});

test("the check while typing counts a value with only its French left as empty", () => {
  const state = model.fillFromCv(form, { track: "job", data: {} }, {
    work: [{ position: POSITION, name: "Beispiel AG", startDate: "2022-06" }] });
  const cleared = model.setValue(state, ["work", 0, "position"], { de: "", en: "", fr: "Développeuse" });

  const errors = validateBundle(form, model.draftBundle(form, cleared));
  assert.ok(errors.some((e) => e.path === "work.0.position" && e.code === "required"), JSON.stringify(errors));
});
