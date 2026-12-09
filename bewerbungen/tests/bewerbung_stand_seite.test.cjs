// The stage at the top of an application's page (#486, B1, with the former fix B2): bewerbung.js itself in node:vm, on
// a stand-in DOM and a stand-in app server. A change from the pill is saved and redraws the pill, the next-step card,
// Festhalten and «Bewerbung beenden» without a reload; a closed stage shows its closed card with «Wieder aufnehmen»;
// the Job-Room line beside the pill enters and undoes for 8 s; the next-step card carries the answer buttons, and a
// past interview asks how it went as Heute does (#490). Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, fakeTimers, press, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const lies = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const TODAY = "2026-12-06";
// What «Rückgängig» beside the pill puts back (#486, C), as the app's route does
const STAGE_FIELDS = ["status", "gespraech_am", "absage_am", "gespraech_offen_am", "stand_geaendert_am"];
const UNDO_ROUTE = "/api/bewerbung/stand/rueckgaengig";
const NOW = new Date(2026, 11, 6, 10, 0, 0).getTime();
// The scripts bewerbung.html loads that these tests need, in its order; one a branch lacks is left out.
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "formular-logik.js", "bewerbung-logik.js", "bewerbung-texte.js",
  "stand-menu-logik.js", "stand-menu.js", "bewerbung-stand.js", "loeschen-logik.js", "bewerbung-loeschen.js", "unterlagen-sprache-logik.js",
  "unterlagen-sprache.js", "bewerbung.js"];

function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

/** A module the test does not look into: every property a function, every call another stand-in, never awaited. */
function standIn() {
  const cache = new Map();
  const target = function () {};
  return new Proxy(target, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => "";
      if (key === "then") return undefined;
      if (!cache.has(key)) cache.set(key, standIn());
      return cache.get(key);
    },
    apply: () => standIn(),
  });
}

/** What Meldungen does that the tests read: the text in the line and, with an action, its button. */
function messages(doc, el) {
  const leere = element => element.replaceChildren();
  const zeige = (element, inhalt, stufe = "", { aktion = null } = {}) => {
    leere(element);
    const parts = (Array.isArray(inhalt) ? inhalt : [inhalt]).filter(part => part !== null && part !== undefined && part !== "");
    if (!parts.length) return;
    element.dataset.level = stufe;
    element.append(el("span", { class: "status__text" }, ...parts));
    if (aktion) {
      element.append(el("button", { type: "button", class: "status__action", onclick: () => { leere(element); aktion.ausfuehren(); } }, aktion.text));
    }
    element.append(el("button", { type: "button", class: "status__close", onclick: () => leere(element) }, "×"));
  };
  return new Proxy({ zeige, zeigeNeu: zeige, leere }, { get: (known, key) => known[key] || (() => undefined) });
}

const clone = value => JSON.parse(JSON.stringify(value));
const job = (fields = {}) => ({ id: "a1", firma: "Muster AG", stelle: "Sachbearbeiterin", ort: "Bern", status: "Beworben",
  eingetragen_am: "2026-11-20", beworben_am: "2026-11-25", rav_eingetragen_am: "2026-11-26", notiz: "", ...fields });

/** The stand-in app server: it keeps one application and answers the routes the page uses. */
function server(entry) {
  const store = { entry: clone(entry) };
  const sent = [];
  const staged = (before, after) => (before.status !== after.status ? { ...after, stand_geaendert_am: TODAY } : after);
  const holen = async (route, params = {}) => {
    if (route === "/api/bewerbung") {
      return clone({ bewerbung: store.entry, status: STAGES, varianten: [], pdfs: {}, pdf_stand: {}, stellentext: "Inseratstext",
        hat_anschreiben: false, eigenes_anschreiben: false, kuerzungen: null, formular_abweichend: [],
        jobroom: { datum: store.entry.beworben_am, arbeitgeber: store.entry.firma, ergebnis: store.entry.status === "Absage" ? "Absage" : "offen" } });
    }
    if (route === "/api/zertifikate") return { verfuegbar: [], vorschlag: [], gewaehlt: null };
    if (route === "/api/ki/status") return null;
    return {};
  };
  const senden = async (route, body = {}) => {
    sent.push(clone([route, body]));
    if (route === "/api/bewerbung") {
      const { id, ...fields } = body;
      store.entry = staged(store.entry, { ...store.entry, ...fields });
      return clone(store.entry);
    }
    if (route === "/api/bewerbungen/stand") {
      const absage = body.status === "Absage" && !store.entry.absage_am ? { absage_am: TODAY } : {};
      store.entry = staged(store.entry, { ...store.entry, status: body.status, ...absage });
      return { bewerbungen: [clone(store.entry)] };
    }
    if (route === "/api/bewerbung/stand/rueckgaengig") {
      if (STAGE_FIELDS.some(field => (store.entry[field] || "") !== body.nachher[field])) {
        throw Object.assign(new Error("Die Bewerbung hat sich inzwischen geändert."), { status: 409 });
      }
      const rest = Object.fromEntries(Object.entries(store.entry).filter(([field]) => !STAGE_FIELDS.includes(field)));
      store.entry = { ...rest, ...Object.fromEntries(Object.entries(body.vorher).filter(([, value]) => value)) };
      return clone(store.entry);
    }
    if (route === "/api/rav/eingetragen") {
      store.entry = { ...store.entry, rav_eingetragen_am: TODAY };
      return { rav_eingetragen_am: TODAY };
    }
    if (route === "/api/rav/zuruecksetzen") {
      const { rav_eingetragen_am, ...rest } = store.entry;
      store.entry = rest;
      return { rav_eingetragen_am: null };
    }
    return {};
  };
  return { store, sent, holen, senden };
}

/** The two-click confirmation exactly as app.js has it. */
function realConfirm(context) {
  const source = lies("app.js");
  const start = source.indexOf("  function bestaetigen(");
  const end = source.indexOf("\n  }\n", start) + 4;
  return vm.runInContext(`(${source.slice(start, end).trim()})`, context);
}

/** The answer buttons of Festhalten, as bewerbung.html has them, so the page finds them by data-antwort. */
function festhalten(doc, el) {
  const html = lies("bewerbung.html");
  const part = doc.getElementById("antwort-teil");
  const buttons = [...html.matchAll(/<button type="button" class="btn" data-antwort="([^"]+)"(?: id="([^"]+)")?(?: hidden)?>([^<]+)<\/button>/g)]
    .map(([, antwort, id, text]) => el("button", { type: "button", class: "btn", "data-antwort": antwort, ...(id ? { id } : {}) }, text));
  part.append(...buttons);
}

/** bewerbung.js on its page, after it has loaded the application. */
async function page(entry, { rav = true, satz = "stelle-sie", language = "de" } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const timers = fakeTimers();
  const app = server(entry);
  const location = { search: "?id=a1", hash: "", origin: "http://127.0.0.1:8123", reloads: 0, reload() { this.reloads += 1; } };
  class FixedDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(NOW); }
    static now() { return NOW; }
  }
  const sandbox = {
    document: doc, location, URLSearchParams, Date: FixedDate, console, navigator: { clipboard: { writeText: async () => {} } },
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, addEventListener() {}, postMessage() {},
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  festhalten(doc, el);
  sandbox.Meldungen = messages(doc, el);
  for (const name of ["UnterlagenWahl", "UnterlagenErgebnis", "UnterlagenSchritt", "KuerzenLogik", "Kuerzen", "LetterEditor",
    "BewerbungWieder", "LebenslaufAnpassen", "PortalStatus", "JobroomPanel", "FindingRow", "DossierDialog"]) sandbox[name] = standIn();
  sandbox.App = {
    holen: app.holen, senden: app.senden, el, status: (element, text, stufe) => sandbox.Meldungen.zeige(element, text, stufe),
    datum: iso => (iso ? iso.split("-").reverse().join(".") : ""), url: () => "", bestaetigen: realConfirm(context),
    beobachten() {}, textsatz: async () => satz, wahl: async () => ({ rav }), kiEinrichten() {},
  };
  for (const name of SCRIPTS) {
    if (fs.existsSync(path.join(SEITEN, name))) vm.runInContext(lies(name), context, { filename: name });
  }
  await settle();
  return { doc, el, timers, app, location, sandbox, $: id => doc.getElementById(id) };
}

const pill = doc => doc.querySelector('[aria-haspopup="menu"]');
const item = (doc, name) => doc.querySelectorAll('[role="menuitemradio"]').find(node => node.textContent === name);
const buttons = node => node.querySelectorAll("button, a").map(b => b.textContent);
const called = (node, text) => node.querySelectorAll("button, a").find(b => b.textContent === text);
const card = p => ({ title: p.$("naechster-titel").textContent, text: p.$("naechster-text").textContent, buttons: buttons(p.$("naechster-knoepfe")) });
// B: a change is announced in a visually hidden role=status line; the visible line stays for failures
const announced = p => p.$("stand-ansage").textContent;
const visibleLine = p => p.$("status-oben").textContent;
// C: «Rückgängig» beside the pill
const undoBesidePill = p => called(p.$("kopf-rueckgaengig"), "Rückgängig");

/** Choose a stage from the pill as the person does: a date for «Gespräch», two clicks to withdraw or discard. */
async function chooseFromPill(p, stage, date = "2026-12-11") {
  const { doc } = p;
  pill(doc).click();
  item(doc, p.sandbox.Texte.statusName(stage, "stelle-sie")).click();
  await settle();
  if (stage === "Gespräch") {
    const box = doc.querySelector(".stage-popover");
    box.querySelector('input[type="date"]').value = date;
    called(box, p.sandbox.Texte.t("Speichern")).click();
  }
  if (stage === "Verworfen" || stage === "Zurückgezogen") {
    doc.querySelectorAll('[role="menuitemradio"]').find(node => node.textContent.endsWith(p.sandbox.Texte.t("Nochmals klicken"))
      || node.textContent.includes("?")).click();
  }
  await settle();
}

// ---------- withdrawing (B2) ----------

test("withdrawing via the pill shows «Zurückgezogen» and the closed card without a reload (fails on main)", async () => {
  const p = await page(job());
  assert.ok(pill(p.doc), "the stage at the top is a menu button");
  await chooseFromPill(p, "Zurückgezogen");
  assert.deepEqual(p.app.sent.filter(([route]) => route === "/api/bewerbung"), [["/api/bewerbung", { id: "a1", status: "Zurückgezogen" }]]);
  assert.match(pill(p.doc).textContent, /^Zurückgezogen/);
  assert.equal(pill(p.doc).dataset.status, "Zurückgezogen");
  assert.deepEqual(card(p), { title: "Abgeschlossen: zurückgezogen am 06.12.2026.", text: "", buttons: ["Wieder aufnehmen"] });
  assert.equal(p.$("naechster-zeile").hidden, true, "no «Nächster Schritt» over a closed application");
  assert.equal(p.$("zurueckziehen").hidden, true, "«Bewerbung beenden» offers no end any more");
  assert.equal(p.$("loeschen-teil").textContent, "Verschickte Bewerbungen lassen sich nicht löschen, sie zählen als Arbeitsbemühung.",
    "only the reason why a sent application stays (#516)");
  assert.equal(p.$("antwort-teil").hidden, true, "Festhalten no longer asks for an answer");
  assert.equal(p.location.reloads, 0);
  assert.equal(announced(p), "Stand: Zurückgezogen", "the hidden role=status line announces the change");
  assert.equal(visibleLine(p), "", "nothing shows in the visible line");
  assert.ok(undoBesidePill(p), "«Rückgängig» beside the pill");
  assert.equal(p.doc.activeElement, pill(p.doc), "the focus is back on the pill");
});

test("one click on «Zurückgezogen» or «Verworfen» in the pill saves nothing; the second does", async () => {
  for (const stage of ["Zurückgezogen", "Verworfen"]) {
    const p = await page(job());
    pill(p.doc).click();
    item(p.doc, stage).click();
    await settle();
    assert.deepEqual(p.app.sent, [], stage);
    assert.ok(item(p.doc, `Wirklich ${stage === "Verworfen" ? "verwerfen" : "zurückziehen"}? Nochmals klicken`), stage);
  }
});

test("«Gespräch» from the pill asks for the date and saves it with the stage", async () => {
  const p = await page(job());
  pill(p.doc).click();
  item(p.doc, "Gespräch").click();
  await settle();
  assert.deepEqual(p.app.sent, [], "nothing before the date");
  const box = p.doc.querySelector(".stage-popover");
  assert.equal(box.hidden, false);
  assert.equal(box.querySelector('input[type="date"]').value, TODAY, "without a date yet it offers today");
  box.querySelector('input[type="date"]').value = "2026-12-11";
  called(box, "Speichern").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Gespräch", gespraech_am: "2026-12-11" }]]);
  assert.equal(card(p).title, "Gespräch vorbereiten");
  assert.equal(card(p).text, "Termin am 11.12.2026. Inserat und Anschreiben stehen auf dieser Seite.");
  assert.equal(p.$("f-gespraech_am").value, "2026-12-11", "the dialog «Angaben ändern» shows the new date");
});

// ---------- every stage ----------

const AFTER = {
  Gemerkt: { title: "Antwort abwarten", ende: "verwerfen" },
  Bewerben: { title: "Antwort abwarten", ende: "verwerfen" },
  Gespräch: { title: "Gespräch vorbereiten", ende: "zurueckziehen" },
  Absage: { title: "Abgeschlossen: Absage am 06.12.2026.", ende: null },
  Zusage: { title: "Abgeschlossen: Zusage am 06.12.2026.", ende: null },
  Verworfen: { title: "Abgeschlossen: verworfen am 06.12.2026.", ende: null },
  "Zurückgezogen": { title: "Abgeschlossen: zurückgezogen am 06.12.2026.", ende: null },
};

for (const stage of STAGES.filter(s => s !== "Beworben")) {
  test(`a change to «${stage}» from the pill is saved and redraws the page without a reload`, async () => {
    const p = await page(job());
    await chooseFromPill(p, stage);
    assert.equal(p.app.store.entry.status, stage);
    const [route, body] = p.app.sent.at(-1);
    assert.equal(route, "/api/bewerbung");
    assert.equal(body.status, stage);
    assert.equal("stand_geaendert_am" in body, false, "the register sets the date of the change (G135), never the page");
    assert.equal(p.app.store.entry.stand_geaendert_am, TODAY);
    assert.equal(pill(p.doc).dataset.status, stage);
    assert.deepEqual(p.doc.querySelectorAll('[role="menuitemradio"]').filter(n => n.getAttribute("aria-checked") === "true")
      .map(n => n.textContent), [stage], "the menu marks the new stage");
    assert.equal(card(p).title, AFTER[stage].title);
    assert.equal(p.$("beenden-teil").hidden, false, "a sent application keeps the box for the reason it stays (#516)");
    for (const button of ["verwerfen", "zurueckziehen"]) assert.equal(p.$(button).hidden, AFTER[stage].ende !== button);
    assert.equal(p.location.reloads, 0);
    assert.equal(p.doc.activeElement, pill(p.doc));
    assert.equal(announced(p), `Stand: ${stage}`);
    assert.equal(visibleLine(p), "");
    assert.equal(p.$("kopf-rueckgaengig").hidden, false);
    assert.ok(undoBesidePill(p), "every change from the pill offers «Rückgängig» beside it");
  });

  test(`«Rückgängig» beside the pill after «${stage}» puts back the stage, its dates and the day of the last change`, async () => {
    const p = await page(job({ stand_geaendert_am: "2026-11-25" }));
    await chooseFromPill(p, stage);
    undoBesidePill(p).click();
    await settle();
    const [route, body] = p.app.sent.at(-1);
    assert.equal(route, UNDO_ROUTE);
    assert.deepEqual(body.vorher, { status: "Beworben", gespraech_am: "", absage_am: "", gespraech_offen_am: "",
      stand_geaendert_am: "2026-11-25" });
    assert.equal(p.app.store.entry.status, "Beworben");
    assert.equal(p.app.store.entry.stand_geaendert_am, "2026-11-25");
    assert.equal("absage_am" in p.app.store.entry || "gespraech_am" in p.app.store.entry, false);
    assert.equal(pill(p.doc).dataset.status, "Beworben");
    assert.equal(card(p).title, "Antwort abwarten");
    assert.equal(undoBesidePill(p), undefined, "used once, it goes");
    assert.equal(announced(p), "Stand: Beworben");
    assert.equal(p.doc.activeElement, pill(p.doc));
  });
}

test("«Rückgängig» beside the pill goes after 8 s, and the focus with it to the pill", async () => {
  const p = await page(job());
  await chooseFromPill(p, "Absage");
  undoBesidePill(p).focus();
  p.timers.advance(7999);
  assert.ok(undoBesidePill(p));
  p.timers.advance(1);
  assert.equal(undoBesidePill(p), undefined);
  assert.equal(p.$("kopf-rueckgaengig").hidden, true);
  assert.equal(p.doc.activeElement, pill(p.doc));
});

test("an undo the register refuses, as the stage changed meanwhile, says so in the visible line", async () => {
  const p = await page(job());
  await chooseFromPill(p, "Absage");
  p.app.store.entry = { ...p.app.store.entry, status: "Zusage" };
  undoBesidePill(p).click();
  await settle();
  assert.match(visibleLine(p), /Die Bewerbung hat sich inzwischen geändert/);
  assert.equal(p.app.store.entry.status, "Zusage");
});

test("a change keeps a note the person is still typing", async () => {
  const p = await page(job({ notiz: "alt" }));
  p.$("f-notiz").value = "neu getippt";
  await chooseFromPill(p, "Absage");
  assert.equal(p.$("f-notiz").value, "neu getippt");
  assert.deepEqual(p.app.sent.at(-1), ["/api/bewerbung", { id: "a1", status: "Absage", absage_am: TODAY }]);
});

test("«Wieder aufnehmen» reopens a closed application where it was, and the next step comes back", async () => {
  const p = await page(job({ status: "Zurückgezogen", stand_geaendert_am: "2026-12-04" }));
  assert.equal(card(p).title, "Abgeschlossen: zurückgezogen am 04.12.2026.");
  called(p.$("naechster-knoepfe"), "Wieder aufnehmen").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Beworben" }]]);
  assert.equal(card(p).title, "Antwort abwarten");
  assert.equal(p.$("naechster-zeile").hidden, false);
  assert.equal(p.$("beenden-teil").hidden, false);
  assert.equal(p.doc.activeElement, pill(p.doc));
});

test("a closed application without a date of the change still says it is closed", async () => {
  const p = await page(job({ status: "Verworfen", beworben_am: "", rav_eingetragen_am: "" }));
  assert.equal(card(p).title, "Abgeschlossen: verworfen.");
});

test("a rejection keeps its sentence under the closed line, an offer its own", async () => {
  assert.equal(card(await page(job({ status: "Absage", absage_am: "2026-12-02" }))).text,
    "Das gehört dazu. Ihre Unterlagen für diese Stelle bleiben gespeichert.");
  assert.equal(card(await page(job({ status: "Zusage", stand_geaendert_am: "2026-12-02" }))).text,
    "Die Unterlagen dieser Bewerbung bleiben gespeichert.");
});

// ---------- Job-Room beside the pill ----------

test("Job-Room beside the pill: «Als eingetragen markieren» sets today, «Rückgängig» undoes it within 8 s", async () => {
  const p = await page(job({ rav_eingetragen_am: "" }));
  const line = p.$("kopf-jobroom");
  assert.equal(line.hidden, false);
  assert.equal(line.querySelector(".stage-jobroom__text").textContent, "Job-Room: noch nicht eingetragen");
  assert.equal(card(p).title, "Im Job-Room eintragen");
  called(line, "Als eingetragen markieren").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/rav/eingetragen", { id: "a1" }]]);
  assert.equal(line.querySelector(".stage-jobroom__text").textContent, "Job-Room: eingetragen am 06.12.2026");
  assert.equal(called(line, "Als eingetragen markieren"), undefined);
  assert.equal(p.doc.activeElement, called(line, "Rückgängig"), "the focus goes to «Rückgängig»");
  assert.equal(announced(p), "Job-Room: eingetragen am 06.12.2026", "announced in the hidden line");
  assert.equal(visibleLine(p), "");
  assert.equal(card(p).title, "Antwort abwarten", "the next step moves on");
  called(line, "Rückgängig").click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), ["/api/rav/zuruecksetzen", { id: "a1" }]);
  assert.equal(line.querySelector(".stage-jobroom__text").textContent, "Job-Room: noch nicht eingetragen");
  assert.equal(p.doc.activeElement, called(line, "Als eingetragen markieren"));
  assert.equal(card(p).title, "Im Job-Room eintragen");
});

// 0.4.0 design review M1 (#518): the header button says what it records, in each language, from the catalog's keys
const MARK_AS_ENTERED = { de: "Als eingetragen markieren", fr: "Marquer comme saisie", en: "Mark as entered" };
const UNDO = { de: "Rückgängig", fr: "Annuler", en: "Undo" };
const LONE_LABELS = ["Eintragen", "Saisir", "Enter"];

for (const [language, label] of Object.entries(MARK_AS_ENTERED)) {
  for (const satz of ["stelle-sie", "stelle-du"]) {
    test(`the header button reads «${label}» (${language}, ${satz}), sets rav_eingetragen_am, and «${UNDO[language]}» undoes it`, async () => {
      const p = await page(job({ rav_eingetragen_am: "" }), { language, satz });
      const line = p.$("kopf-jobroom");
      const lone = () => p.doc.querySelectorAll("button, a").filter(node => LONE_LABELS.includes(node.textContent.trim()));
      assert.deepEqual(lone().map(node => node.textContent), [], "no button says «Eintragen», «Saisir» or «Enter» alone");
      called(line, label).click();
      await settle();
      assert.deepEqual(p.app.sent, [["/api/rav/eingetragen", { id: "a1" }]]);
      assert.equal(p.app.store.entry.rav_eingetragen_am, TODAY, "rav_eingetragen_am is set to today");
      called(line, UNDO[language]).click();
      await settle();
      assert.deepEqual(p.app.sent.at(-1), ["/api/rav/zuruecksetzen", { id: "a1" }]);
      assert.ok(!p.app.store.entry.rav_eingetragen_am, "and undone");
      assert.ok(p.doc.activeElement === called(line, label), "the focus is back on the button");
      assert.deepEqual(lone().map(node => node.textContent), []);
    });
  }
}

test("«Rückgängig» beside the Job-Room line goes after 8 s, and the focus with it to the pill", async () => {
  const p = await page(job({ rav_eingetragen_am: "" }));
  called(p.$("kopf-jobroom"), "Als eingetragen markieren").click();
  await settle();
  p.timers.advance(7999);
  assert.ok(called(p.$("kopf-jobroom"), "Rückgängig"));
  p.timers.advance(1);
  assert.equal(called(p.$("kopf-jobroom"), "Rückgängig"), undefined);
  assert.equal(p.$("kopf-jobroom").textContent, "Job-Room: eingetragen am 06.12.2026", "only the line stays");
  assert.equal(p.doc.activeElement, pill(p.doc));
});

test("the Job-Room line shows only once sent and with an RAV", async () => {
  assert.equal((await page(job({ beworben_am: "", status: "Bewerben" }))).$("kopf-jobroom").hidden, true);
  assert.equal((await page(job(), { rav: false })).$("kopf-jobroom").hidden, true);
  const entered = await page(job());
  assert.equal(entered.$("kopf-jobroom").textContent, "Job-Room: eingetragen am 26.11.2026", "entered: no button");
});

// UI/UX ruling 7.12.2026 (#523): the line under Festhalten reads as the Job-Room line beside the pill, from its entries.
// A stored value that is no day still counts as entered, without the day.
const JOBROOM_STATES = {
  "not entered": { stored: "", de: "Job-Room: noch nicht eingetragen", fr: `Job-Room${NBSP}: pas encore saisie`,
                   en: "Job-Room: not entered yet" },
  "entered on a day": { stored: "2026-11-26", de: "Job-Room: eingetragen am 26.11.2026", fr: `Job-Room${NBSP}: saisie le 26.11.2026`,
                        en: "Job-Room: entered on 26.11.2026" },
  "entered without a day": { stored: "eingetragen", de: "Job-Room: eingetragen", fr: `Job-Room${NBSP}: saisie`, en: "Job-Room: entered" },
};
for (const [state, wording] of Object.entries(JOBROOM_STATES)) {
  for (const language of ["de", "fr", "en"]) {
    test(`the header and Festhalten say the same of the Job-Room: ${state} (${language}, #523)`, async () => {
      const p = await page(job({ rav_eingetragen_am: wording.stored, versand: { datum: "2026-11-25", art: "elektronisch", dateien: {} } }),
        { language });
      const header = p.$("kopf-jobroom").querySelector(".stage-jobroom__text").textContent;
      const steps = p.$("schritte").querySelectorAll(".steps__meta");
      assert.equal(header, wording[language], "beside the pill");
      assert.equal(steps[steps.length - 1].textContent, wording[language], "under Festhalten");
    });
  }
}

// ---------- the next-step card ----------

test("while Beworben, the waiting card carries «Gespräch», «Absage» and «Zusage»; «Zu den Bewerbungen» is quiet", async () => {
  const p = await page(job());
  assert.equal(card(p).title, "Antwort abwarten");
  assert.deepEqual(card(p).buttons, ["Gespräch", "Absage", "Zusage", "Zu den Bewerbungen"]);
  const link = called(p.$("naechster-knoepfe"), "Zu den Bewerbungen");
  assert.equal(link.classList.contains("btn--primary"), false);
  assert.equal(link.classList.contains("btn--quiet"), true);
  called(p.$("naechster-knoepfe"), "Absage").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Absage", absage_am: TODAY }]]);
  assert.equal(card(p).title, "Abgeschlossen: Absage am 06.12.2026.");
  assert.equal(p.doc.activeElement, pill(p.doc));
  assert.equal(announced(p), "Stand: Absage");
  assert.equal(visibleLine(p), "");
});

test("«Absage» from the card offers «Rückgängig» beside the pill, which puts back the stage, its day and the change's day", async () => {
  const p = await page(job({ stand_geaendert_am: "2026-11-25" }));
  called(p.$("naechster-knoepfe"), "Absage").click();
  await settle();
  assert.equal(p.app.store.entry.absage_am, TODAY);
  undoBesidePill(p).click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), [UNDO_ROUTE, { id: "a1",
    vorher: { status: "Beworben", gespraech_am: "", absage_am: "", gespraech_offen_am: "", stand_geaendert_am: "2026-11-25" },
    nachher: { status: "Absage", gespraech_am: "", absage_am: TODAY, gespraech_offen_am: "", stand_geaendert_am: TODAY } }]);
  assert.equal(p.app.store.entry.status, "Beworben");
  assert.equal("absage_am" in p.app.store.entry, false);
  assert.equal(p.app.store.entry.stand_geaendert_am, "2026-11-25");
  assert.deepEqual(card(p).buttons, ["Gespräch", "Absage", "Zusage", "Zu den Bewerbungen"]);
});

test("«Zusage» from the Job-Room card offers «Rückgängig» beside the pill too", async () => {
  const p = await page(job({ rav_eingetragen_am: "" }));
  called(p.$("naechster-knoepfe"), "Zusage").click();
  await settle();
  assert.equal(p.app.store.entry.status, "Zusage");
  assert.ok(undoBesidePill(p));
  assert.equal(called(p.$("kopf-jobroom"), "Rückgängig"), undefined, "the Job-Room line keeps its own «Rückgängig» for itself");
});

test("«Gespräch» in the card asks for the date in the same popover", async () => {
  const p = await page(job());
  const opener = called(p.$("naechster-knoepfe"), "Gespräch");
  opener.click();
  await settle();
  const box = p.doc.querySelector(".stage-popover");
  assert.equal(box.hidden, false);
  assert.equal(p.doc.activeElement, box.querySelector('input[type="date"]'));
  press(p.doc.activeElement, "Escape");
  assert.equal(p.doc.activeElement, opener, "Esc goes back to the button");
  opener.click();
  box.querySelector('input[type="date"]').value = "2026-12-11";
  called(box, "Speichern").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Gespräch", gespraech_am: "2026-12-11" }]]);
});

test("a follow-up that is due titles the card «Nachfragen», and the answer buttons stay there (#510)", async () => {
  const p = await page(job({ beworben_am: "2026-11-10", rav_eingetragen_am: "2026-11-11" }));
  assert.equal(card(p).title, "Nachfragen");
  assert.deepEqual(card(p).buttons, ["Gespräch", "Absage", "Zusage", "Zu den Bewerbungen"]);
});

test("Festhalten's answer buttons change the stage the same way, «Einladung zum Gespräch» through the date", async () => {
  const p = await page(job());
  called(p.$("antwort-teil"), "Zusage").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Zusage" }]]);
  assert.equal(card(p).title, "Abgeschlossen: Zusage am 06.12.2026.");
  const q = await page(job());
  called(q.$("antwort-teil"), "Einladung zum Gespräch").click();
  await settle();
  assert.equal(q.doc.querySelector(".stage-popover").hidden, false);
  assert.equal(q.$("angaben-dialog").open, false, "no longer the dialog «Angaben ändern»");
});

// ---------- after an interview (#490) ----------

test("an interview 3 days past asks «Wie war das Gespräch?» with the four answers, never «Gespräch vorbereiten» (fails on main)", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03" }));
  assert.deepEqual(card(p), {
    title: "Wie war das Gespräch?",
    text: "Das Gespräch war am 03.12.2026. Ein Klick hält fest, wie es weitergeht.",
    buttons: ["Noch keine Antwort", "Weiteres Gespräch", "Zusage", "Absage"],
  });
  assert.doesNotMatch(p.$("naechster").textContent, /Gespräch vorbereiten/);
});

test("an answer recorded before this interview asks again", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03", gespraech_offen_am: "2026-12-01" }));
  assert.equal(card(p).title, "Wie war das Gespräch?");
});

test("«Noch keine Antwort» is noted with «Rückgängig» for 8 s, and the waiting card follows with a quiet link", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03" }));
  called(p.$("naechster-knoepfe"), "Noch keine Antwort").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", gespraech_offen_am: TODAY }]]);
  assert.equal(announced(p), "Notiert: Sie warten auf die Antwort. Nachfragen ab 10.12.2026.");
  assert.equal(visibleLine(p), "");
  const undo = undoBesidePill(p);
  assert.ok(undo, "«Rückgängig» beside the pill");
  assert.equal(p.doc.activeElement, pill(p.doc));
  assert.equal(card(p).title, "Antwort abwarten");
  assert.deepEqual(card(p).buttons, ["Gespräch", "Absage", "Zusage", "Zu den Bewerbungen"]);
  assert.equal(called(p.$("naechster-knoepfe"), "Zu den Bewerbungen").classList.contains("btn--quiet"), true);
  undo.click();
  await settle();
  assert.equal(p.app.sent.at(-1)[0], UNDO_ROUTE);
  assert.equal("gespraech_offen_am" in p.app.store.entry, false);
  assert.equal(card(p).title, "Wie war das Gespräch?");
});

test("an answer after the interview offers «Rückgängig» beside the pill for 8 s, then the focus goes to the pill", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03", stand_geaendert_am: "2026-11-28" }));
  called(p.$("naechster-knoepfe"), "Zusage").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbungen/stand", { ids: ["a1"], status: "Zusage" }]]);
  assert.equal(announced(p), "1 Bewerbung auf „Zusage“ gesetzt.");
  assert.equal(visibleLine(p), "");
  assert.equal(card(p).title, "Abgeschlossen: Zusage am 06.12.2026.");
  undoBesidePill(p).focus();
  p.timers.advance(8000);
  assert.equal(undoBesidePill(p), undefined);
  assert.equal(p.doc.activeElement, pill(p.doc));
});

test("«Rückgängig» after «Absage» following the interview puts back the stage and both days", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03", stand_geaendert_am: "2026-11-28" }));
  called(p.$("naechster-knoepfe"), "Absage").click();
  await settle();
  undoBesidePill(p).click();
  await settle();
  assert.equal(p.app.store.entry.status, "Gespräch");
  assert.equal(p.app.store.entry.gespraech_am, "2026-12-03");
  assert.equal(p.app.store.entry.stand_geaendert_am, "2026-11-28");
  assert.equal("absage_am" in p.app.store.entry, false);
  assert.equal(card(p).title, "Wie war das Gespräch?");
});

test("«Weiteres Gespräch» asks for the new date in the popover", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03" }));
  called(p.$("naechster-knoepfe"), "Weiteres Gespräch").click();
  await settle();
  const box = p.doc.querySelector(".stage-popover");
  assert.equal(box.hidden, false);
  box.querySelector('input[type="date"]').value = "2026-12-14";
  called(box, "Speichern").click();
  await settle();
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Gespräch", gespraech_am: "2026-12-14" }]]);
  assert.equal(card(p).title, "Gespräch vorbereiten");
});

test("an apprenticeship asks «Wie war es bei …?» and offers «Weitere Einladung», as Heute does", async () => {
  const p = await page(job({ status: "Gespräch", gespraech_am: "2026-12-03" }), { satz: "lehrstelle-du", rav: false });
  assert.equal(card(p).title, "Wie war es bei Muster AG?");
  assert.deepEqual(card(p).buttons, ["Noch keine Antwort", "Weitere Einladung", "Zusage", "Absage"]);
});

// ---------- the languages and the page's frame ----------

test("the closed card, the Job-Room line and the answers in French and English", async () => {
  const fr = await page(job({ status: "Zurückgezogen", stand_geaendert_am: "2026-12-04", rav_eingetragen_am: "" }), { language: "fr" });
  assert.equal(card(fr).title, `Terminée${NBSP}: retirée le 04.12.2026.`);
  assert.deepEqual(card(fr).buttons, ["Reprendre"]);
  assert.equal(fr.$("kopf-jobroom").querySelector(".stage-jobroom__text").textContent, `Job-Room${NBSP}: pas encore saisie`);
  assert.equal(called(fr.$("kopf-jobroom"), "Marquer comme saisie") !== undefined, true);
  const en = await page(job({ rav_eingetragen_am: "" }), { language: "en" });
  assert.equal(en.$("kopf-jobroom").querySelector(".stage-jobroom__text").textContent, "Job-Room: not entered yet");
  called(en.$("kopf-jobroom"), "Mark as entered").click();
  await settle();
  assert.equal(en.$("kopf-jobroom").querySelector(".stage-jobroom__text").textContent, "Job-Room: entered on 06.12.2026");
  assert.ok(called(en.$("kopf-jobroom"), "Undo"));
  assert.equal(en.doc.querySelector('[role="menu"]').getAttribute("aria-label"), "Change status");
  const closedEn = await page(job({ status: "Absage", absage_am: "2026-12-02", stand_geaendert_am: "2026-12-02" }), { language: "en" });
  assert.equal(card(closedEn).title, "Closed: rejection on 02.12.2026.");
  await chooseFromPill(en, "Absage");
  assert.ok(called(en.$("kopf-rueckgaengig"), "Undo"));
});

test("the dialog «Angaben ändern» has no stage any more: the pill changes it (D)", async () => {
  const html = lies("bewerbung.html");
  const dialog = html.slice(html.indexOf('<dialog class="dialog application__dialog" id="angaben-dialog"'), html.indexOf("</dialog>",
    html.indexOf('id="angaben-dialog"')));
  assert.ok(dialog.includes('id="f-firma"'), "the dialog is found");
  assert.doesNotMatch(dialog, /f-status|<select[^>]*>[\s\S]*?Stand|>Stand</);
  assert.doesNotMatch(lies("bewerbung.js"), /f-status/);
  const p = await page(job({ notiz: "alt" }));
  p.$("f-notiz").value = "neu";
  p.$("notiz-speichern").click();
  await settle();
  const [route, body] = p.app.sent.at(-1);
  assert.equal(route, "/api/bewerbung");
  assert.equal("status" in body, false, "saving the facts never sends a stage");
});

test("the page holds the mount for the pill, the Job-Room line and a role=status line, and loads the component", () => {
  const html = lies("bewerbung.html");
  assert.match(html, /<div class="application__marks"><span class="stage-mount" id="kopf-stand"><\/span><span class="stage-undo" id="kopf-rueckgaengig" hidden><\/span><span class="stage-jobroom" id="kopf-jobroom" hidden><\/span><span id="kopf-note"><\/span><\/div>/);
  assert.match(html, /<p id="status-oben" class="status-line" role="status" aria-live="polite"><\/p>/);
  assert.match(html, /<p id="stand-ansage" class="visually-hidden" role="status" aria-live="polite"><\/p>/, "B: the hidden line");
  const order = ["stand-menu-logik.js", "stand-menu.js", "bewerbung-stand.js", "bewerbung.js"].map(name => html.indexOf(`<script src="/${name}"></script>`));
  assert.equal(order.every(at => at > 0), true);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(html, /<link rel="stylesheet" href="\/stand-menu.css">/);
  assert.doesNotMatch(html, /id="kopf-status"/);
});
