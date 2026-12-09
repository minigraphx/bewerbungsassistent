// The language of the documents in the header of an application's page (#438, G12, UI/UX ruling of 23.11.2026):
// unterlagen-sprache.js on a stand-in DOM. «Ändern» opens the group in place, a button saves only `sprache`, closes
// the group, gives the focus back and announces; with a drafted letter the message stays with its two actions.
// Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDocument, elOf, press, settle } = require("./fake_dom.cjs");

globalThis.DotLine = require("../seiten/dot-line.js");
globalThis.UnterlagenSpracheLogik = require("../seiten/unterlagen-sprache-logik.js");
require("../seiten/unterlagen-sprache.js");
const Meldungen = require("../seiten/meldungen.js");

const state = (fields = {}) => ({ sprache: "de", gewaehlt: false, angebot: ["de", "fr", "en"], inserat: null,
  fehlende_angaben: [], anschreiben: "de", veraltet: false, ...fields });
const OPTIONS = { id: "muster-sa-analyste", sent: false, du: false, ownCv: false, ownLetter: false, approved: true,
  pdfs: false, ai: true };

function page(first, after = null, options = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const node = (tag, id, attributes = {}) => el(tag, { id, ...attributes });
  const parts = {
    line: node("p", "unterlagen-sprache", { hidden: true }), group: node("div", "unterlagen-sprache-gruppe", { hidden: true }),
    buttons: node("div", "unterlagen-sprache-knoepfe"), hint: node("div", "unterlagen-sprache-hinweis"),
    change: node("button", "unterlagen-sprache-aendern", { "aria-expanded": "false" }),
    settings: node("a", "unterlagen-sprache-einstellungen"), announce: node("p", "unterlagen-sprache-ansage"),
    cvHint: node("p", "cv-sprache-hinweis"),
  };
  parts.line.append(node("span", "unterlagen-sprache-zeile"), parts.change, parts.settings);
  parts.group.append(parts.buttons, parts.hint);
  const top = node("p", "status-oben");
  doc.body.append(parts.line, parts.group, parts.announce, parts.cvHint, top);
  const calls = { sent: [], draft: 0, edit: 0, failed: [] };
  const widget = globalThis.UnterlagenSprache.connect({
    el, parts,
    senden: async (route, body) => { calls.sent.push([route, body]); return {}; },
    reload: async () => { widget.show({ unterlagen_sprache: after }, { ...OPTIONS, approved: false }); return after; },
    message: (text, aktionen) => Meldungen.zeige(top, text, "hinweis", { aktionen }),
    draft: () => { calls.draft += 1; }, edit: () => { calls.edit += 1; },
    failed: error => calls.failed.push(error.message),
  });
  widget.show({ unterlagen_sprache: first }, { ...OPTIONS, ...options });
  return { doc, parts, top, calls, widget };
}

const pressed = parts => parts.buttons.children.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent);

test("the line shows the suggestion with «Ändern», the group stays closed", () => {
  const { parts } = page(state({ sprache: "fr", inserat: "fr" }));
  assert.equal(parts.line.hidden, false);
  assert.equal(parts.line.textContent.startsWith("Unterlagen auf Französisch, wie das Inserat"), true);
  assert.equal(parts.change.hidden, false);
  assert.equal(parts.settings.hidden, true);
  assert.equal(parts.group.hidden, true);
});

test("«Ändern» opens the group with the current language pressed and focused", () => {
  const { doc, parts } = page(state());
  parts.change.click();
  assert.equal(parts.group.hidden, false);
  assert.equal(parts.change.getAttribute("aria-expanded"), "true");
  assert.deepEqual(parts.buttons.children.map(b => b.textContent), ["Deutsch", "Französisch", "Englisch"]);
  assert.deepEqual(pressed(parts), ["Deutsch"]);
  assert.equal(doc.activeElement, parts.buttons.children[0]);
});

test("Esc closes the group and gives the focus back to «Ändern»", () => {
  const { doc, parts } = page(state());
  parts.change.click();
  press(parts.group, "Escape");
  assert.equal(parts.group.hidden, true);
  assert.equal(doc.activeElement, parts.change);
});

test("a click saves only the language, closes, focuses «Ändern», announces and leaves the letter message", async () => {
  const { doc, parts, top, calls } = page(state(), state({ sprache: "fr", gewaehlt: true, anschreiben: "fr" }));
  parts.change.click();
  parts.buttons.children[1].click();
  await settle();
  assert.deepEqual(calls.sent, [["/api/bewerbung", { id: "muster-sa-analyste", sprache: "fr" }]]);
  assert.equal(parts.group.hidden, true);
  assert.equal(doc.activeElement, parts.change);
  assert.equal(parts.announce.textContent, "Unterlagen jetzt auf Französisch.");
  assert.equal(parts.line.textContent.startsWith("Unterlagen auf Französisch"), true);
  assert.equal(top.querySelector(".status__text").textContent,
    "Das Anschreiben ist noch auf Deutsch. Mit dem Wechsel ist die Freigabe aufgehoben.");
  const actions = top.querySelectorAll(".status__action");
  assert.deepEqual(actions.map(b => b.textContent), ["Auf Französisch neu entwerfen", "Selbst ändern"]);
  actions[1].click();
  assert.equal(calls.edit, 1);
  assert.equal(top.textContent, "");
});

test("the message stays until an action is used", async () => {
  const { parts, top, calls } = page(state(), state({ sprache: "en", gewaehlt: true }));
  parts.change.click();
  parts.buttons.children[2].click();
  await settle();
  assert.equal(top.classList.contains("status--closable"), true);
  top.querySelectorAll(".status__action")[0].click();
  assert.equal(calls.draft, 1);
});

test("the same language again only closes the group", async () => {
  const { doc, parts, calls } = page(state());
  parts.change.click();
  parts.buttons.children[0].click();
  await settle();
  assert.deepEqual(calls.sent, []);
  assert.equal(parts.group.hidden, true);
  assert.equal(doc.activeElement, parts.change);
});

test("after sending the line stays without «Ändern»", () => {
  const { parts } = page(state({ sprache: "fr", gewaehlt: true }), null, { sent: true });
  assert.equal(parts.line.hidden, false);
  assert.equal(parts.line.textContent.startsWith("Unterlagen auf Französisch"), true);
  assert.equal(parts.change.hidden, true);
});

test("one application language and an ad in another: the link to the settings, no «Ändern»", () => {
  const { parts } = page(state({ angebot: ["de"], inserat: "fr" }));
  assert.equal(parts.line.textContent.startsWith("Unterlagen auf Deutsch"), true);
  assert.equal(parts.change.hidden, true);
  assert.equal(parts.settings.hidden, false);
});

test("one application language without a different ad: no line at all", () => {
  const { parts } = page(state({ angebot: ["de"] }));
  assert.equal(parts.line.hidden, true);
});

test("data not in the language yet shows in the group and in the CV step", () => {
  const { parts } = page(state({ sprache: "en", fehlende_angaben: ["en"] }));
  assert.match(parts.cvHint.textContent, /^Ihre Angaben gibt es noch nicht auf Englisch\./);
  assert.equal(parts.cvHint.hidden, false);
  assert.match(parts.hint.textContent, /Ihre Angaben gibt es noch nicht auf Englisch\./);
  assert.equal(parts.cvHint.querySelector("a").getAttribute("href"), "/angaben");
});

test("a failed save says so and changes nothing", async () => {
  const { parts, calls } = page(state());
  calls.sent = null;  // senden pushes into it and throws
  parts.change.click();
  parts.buttons.children[1].click();
  await settle();
  assert.equal(calls.failed.length, 1);
  assert.deepEqual(pressed(parts), ["Deutsch"]);
});

test("on the page it draws after each answer of /api/bewerbung and writes the message to the top line", async () => {
  const doc = createDocument();
  const el = elOf(doc);
  const ids = ["unterlagen-sprache", "unterlagen-sprache-gruppe", "unterlagen-sprache-knoepfe", "unterlagen-sprache-hinweis",
    "unterlagen-sprache-aendern", "unterlagen-sprache-einstellungen", "unterlagen-sprache-ansage", "cv-sprache-hinweis",
    "status-oben", "ki-entwerfen", "anschreiben-aendern"];
  const made = Object.fromEntries(ids.map(id => [id, el(id.endsWith("aendern") || id === "ki-entwerfen" ? "button" : "div", { id })]));
  made["unterlagen-sprache"].append(el("span", { id: "unterlagen-sprache-zeile" }));
  doc.body.append(...Object.values(made));
  globalThis.LoeschenLogik = require("../seiten/loeschen-logik.js");
  const answer = (language, letter) => ({ bewerbung: { id: "muster-sa-analyste", firma: "Muster SA", stelle: "Analyste",
    status: "Bewerben" }, pdfs: { lebenslauf: true }, eigenes_anschreiben: false, anschreiben_freigabe: { freigegeben: false },
    unterlagen_sprache: state({ sprache: language, gewaehlt: language !== "de", anschreiben: letter }) });
  let drafted = 0;
  made["ki-entwerfen"].addEventListener("click", () => { drafted += 1; });
  const opened = [];
  globalThis.Meldungen = Meldungen;
  globalThis.UnterlagenSprache.attach({ document: doc, el, senden: async () => ({}), go: id => opened.push(id),
    du: () => false, ai: () => true, failed: () => assert.fail("no failure expected"),
    reload: async () => doc.dispatchEvent({ type: "bewerbung-geladen", detail: answer("en", "en") }) });
  doc.dispatchEvent({ type: "bewerbung-geladen", detail: answer("de", "de") });

  assert.equal(made["unterlagen-sprache-gruppe"].getAttribute("aria-label"), "Sprache der Unterlagen");
  assert.equal(made["unterlagen-sprache"].textContent.startsWith("Unterlagen auf Deutsch"), true);
  made["unterlagen-sprache-aendern"].click();
  made["unterlagen-sprache-knoepfe"].children[2].click();
  await settle();
  assert.equal(made["unterlagen-sprache"].textContent.startsWith("Unterlagen auf Englisch"), true);
  assert.equal(made["status-oben"].querySelector(".status__text").textContent,
    "Das Anschreiben ist noch auf Deutsch. Mit «Unterlagen erstellen» entstehen Lebenslauf und Anschreiben auf Englisch.");
  made["status-oben"].querySelectorAll(".status__action")[0].click();
  assert.deepEqual([opened, drafted], [["s-anschreiben"], 1]);
});

test("the same answer again, as the page looks every few seconds, keeps the buttons and the focus", () => {
  const { doc, parts, widget } = page(state());
  parts.change.click();
  const focused = doc.activeElement;
  widget.show({ unterlagen_sprache: state() }, OPTIONS);
  assert.equal(parts.buttons.children[0], focused);
  assert.equal(doc.activeElement, focused);
  assert.equal(parts.group.hidden, false);
});

test("on the page «Ändern» is described by the language line for screen readers", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "seiten", "bewerbung.html"), "utf8");
  const button = html.match(/<button[^>]*id="unterlagen-sprache-aendern"[^>]*>/)[0];
  assert.match(button, /aria-describedby="unterlagen-sprache-zeile"/);
  assert.match(html, /id="unterlagen-sprache-zeile"/);
});
