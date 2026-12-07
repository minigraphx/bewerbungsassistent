// The follow-up texts in English (#525, 0.4.0 design review S5): «Follow-up due …, if there's still no reply.» on the
// card and in the to-do, «Follow up with {firma} if there's still no reply» in Termine. No English follow-up text speaks
// of an «answer»; German and French stay word for word as they were.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CATALOG = path.join(__dirname, "..", "sprachen");
const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));

const SINCE = "Nachfragen ist seit {datum} fällig, falls noch keine Antwort da ist.";
const TODAY = "Nachfragen ist heute fällig, falls noch keine Antwort da ist.";
const DATES = "Nachfragen bei {firma}, falls keine Antwort da ist";
const FOLLOW_UP = /\bfollow(ing)?[- ]up\b/i;

/** Every English text of an entry: a plain string or the forms of a text set. */
const englishOf = (entry) => (typeof entry.en === "string" ? [entry.en] : Object.values(entry.en || {}));

test("en says when following up is due as the review worded it (#525)", () => {
  assert.equal(entries[SINCE].en, "Follow-up due since {datum}, if there's still no reply.");
  assert.equal(entries[TODAY].en, "Follow-up due today, if there's still no reply.");
  assert.equal(entries[DATES].en, "Follow up with {firma} if there's still no reply");
});

test("no English follow-up text speaks of an answer (#525)", () => {
  const followUps = Object.values(entries).flatMap(englishOf).filter((text) => FOLLOW_UP.test(text));
  assert.ok(followUps.length >= 3, "the follow-up texts are found");
  assert.deepEqual(followUps.filter((text) => /answer/i.test(text)), []);
});

test("de and fr of the follow-up texts stay as they were (#525)", () => {
  assert.deepEqual([SINCE, TODAY, DATES].filter((key) => !(key in entries)), [], "the German keys are unchanged");
  assert.equal(entries[SINCE].fr, "La relance est due depuis le {datum}, si aucune réponse n'est arrivée.");
  assert.equal(entries[TODAY].fr, "La relance est due aujourd'hui, si aucune réponse n'est arrivée.");
  assert.equal(entries[DATES].fr, "Relancer {firma} si aucune réponse n'est arrivée");
});
