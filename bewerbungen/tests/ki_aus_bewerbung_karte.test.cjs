// The page of an application while drafts are off in the settings (G134, #599, UI/UX ruling d136db1b): the next-step
// card says why it asks for an own cover letter and offers no way to set the AI up, and «Unterlagen erstellen» sends
// nothing to the AI (the intro of the step is ki.js's, in ki_aus_bewerbung.test.cjs). bewerbung.js itself in node:vm
// on a stand-in DOM and server, as in bewerbung_stand_seite.test.cjs. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, fakeTimers, settle } = require("./fake_dom.cjs");
const { aiState } = require("./ki_aus_cases.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const lies = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "formular-logik.js", "bewerbung-logik.js", "bewerbung-texte.js",
  "stand-menu-logik.js", "stand-menu.js", "bewerbung-stand.js", "loeschen-logik.js", "bewerbung-loeschen.js", "unterlagen-sprache-logik.js",
  "unterlagen-sprache.js", "ki-verwenden-logik.js", "ki-funktion-aus-logik.js", "bewerbung.js"];
const DRAFT = "/api/ki/anschreiben";

function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) saetze[key.slice("texte:".length)] = entry[language];
    else texte[key] = entry[language];
  }
  return { sprache: language, texte, saetze };
}

/** A module the test does not look into: every property a function, every call another stand-in, never awaited. */
function standIn() {
  const cache = new Map();
  return new Proxy(function () {}, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => "";
      if (key === "then") return undefined;
      if (!cache.has(key)) cache.set(key, standIn());
      return cache.get(key);
    },
    apply: () => standIn(),
  });
}

/** bewerbung.js on its page with an application in «Bewerben» that has no cover letter yet; `ki` is /api/ki/status. */
async function page(ki, { satz = "stelle-sie", language = "de" } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const sent = [];
  const entry = { id: "a1", firma: "Muster AG", stelle: "Sachbearbeiterin", ort: "Bern", status: "Bewerben", eingetragen_am: "2026-11-20" };
  const holen = async route => {
    if (route === "/api/bewerbung") {
      return { bewerbung: entry, status: STAGES, varianten: [], pdfs: {}, pdf_stand: {}, stellentext: "Inseratstext", hat_anschreiben: false,
        eigenes_anschreiben: false, kuerzungen: null, formular_abweichend: [], jobroom: { datum: null, arbeitgeber: "Muster AG", ergebnis: "offen" } };
    }
    if (route === "/api/zertifikate") return { verfuegbar: [], vorschlag: [], gewaehlt: null };
    if (route === "/api/ki/status") return ki;
    return {};
  };
  const senden = async route => { sent.push(route); return {}; };
  const timers = fakeTimers();
  const sandbox = {
    document: doc, location: { search: "?id=a1", hash: "", origin: "http://127.0.0.1:8123", reload() {} }, URLSearchParams, Date, console,
    navigator: { clipboard: { writeText: async () => {} } }, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    addEventListener() {}, postMessage() {}, CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  sandbox.Meldungen = new Proxy({}, { get: () => () => undefined });
  for (const name of ["UnterlagenWahl", "UnterlagenErgebnis", "UnterlagenSchritt", "KuerzenLogik", "Kuerzen", "LetterEditor",
    "BewerbungWieder", "LebenslaufAnpassen", "PortalStatus", "JobroomPanel", "FindingRow", "DossierDialog"]) sandbox[name] = standIn();
  sandbox.App = {
    holen, senden, el, status() {}, datum: iso => (iso ? iso.split("-").reverse().join(".") : ""), url: () => "", bestaetigen() {},
    beobachten() {}, textsatz: async () => satz, wahl: async () => ({ rav: true }), kiEinrichten() {},
  };
  for (const name of SCRIPTS) vm.runInContext(lies(name), context, { filename: name });
  await settle();
  const $ = id => doc.getElementById(id);
  const card = () => ({ text: $("naechster-text").textContent, buttons: $("naechster-knoepfe").querySelectorAll("button, a").map(b => b.textContent) });
  return { $, sent, card, sandbox };
}

const DRAFTS_OFF = aiState("benutzerdefiniert", ["entwuerfe"]);
const CARD = {
  de: {
    aus: { sie: "Die KI ist ausgeschaltet. Laden Sie ein eigenes Anschreiben als PDF hoch. Alles andere funktioniert auch ohne KI.",
      du: "Die KI ist ausgeschaltet. Lade ein eigenes Anschreiben als PDF hoch. Alles andere funktioniert auch ohne KI." },
    entwuerfe: { sie: "Entwürfe sind in den Einstellungen ausgeschaltet. Laden Sie ein eigenes Anschreiben als PDF hoch. Alles andere funktioniert auch ohne KI.",
      du: "Entwürfe sind in den Einstellungen ausgeschaltet. Lade ein eigenes Anschreiben als PDF hoch. Alles andere funktioniert auch ohne KI." },
  },
  fr: {
    aus: { sie: "L'IA est désactivée. Téléversez votre propre lettre de motivation en PDF. Tout le reste fonctionne aussi sans IA.",
      du: "L'IA est désactivée. Téléverse ta propre lettre de motivation en PDF. Tout le reste fonctionne aussi sans IA." },
    entwuerfe: { sie: "Les brouillons sont désactivés dans les paramètres. Téléversez votre propre lettre de motivation en PDF. Tout le reste fonctionne aussi sans IA.",
      du: "Les brouillons sont désactivés dans les paramètres. Téléverse ta propre lettre de motivation en PDF. Tout le reste fonctionne aussi sans IA." },
  },
  en: {
    aus: { sie: "The AI is off. Upload your own cover letter as a PDF. Everything else works without AI too." },
    entwuerfe: { sie: "Drafts are off in the settings. Upload your own cover letter as a PDF. Everything else works without AI too." },
  },
};
const SET = { sie: "stelle-sie", du: "stelle-du" };
const UPLOAD = { de: "Eigenes Anschreiben hochladen", fr: null, en: null };

test("without access to the AI the card still says it is not set up and offers «KI einrichten»", async () => {
  const p = await page(null);
  assert.equal(p.card().text, "Die KI ist nicht eingerichtet. Laden Sie ein eigenes Anschreiben als PDF hoch. Alles andere funktioniert auch ohne KI.");
  assert.deepEqual(p.card().buttons, ["Eigenes Anschreiben hochladen", "KI einrichten"]);
});

for (const language of ["de", "fr", "en"]) {
  for (const anrede of Object.keys(CARD[language].aus)) {
    for (const [reason, ki] of [["aus", aiState("aus")], ["entwuerfe", DRAFTS_OFF]]) {
      test(`with drafts off (${reason}) the card says so, without «KI einrichten» (${language}, ${anrede})`, async () => {
        const p = await page(ki, { satz: SET[anrede], language });
        assert.equal(p.card().text, CARD[language][reason][anrede]);
        assert.equal(p.card().buttons.length, 1, "only the upload, no way to set the AI up");
        if (UPLOAD[language]) assert.deepEqual(p.card().buttons, [UPLOAD[language]]);
      });
    }
  }
}

test("under «Aus» the card says the AI is off even when it was never set up", async () => {
  const p = await page({ ...aiState("aus"), eingerichtet: false, einwilligung: { erteilt: false } });
  assert.equal(p.card().text, CARD.de.aus.sie);
  assert.deepEqual(p.card().buttons, ["Eigenes Anschreiben hochladen"]);
});

test("with drafts on, «Unterlagen erstellen» drafts the missing letter first", async () => {
  const p = await page(aiState("an"));
  p.$("erstellen").click();
  await settle();
  assert.deepEqual(p.sent.filter(route => route === DRAFT || route === "/api/unterlagen"), [DRAFT, "/api/unterlagen"]);
});

for (const [reason, ki] of [["Benutzerdefiniert", DRAFTS_OFF], ["Aus", aiState("aus")]]) {
  test(`with drafts off under «${reason}», «Unterlagen erstellen» builds without asking the AI for a draft`, async () => {
    const p = await page(ki);
    p.$("erstellen").click();
    await settle();
    assert.ok(!p.sent.includes(DRAFT), `no draft request: ${p.sent.join(", ")}`);
    assert.ok(p.sent.includes("/api/unterlagen"));
  });
}
