// The du/Sie choice of Einrichtung in English (#473, G10, UI/UX ruling): English cannot show du or Sie, so the
// labels say what the choice does in German and French, and the hint for apprenticeships promises no informal tone.
// German and French stay as they were.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "sprachen", "einrichtung.json"), "utf8"));

const RULED = {
  "Wie soll die App Sie ansprechen?": "How should the app address you?",
  "Mit Sie (Vorgabe)": "Formal: “Sie” in German, “vous” in French (default)",
  "Mit du": "Informal: “du” in German, “tu” in French",
  "Bei Lehrstellen spricht die App mit du.":
    "For apprenticeships, the app's texts are addressed to the young person (“du” in German, “tu” in French).",
};

test("the English of the du/Sie choice is the ruled wording", () => {
  for (const [german, english] of Object.entries(RULED)) assert.equal(catalog[german].en, english, german);
});

test("the French of the du/Sie choice stays as it was", () => {
  assert.equal(catalog["Mit Sie (Vorgabe)"].fr, "Vous (par défaut)");
  assert.equal(catalog["Mit du"].fr, "Tu");
  assert.equal(catalog["Bei Lehrstellen spricht die App mit du."].fr, "Pour les places d'apprentissage, l'app tutoie.");
});

test("no English text of Einrichtung promises an informal tone", () => {
  const english = Object.values(catalog).map((entry) => entry.en).filter((text) => typeof text === "string");
  assert.deepEqual(english.filter((text) => /always informal/i.test(text)), []);
});
