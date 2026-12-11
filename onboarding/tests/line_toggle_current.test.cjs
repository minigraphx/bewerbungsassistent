// Meine Angaben: «− EN» on a line acts on the line as it is when clicked, not as it was drawn (#584, from #563).
// A line whose German and English the person emptied loses its French on leaving (#563); clicking «− EN» right after
// must not bring back the old German or the French, and a German typed since the line was drawn stays. Invented data.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { fieldRules } = require("../src/validate.js");
const { findAll, loadScripts } = require("./fake_dom.cjs");

const form = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "form.json"), "utf8"));
const page = loadScripts(["validate.js", "model.js", "dom.js"]);
const section = (id) => form.sections.find((s) => s.id === id);
const field = (sectionId, id) => section(sectionId).fields.find((f) => f.id === id);
const plain = (value) => JSON.parse(JSON.stringify(value));
const byClass = (node, name) => findAll(node, (n) => String(n.className || "").split(" ").includes(name));
const inputsOf = (node) => findAll(node, (n) => n.tagName === "input");

const LINE = { de: "Wandern", en: "Hiking", fr: "Randonnée" };

function firstLine(changes) {
  const rules = fieldRules(form, section("interests"), field("interests", "interests"));
  const shown = page.fieldView(rules, {
    track: "job", value: [LINE, "Lesen"], path: "interests.interests", onChange: (v) => changes.push(plain(v)), onBlur: () => {},
  });
  const line = byClass(shown, "tagged-line")[0];
  const [german, english] = inputsOf(line);
  return { german, english, toggle: byClass(line, "language-toggle")[0] };
}

const type = (input, value) => input.oninput({ target: { value } });

test("emptying a line and clicking «− EN» at once leaves it empty, without its French", () => {
  const changes = [];
  const { german, english, toggle } = firstLine(changes);

  type(german, "");
  type(english, "");
  english.onblur({ target: english, relatedTarget: toggle });
  toggle.onclick();

  assert.deepEqual(changes.at(-1), ["", "Lesen"]);
});

test("«− EN» on an emptied line drops the French even when the line was not left first", () => {
  const changes = [];
  const { german, english, toggle } = firstLine(changes);

  type(german, "");
  type(english, "");
  toggle.onclick();

  assert.deepEqual(changes.at(-1), ["", "Lesen"]);
});

test("«− EN» keeps the German typed since the line was drawn, and its French", () => {
  const changes = [];
  const { german, toggle } = firstLine(changes);

  type(german, "Bergwandern");
  toggle.onclick();

  assert.deepEqual(changes.at(-1), [{ de: "Bergwandern", fr: "Randonnée" }, "Lesen"]);
});
