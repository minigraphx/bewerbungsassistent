// «Bewerbung löschen» on an application's page (#516, G148, option C): bewerbung.js itself in node:vm, on a stand-in
// DOM and a stand-in app server. An unsent application has the text button with its hint in «Bewerbung beenden»; the
// click asks in the box, «Löschen» goes to the list, where the line with «Rückgängig» waits. A sent one has no button,
// not even a disabled one, only the reason. Invented data only.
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
const DELETE_ROUTE = "/api/bewerbung/loeschen";
const PENDING = "bewerbungen.geloescht";
const NOW = new Date(2026, 11, 6, 10, 0, 0).getTime();
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "formular-logik.js", "bewerbung-logik.js", "bewerbung-texte.js",
  "stand-menu-logik.js", "stand-menu.js", "bewerbung-stand.js", "loeschen-logik.js", "bewerbung-loeschen.js", "unterlagen-sprache-logik.js",
  "unterlagen-sprache.js", "bewerbung.js"];
const REASON = "Verschickte Bewerbungen lassen sich nicht löschen, sie zählen als Arbeitsbemühung.";
const WITHDRAW = "Mit „Zurückziehen“ beenden Sie sie.";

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

function messages(el) {
  const leere = element => element.replaceChildren();
  const zeige = (element, inhalt, stufe = "") => {
    leere(element);
    const parts = (Array.isArray(inhalt) ? inhalt : [inhalt]).filter(part => part !== null && part !== undefined && part !== "");
    if (!parts.length) return;
    element.dataset.level = stufe;
    element.append(el("span", { class: "status__text" }, ...parts));
  };
  return new Proxy({ zeige, zeigeNeu: zeige, leere }, { get: (known, key) => known[key] || (() => undefined) });
}

const clone = value => JSON.parse(JSON.stringify(value));
const unsent = (fields = {}) => ({ id: "a1", firma: "Muster AG", stelle: "Sachbearbeiterin", ort: "Bern", status: "Bewerben",
  eingetragen_am: "2026-11-20", notiz: "", ...fields });
const sent = (fields = {}) => unsent({ status: "Beworben", beworben_am: "2026-11-25", rav_eingetragen_am: "2026-11-26", ...fields });

function server(entry) {
  const store = { entry: clone(entry) };
  const calls = [];
  const holen = async route => {
    if (route === "/api/bewerbung") {
      return clone({ bewerbung: store.entry, status: STAGES, varianten: [], pdfs: {}, pdf_stand: {}, stellentext: "Inseratstext",
        hat_anschreiben: false, eigenes_anschreiben: false, kuerzungen: null, formular_abweichend: [],
        jobroom: { datum: store.entry.beworben_am, arbeitgeber: store.entry.firma, ergebnis: "offen" } });
    }
    if (route === "/api/zertifikate") return { verfuegbar: [], vorschlag: [], gewaehlt: null };
    if (route === "/api/ki/status") return null;
    return {};
  };
  const senden = async (route, body = {}) => {
    calls.push(clone([route, body]));
    if (route === DELETE_ROUTE) return { token: "t1", bewerbung: clone(store.entry) };
    if (route === "/api/bewerbung") {
      const { id, ...fields } = body;
      store.entry = { ...store.entry, ...fields };
      return clone(store.entry);
    }
    return {};
  };
  return { store, calls, holen, senden };
}

function realConfirm(context) {
  const source = lies("app.js");
  const start = source.indexOf("  function bestaetigen(");
  const end = source.indexOf("\n  }\n", start) + 4;
  return vm.runInContext(`(${source.slice(start, end).trim()})`, context);
}

async function page(entry, { satz = "stelle-sie", language = "de" } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const timers = fakeTimers();
  const app = server(entry);
  const location = { search: "?id=a1", hash: "", href: "http://127.0.0.1:8123/bewerbung?id=a1", origin: "http://127.0.0.1:8123",
                     reloads: 0, reload() { this.reloads += 1; } };
  const session = new Map();
  class FixedDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(NOW); }
    static now() { return NOW; }
  }
  const sandbox = {
    document: doc, location, URLSearchParams, Date: FixedDate, console, navigator: { clipboard: { writeText: async () => {} } },
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, addEventListener() {}, postMessage() {},
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, String(value)),
                      removeItem: key => session.delete(key) },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  doc.getElementById("beenden-teil").append(doc.getElementById("beenden-hinweis"), doc.getElementById("verwerfen"),
    doc.getElementById("zurueckziehen"), doc.getElementById("loeschen-teil"));
  sandbox.Meldungen = messages(el);
  for (const name of ["UnterlagenWahl", "UnterlagenErgebnis", "UnterlagenSchritt", "KuerzenLogik", "Kuerzen", "LetterEditor",
    "BewerbungWieder", "LebenslaufAnpassen", "PortalStatus", "JobroomPanel", "FindingRow", "DossierDialog"]) sandbox[name] = standIn();
  sandbox.App = {
    holen: app.holen, senden: app.senden, el, status: (element, text, stufe) => sandbox.Meldungen.zeige(element, text, stufe),
    datum: iso => (iso ? iso.split("-").reverse().join(".") : ""), url: () => "", bestaetigen: realConfirm(context),
    beobachten() {}, textsatz: async () => satz, wahl: async () => ({ rav: true }), kiEinrichten() {},
  };
  for (const name of SCRIPTS) {
    if (fs.existsSync(path.join(SEITEN, name))) vm.runInContext(lies(name), context, { filename: name });
  }
  await settle();
  return { doc, el, timers, app, location, sandbox, session, $: id => doc.getElementById(id) };
}

const called = (node, text) => node.querySelectorAll("button, a").find(b => b.textContent === text);
const part = p => p.$("loeschen-teil");
const group = p => part(p).querySelector('[role="group"]');
const nameOf = (p, node) => node.getAttribute("aria-labelledby").split(" ").map(id => p.$(id).textContent).join(" ");

// ---------- unsent ----------

test("an unsent application has «Bewerbung löschen» with its hint below the end buttons (fails on main)", async () => {
  const p = await page(unsent());
  assert.equal(p.$("beenden-teil").hidden, false);
  assert.equal(p.$("verwerfen").hidden, false);
  assert.equal(part(p).hidden, false);
  const button = called(part(p), "Bewerbung löschen");
  assert.ok(button, "the text button");
  assert.equal(button.tagName, "BUTTON");
  assert.match(part(p).textContent, /Nur solange sie nicht verschickt ist, etwa bei einem doppelten Eintrag\./);
});

test("the click asks in the box; «Behalten» and Esc keep it and return the focus to the button (fails on main)", async () => {
  const p = await page(unsent());
  called(part(p), "Bewerbung löschen").click();
  await settle();
  assert.ok(group(p));
  assert.equal(nameOf(p, group(p)), "Wirklich löschen?");
  assert.match(group(p).textContent, /Sie verschwindet aus der Liste und den Zahlen und bleibt unter Entwürfe\./);
  assert.equal(p.doc.activeElement, called(group(p), "Behalten"));
  called(group(p), "Behalten").click();
  await settle();
  assert.equal(group(p), null);
  assert.equal(p.doc.activeElement, called(part(p), "Bewerbung löschen"));
  called(part(p), "Bewerbung löschen").click();
  await settle();
  const event = press(called(group(p), "Löschen"), "Escape");
  await settle();
  assert.equal(event.defaultPrevented, true);
  assert.equal(group(p), null);
  assert.equal(p.doc.activeElement, called(part(p), "Bewerbung löschen"));
  assert.deepEqual(p.app.calls.filter(([route]) => route === DELETE_ROUTE), []);
});

test("«Löschen» deletes it and goes to the list, which shows the line with «Rückgängig» (fails on main)", async () => {
  const p = await page(unsent());
  called(part(p), "Bewerbung löschen").click();
  await settle();
  called(group(p), "Löschen").click();
  await settle();
  assert.deepEqual(p.app.calls.filter(([route]) => route === DELETE_ROUTE), [[DELETE_ROUTE, { id: "a1" }]]);
  assert.deepEqual(JSON.parse(p.session.get(PENDING)), { token: "t1", bewerbung: unsent() });
  assert.equal(p.location.href, "/bewerbungen");
});

test("a discarded application that was never sent can still be deleted, without end buttons", async () => {
  const p = await page(unsent({ status: "Verworfen" }));
  assert.equal(p.$("beenden-teil").hidden, false);
  assert.equal(p.$("verwerfen").hidden, true);
  assert.equal(p.$("zurueckziehen").hidden, true);
  assert.ok(called(part(p), "Bewerbung löschen"));
});

// ---------- sent ----------

test("a sent application has no delete button, only the reason with «Zurückziehen» (fails on main)", async () => {
  const p = await page(sent());
  assert.equal(p.$("beenden-teil").hidden, false);
  assert.equal(p.$("zurueckziehen").hidden, false);
  assert.equal(p.doc.querySelectorAll("button").filter(b => /löschen/i.test(b.textContent)).length, 0, "no button, not even a disabled one");
  assert.equal(part(p).textContent, `${REASON} ${WITHDRAW}`);
});

test("after an Absage the reason has no second sentence, as there is no «Zurückziehen» (fails on main)", async () => {
  const p = await page(sent({ status: "Absage", absage_am: "2026-12-01" }));
  assert.equal(p.$("beenden-teil").hidden, false);
  assert.equal(p.$("zurueckziehen").hidden, true);
  assert.equal(part(p).textContent, REASON);
});

test("the reason speaks as the text set does: du, and an apprenticeship without the Arbeitsbemühung", async () => {
  const du = await page(sent(), { satz: "stelle-du" });
  assert.equal(part(du).textContent, `${REASON} Mit „Zurückziehen“ beendest du sie.`);
  const apprentice = await page(sent(), { satz: "lehrstelle-du" });
  assert.equal(part(apprentice).textContent, "Verschickte Bewerbungen lassen sich nicht löschen. Mit „Zurückziehen“ beendest du sie.");
});

test("a sent dispatch or an entry in the Job-Room counts as sent at any stage", async () => {
  const p = await page(unsent({ status: "Bewerben", versand: { datum: "2026-11-25", art: "elektronisch", dateien: {} } }));
  assert.equal(called(part(p), "Bewerbung löschen"), undefined);
  assert.match(part(p).textContent, /^Verschickte Bewerbungen lassen sich nicht löschen/);
});

test("the button, its hint and the reason in French and English", async () => {
  const fr = await page(unsent(), { language: "fr" });
  assert.ok(called(part(fr), "Supprimer la candidature"));
  assert.match(part(fr).textContent, /Seulement tant qu'elle n'est pas envoyée, par exemple pour une entrée en double\./);
  const frSent = await page(sent(), { language: "fr" });
  assert.equal(part(frSent).textContent,
    `Une candidature envoyée ne peut pas être supprimée${NBSP}: elle compte comme recherche d'emploi. Pour y mettre fin, utilisez «${NBSP}Retirer${NBSP}».`);
  const enSent = await page(sent(), { language: "en" });
  assert.equal(part(enSent).textContent, "A sent application can't be deleted: it counts as a job search effort. “Withdraw” ends it.");
  const en = await page(unsent(), { language: "en" });
  called(part(en), "Delete application").click();
  await settle();
  assert.equal(nameOf(en, group(en)), "Really delete?");
  assert.ok(called(group(en), "Keep"));
});

test("the page loads the scripts and has the part in the box after the end buttons", () => {
  const html = lies("bewerbung.html");
  const box = html.slice(html.indexOf('id="beenden-teil"'), html.indexOf("</section>", html.indexOf('id="beenden-teil"')));
  assert.ok(box.indexOf('id="zurueckziehen"') < box.indexOf('id="loeschen-teil"'));
  const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map(([, name]) => name);
  assert.ok(scripts.indexOf("loeschen-logik.js") > -1 && scripts.indexOf("loeschen-logik.js") < scripts.indexOf("bewerbung-loeschen.js"));
  assert.ok(scripts.indexOf("bewerbung-loeschen.js") < scripts.indexOf("bewerbung.js"));
});
