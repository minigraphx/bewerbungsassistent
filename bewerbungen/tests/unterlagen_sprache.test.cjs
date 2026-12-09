// The words of the language of the documents (#438, G12, UI/UX ruling of 23.11.2026), without a DOM: the line in the
// header for one or several application languages, the group's buttons and hint, and the message after a change.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../seiten/unterlagen-sprache-logik.js");
const Texte = require("../seiten/texte.js");

const state = (fields = {}) => ({ sprache: "de", gewaehlt: false, angebot: ["de", "fr"], inserat: null,
  fehlende_angaben: [], anschreiben: null, veraltet: false, ...fields });
const plain = row => row.map(part => (typeof part === "object" ? `[${part.text}](${part.href})` : part)).join("");

test.afterEach(() => Texte.setzeSprache("de"));

test("one application language and an ad in it: no line", () => {
  assert.equal(L.line(state({ angebot: ["de"] })), null);
  assert.equal(L.line(state({ angebot: ["de"], inserat: "de" })), null);
});

test("one application language and an ad in another: the line with the link to the settings, no «Ändern»", () => {
  assert.deepEqual(L.line(state({ angebot: ["de"], inserat: "fr" })),
    { teile: ["Unterlagen auf Deutsch", "Inserat auf Französisch"], aendern: false, einstellungen: true });
});

test("the suggestion from the ad says so", () => {
  assert.deepEqual(L.line(state({ sprache: "fr", inserat: "fr" })),
    { teile: ["Unterlagen auf Französisch, wie das Inserat"], aendern: true, einstellungen: false });
});

test("a chosen language or an ad not recognised: only the language", () => {
  assert.deepEqual(L.line(state({ sprache: "fr", inserat: "fr", gewaehlt: true })).teile, ["Unterlagen auf Französisch"]);
  assert.deepEqual(L.line(state()).teile, ["Unterlagen auf Deutsch"]);
});

test("an ad in a language not offered is named beside the documents", () => {
  assert.deepEqual(L.line(state({ inserat: "it" })).teile, ["Unterlagen auf Deutsch", "Inserat auf Italienisch"]);
});

test("after sending the line stays without «Ändern»", () => {
  const shown = L.line(state({ sprache: "fr", gewaehlt: true }), true);
  assert.deepEqual([shown.teile, shown.aendern], [["Unterlagen auf Französisch"], false]);
});

test("the buttons come in the order Deutsch, Französisch, Englisch with the current one pressed", () => {
  assert.deepEqual(L.buttons(state({ angebot: ["en", "fr", "de"], sprache: "fr" })), [
    { code: "de", name: "Deutsch", gewaehlt: false }, { code: "fr", name: "Französisch", gewaehlt: true },
    { code: "en", name: "Englisch", gewaehlt: false }]);
});

test("the group hint says what the choice is for", () => {
  assert.deepEqual(L.groupHint(state(), false).map(plain),
    ["Gilt für Lebenslauf und Anschreiben dieser Bewerbung. Die KI entwirft das Anschreiben in dieser Sprache."]);
});

test("an ad language not offered adds where to change the application languages, in Sie and du", () => {
  assert.equal(plain(L.groupHint(state({ inserat: "it" }), false)[1]),
    "Italienisch ist keine Ihrer Bewerbungssprachen. Sie ändern sie unter [Einstellungen](/einstellungen#sprache).");
  assert.equal(plain(L.groupHint(state({ inserat: "it" }), true)[1]),
    "Italienisch ist keine deiner Bewerbungssprachen. Du änderst sie unter [Einstellungen](/einstellungen#sprache).");
});

test("data not in the language yet: the line with the link to Meine Angaben, in the group and on its own", () => {
  const s = state({ sprache: "fr", fehlende_angaben: ["fr"] });
  const sie = "Ihre Angaben gibt es noch nicht auf Französisch. Überschriften und Datum stehen auf Französisch, Ihre Texte bleiben, wie sie sind. [Meine Angaben](/angaben)";
  assert.equal(plain(L.dataHint(s, false)), sie);
  assert.equal(plain(L.groupHint(s, false).at(-1)), sie);
  assert.match(plain(L.dataHint(s, true)), /^Deine Angaben .* deine Texte bleiben/);
  assert.equal(L.dataHint(state({ fehlende_angaben: ["fr"] }), false), null);
});

test("the announcement after a choice", () => {
  assert.equal(L.announcement("en"), "Unterlagen jetzt auf Englisch.");
});

test("in French the names stay capitalised on the buttons and small inside a sentence", () => {
  Texte.setzeSprache("fr", { sprache: "fr", texte: { "Deutsch": "Allemand", "Unterlagen auf {sprache}": "Documents en {sprache}" } });
  assert.equal(L.buttons(state())[0].name, "Allemand");
  assert.deepEqual(L.line(state()).teile, ["Documents en allemand"]);
});

const page = (fields = {}) => ({ ownLetter: false, approved: false, pdfs: false, ai: true, ...fields });

test("a change with a drafted letter offers to draft anew or to change it oneself", () => {
  const shown = L.afterChange(state({ anschreiben: "de" }), state({ sprache: "fr", anschreiben: "fr" }), page());
  assert.equal(shown.text, "Das Anschreiben ist noch auf Deutsch.");
  assert.deepEqual(shown.aktionen, [{ art: "entwerfen", text: "Auf Französisch neu entwerfen" },
    { art: "aendern", text: "Selbst ändern" }]);
});

test("without the AI only «Selbst ändern»", () => {
  const shown = L.afterChange(state({ anschreiben: "de" }), state({ sprache: "fr" }), page({ ai: false }));
  assert.deepEqual(shown.aktionen.map(a => a.art), ["aendern"]);
});

test("an approved letter and built PDFs say what the change means", () => {
  const shown = L.afterChange(state({ anschreiben: "de" }), state({ sprache: "en" }), page({ approved: true, pdfs: true }));
  assert.equal(shown.text, "Das Anschreiben ist noch auf Deutsch. Die Freigabe ist damit aufgehoben. "
    + "Mit «Unterlagen erstellen» entstehen Lebenslauf und Anschreiben auf Englisch.");
});

test("the person's own letter stays; the language counts for the CV", () => {
  const shown = L.afterChange(state(), state({ sprache: "fr" }), page({ ownLetter: true }));
  assert.deepEqual(shown, { text: "Das eigene Anschreiben bleibt, wie es ist. Die Sprache gilt für den Lebenslauf.", aktionen: [] });
});

test("without a letter: only the rebuild with PDFs, else nothing", () => {
  assert.equal(L.afterChange(state(), state({ sprache: "fr" }), page()), null);
  assert.deepEqual(L.afterChange(state(), state({ sprache: "fr" }), page({ pdfs: true })),
    { text: "Mit «Unterlagen erstellen» entstehen Lebenslauf und Anschreiben auf Französisch.", aktionen: [] });
  assert.equal(L.afterChange(state(), state(), page({ pdfs: true })), null);
});
