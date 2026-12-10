// #494: the lines under Keywords the search takes for notes, below the term list on Suche einstellen, and the caption of
// a term from a free group. Words in German, French and English with the catalog as /uebersetzung.js hands it to the
// page; the lines are the person's text and stay as written. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const SuchlisteLogik = require("../seiten/suchliste-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const NBSP = String.fromCharCode(0xa0);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before «:» and inside « »

function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  for (const [key, entry] of Object.entries(entries)) if (!key.startsWith("texte:")) texts[key] = entry[language];
  return { sprache: language, texte: texts, saetze: {} };
}

function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = check => ({ de: check(), fr: inLanguage("fr", check), en: inLanguage("en", check) });

function loadLogic() {
  return require("../seiten/nicht-gesucht-logik.js");
}

test("the summary counts the lines, with one line in the singular, in every language", () => {
  const L = loadLogic();
  const shown = inAll(() => [L.titel(1), L.titel(3)]);
  assert.deepEqual(shown.de, ["1 Zeile unter Keywords sucht die App nicht", "3 Zeilen unter Keywords sucht die App nicht"]);
  assert.deepEqual(shown.fr, [fr("La recherche ignore 1 ligne sous «~Keywords~»"), fr("La recherche ignore 3 lignes sous «~Keywords~»")]);
  assert.deepEqual(shown.en, ["1 line under Keywords is not searched", "3 lines under Keywords are not searched"]);
});

test("the button and the message after it say what happened, one term in the singular", () => {
  const L = loadLogic();
  const shown = inAll(() => [L.knopf(), L.fertig(1), L.fertig(2)]);
  assert.deepEqual(shown.de, ["In die Kernliste übernehmen",
    "1 Begriff in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.",
    "2 Begriffe in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen."]);
  assert.deepEqual(shown.fr, ["Ajouter à la liste principale", "1 terme ajouté à la liste principale. La ligne reste comme note.",
    "2 termes ajoutés à la liste principale. La ligne reste comme note."]);
  assert.deepEqual(shown.en, ["Add to the core list", "1 term added to the core list. The line stays as a note.",
    "2 terms added to the core list. The line stays as a note."]);
});

test("a line stays as written up to 80 characters and is cut with «…» after that", () => {
  const L = loadLogic();
  const exact = `- später: ${"x".repeat(70)}`;
  assert.equal(exact.length, 80);
  assert.equal(L.kurz(exact), exact);
  const long = `- später: ${"Wort ".repeat(30)}`;
  assert.equal(L.kurz(long), `${long.slice(0, 80).trimEnd()}…`);
  assert.ok(L.kurz(long).length <= 81);
});

test("a long line is cut at its last word boundary within 80 characters, hard only without a space after character 40", () => {
  const L = loadLogic();
  const words = "- später: Projektleiter Digitalisierung, Teamleiter Informatik, Data Steward, Product Owner";
  assert.equal(L.kurz(words), "- später: Projektleiter Digitalisierung, Teamleiter Informatik, Data Steward,…");
  const oneWord = `- später: ${"Projektleiter-Digitalisierung-".repeat(4)}`;
  assert.equal(L.kurz(oneWord), `${oneWord.slice(0, 80)}…`);
});

test("the button names its line and the reason says when every term is searched already, in every language", () => {
  const L = loadLogic();
  const line = "- später: Data Steward";
  const shown = inAll(() => [L.knopfName(line), L.alleGesucht()]);
  assert.deepEqual(shown.de, ["In die Kernliste übernehmen: - später: Data Steward", "schon alle gesucht"]);
  assert.deepEqual(shown.fr, [fr("Ajouter à la liste principale~: - später: Data Steward"), "déjà tous recherchés"]);
  assert.deepEqual(shown.en, ["Add to the core list: - später: Data Steward", "all already searched"]);
  const long = "- später: Projektleiter Digitalisierung, Teamleiter Informatik, Data Steward, Product Owner";
  assert.equal(L.knopfName(long), `In die Kernliste übernehmen: ${L.kurz(long)}`);
});

test("a term from a free group names it before its portals and required words, in every language", () => {
  const shown = inAll(() => [SuchlisteLogik.zusatzTeile(undefined, [], "Ergänzend"),
    SuchlisteLogik.zusatzTeile(undefined, ["ICT"], "Ergänzend"), SuchlisteLogik.zusatzTeile(undefined, [], undefined)]);
  assert.deepEqual(shown.de, [["aus „Ergänzend“"], ["aus „Ergänzend“", "Pflichtbezug: ICT"], []]);
  assert.deepEqual(shown.fr, [[fr("de «~Ergänzend~»")], [fr("de «~Ergänzend~»"), fr("Mot requis~: ICT")], []]);
  assert.deepEqual(shown.en, [["from “Ergänzend”"], ["from “Ergänzend”", "Required word: ICT"], []]);
});

// The block on the page, with a small stand-in for the DOM

function element(tag = "div", attrs = {}, kinder = []) {
  const handlers = {};
  return {
    tag, attrs, kinder, textContent: "", hidden: false, disabled: false,
    addEventListener(type, handler) { handlers[type] = handler; },
    fire(type) { return handlers[type]({ preventDefault() {} }); },
    replaceChildren(...neu) { this.kinder = neu; },
    focus() { this.focused = true; },
  };
}
const el = (tag, attrs = {}, ...kinder) => element(tag, attrs || {}, kinder.flat().filter(k => k !== null && k !== undefined));
const nodes = node => (node && typeof node === "object" && node.kinder ? [node, ...node.kinder.flatMap(nodes)] : []);
const text = node => (node && typeof node === "object" ? (node.kinder.length ? node.kinder.map(text).join("") : node.textContent)
  : String(node ?? ""));

function page(answer) {
  const elements = new Map();
  const $ = id => elements.get(id) || elements.set(id, element("div", { id })).get(id);
  const sent = [];
  const said = [];
  const events = [];
  const app = { el, senden: async (route, body) => { sent.push({ route, body }); return answer(body); },
                status: (ziel, inhalt, stufe) => said.push({ ziel: ziel.attrs.id, text: inhalt, stufe }) };
  const window = { App: app, Texte: texte, NichtGesuchtLogik: loadLogic(), DotLine: require("../seiten/dot-line.js") };
  const document = { getElementById: $, dispatchEvent: event => events.push(event.type) };
  const context = { window, document, CustomEvent: class { constructor(type) { this.type = type; } } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(SEITEN, "nicht-gesucht.js"), "utf8"), context);
  return { $, sent, said, events, block: window.NichtGesucht };
}

const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };
const LINE = "- später: Data Engineer, Projektleiter Digitalisierung";

test("without such lines the block stays hidden", () => {
  const { $, block } = page(() => ({}));
  block.zeige([]);
  assert.equal($("nicht-gesucht").hidden, true);
});

test("each line shows as written with its reason and a button that adds its terms, then says so and reloads", async () => {
  const { $, sent, said, events, block } = page(() => ({ anzahl: 1 }));
  block.zeige([{ zeile: LINE, grund: "„später“ steht für eine Notiz", uebernehmbar: true, alle_gesucht: false }]);
  assert.equal($("nicht-gesucht").hidden, false);
  assert.equal($("nicht-gesucht-titel").textContent, "1 Zeile unter Keywords sucht die App nicht");
  const row = $("nicht-gesucht-liste").kinder[0];
  assert.equal(text(row.kinder[0]), LINE);
  assert.equal(text(row.kinder[1]), "„später“ steht für eine Notiz");
  const button = nodes(row).find(node => node.tag === "button");
  assert.equal(text(button), "In die Kernliste übernehmen");
  assert.equal(button.attrs["aria-describedby"], row.kinder[1].attrs.id);
  assert.ok(row.kinder[1].attrs.id);
  button.fire("click");
  await settle();
  assert.deepEqual(sent.map(({ route, body }) => ({ route, body: { ...body } })),
    [{ route: "/api/beruf/notiz-uebernehmen", body: { zeile: LINE } }]);
  assert.deepEqual(said, [{ ziel: "suchliste-status", text: "1 Begriff in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.",
    stufe: "ok" }]);
  assert.equal($("suchliste-status").focused, true);
  assert.deepEqual(events, ["suchprofil-geaendert"]);
});

test("a refusal shows in the message line of the list", async () => {
  const { said, block, $ } = page(() => { throw new Error("Die Suche hat schon 15 Begriffe, mehr gehen hier nicht."); });
  block.zeige([{ zeile: LINE, grund: "x", uebernehmbar: true }, { zeile: "- alt: Kursleiter", grund: "y", uebernehmbar: true }]);
  assert.equal($("nicht-gesucht-titel").textContent, "2 Zeilen unter Keywords sucht die App nicht");
  nodes($("nicht-gesucht-liste")).find(node => node.tag === "button").fire("click");
  await settle();
  assert.deepEqual(said.map(entry => [entry.text, entry.stufe]), [["Die Suche hat schon 15 Begriffe, mehr gehen hier nicht.", "fehler"]]);
});

// UI/UX ruling 6.12.2026: a button only where adopting adds a term, named after its line

const SENTENCES = "- Gedanke: lieber enger suchen. Erst nach dem Sommer";
const LATER = "- später: Projektleiter Digitalisierung, Data Steward";
const NOTE_REASON = "„später“ steht für eine Notiz";
const buttonsOf = row => nodes(row).filter(node => node.tag === "button");

test("a line with sentences or nothing to add has no button", () => {
  const { $, block } = page(() => ({}));
  block.zeige([{ zeile: SENTENCES, grund: "enthält Sätze", uebernehmbar: false, alle_gesucht: false },
    { zeile: "- alt: x, y", grund: "„alt“ steht für eine Notiz", uebernehmbar: false, alle_gesucht: false }]);
  const [sentences, invalid] = $("nicht-gesucht-liste").kinder;
  assert.deepEqual([buttonsOf(sentences).length, buttonsOf(invalid).length], [0, 0]);
  assert.equal(text(sentences.kinder[1]), "enthält Sätze");
});

test("every button has its own name that starts with the visible label and points to its reason", () => {
  const { $, block } = page(() => ({}));
  block.zeige([{ zeile: LINE, grund: NOTE_REASON, uebernehmbar: true }, { zeile: LATER, grund: NOTE_REASON, uebernehmbar: true },
    { zeile: "- alt: Kursleiter", grund: "„alt“ steht für eine Notiz", uebernehmbar: true }]);
  const rows = $("nicht-gesucht-liste").kinder;
  const names = rows.map(row => buttonsOf(row)[0].attrs["aria-label"]);
  assert.equal(new Set(names).size, 3);
  for (const [index, row] of rows.entries()) {
    const button = buttonsOf(row)[0];
    assert.ok(names[index].startsWith(text(button)), names[index]);
    assert.equal(names[index], `In die Kernliste übernehmen: ${text(row.kinder[0])}`);
    const reason = row.kinder.find(node => node.attrs.id === button.attrs["aria-describedby"]);
    assert.equal(text(reason), text(row.kinder[1]));
  }
});

test("after adopting, the redrawn line says all are searched, has no button, and the focus stays on the status", async () => {
  const { $, block } = page(() => ({ anzahl: 2 }));
  block.zeige([{ zeile: LATER, grund: NOTE_REASON, uebernehmbar: true, alle_gesucht: false }]);
  buttonsOf($("nicht-gesucht-liste").kinder[0])[0].fire("click");
  await settle();
  block.zeige([{ zeile: LATER, grund: NOTE_REASON, uebernehmbar: false, alle_gesucht: true }]);
  const row = $("nicht-gesucht-liste").kinder[0];
  assert.equal(buttonsOf(row).length, 0);
  const dotLine = require("../seiten/dot-line.js").render([NOTE_REASON, "schon alle gesucht"], el);
  assert.equal(text(row.kinder[1]), dotLine.map(text).join(""));
  assert.ok(text(row.kinder[1]).endsWith(`${NBSP}·, schon alle gesucht`));
  assert.equal($("suchliste-status").focused, true);
  assert.equal(nodes(row).some(node => node.focused), false);
});

// #543 (UI/UX ruling 9.12.2026): button and message name where the terms go, chosen when the line is drawn

const DIRECTIONS = { art: "suchrichtungen" };
const GROUP = { art: "gruppe", gruppe: "Ergänzend" };

test("without a core list the button and the message say the terms become search directions, in every language", () => {
  const L = loadLogic();
  const shown = inAll(() => [L.knopf(DIRECTIONS), L.knopfName(LINE, DIRECTIONS), L.fertig(1, DIRECTIONS), L.fertig(2, DIRECTIONS)]);
  assert.deepEqual(shown.de, ["Als Suchrichtungen übernehmen", `Als Suchrichtungen übernehmen: ${LINE}`,
    "1 Begriff als Suchrichtung übernommen. Die Zeile bleibt als Notiz stehen.",
    "2 Begriffe als Suchrichtungen übernommen. Die Zeile bleibt als Notiz stehen."]);
  assert.deepEqual(shown.fr, ["Ajouter comme orientations de recherche", fr(`Ajouter comme orientations de recherche~: ${LINE}`),
    "1 terme ajouté comme orientation de recherche. La ligne reste comme note.",
    "2 termes ajoutés comme orientations de recherche. La ligne reste comme note."]);
  assert.deepEqual(shown.en, ["Add as search directions", `Add as search directions: ${LINE}`,
    "1 term added as a search direction. The line stays as a note.",
    "2 terms added as search directions. The line stays as a note."]);
});

test("with a group of the person's own the button and the message name that group, in every language", () => {
  const L = loadLogic();
  const shown = inAll(() => [L.knopf(GROUP), L.knopfName(LINE, GROUP), L.fertig(1, GROUP), L.fertig(2, GROUP)]);
  assert.deepEqual(shown.de, ["In „Ergänzend“ übernehmen", `In „Ergänzend“ übernehmen: ${LINE}`,
    "1 Begriff in „Ergänzend“ übernommen. Die Zeile bleibt als Notiz stehen.",
    "2 Begriffe in „Ergänzend“ übernommen. Die Zeile bleibt als Notiz stehen."]);
  assert.deepEqual(shown.fr, [fr("Ajouter à «~Ergänzend~»"), fr(`Ajouter à «~Ergänzend~»~: ${LINE}`),
    fr("1 terme ajouté à «~Ergänzend~». La ligne reste comme note."),
    fr("2 termes ajoutés à «~Ergänzend~». La ligne reste comme note.")]);
  assert.deepEqual(shown.en, ["Add to “Ergänzend”", `Add to “Ergänzend”: ${LINE}`,
    "1 term added to “Ergänzend”. The line stays as a note.", "2 terms added to “Ergänzend”. The line stays as a note."]);
});

test("the core list stays the wording when the list names it", () => {
  const L = loadLogic();
  assert.deepEqual([L.knopf({ art: "kernliste" }), L.fertig(2, { art: "kernliste" })],
    ["In die Kernliste übernehmen", "2 Begriffe in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen."]);
});

for (const [ziel, label, message] of [
  [DIRECTIONS, "Als Suchrichtungen übernehmen", "1 Begriff als Suchrichtung übernommen. Die Zeile bleibt als Notiz stehen."],
  [GROUP, "In „Ergänzend“ übernehmen", "1 Begriff in „Ergänzend“ übernommen. Die Zeile bleibt als Notiz stehen."],
]) {
  test(`button and message name the place chosen when the line was drawn: ${ziel.art}`, async () => {
    const { $, said, block } = page(() => ({ anzahl: 1, ziel: { art: "kernliste" } }));  // the answer does not decide
    block.zeige([{ zeile: LINE, grund: NOTE_REASON, uebernehmbar: true, alle_gesucht: false }], ziel);
    const button = buttonsOf($("nicht-gesucht-liste").kinder[0])[0];
    assert.equal(text(button), label);
    assert.equal(button.attrs["aria-label"], `${label}: ${LINE}`);
    button.fire("click");
    await settle();
    assert.deepEqual(said.map(entry => entry.text), [message]);
  });
}

test("the page hands the place from the list to the block", () => {
  const source = fs.readFileSync(path.join(SEITEN, "suche-einstellen.js"), "utf8");
  assert.match(source, /NichtGesucht\.zeige\(daten\.nicht_gesucht \|\| \[\], daten\.notizen_ziel\)/);
});
