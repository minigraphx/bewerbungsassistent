// «KI verwenden» and «KI-Funktionen» under Einstellungen (G134, #598, UI/UX ruling of 11.12.2026): the cards in the
// page, the words without DOM in de, fr and en with Sie and du, and ki-verwenden.js itself in node:vm on the stand-in
// DOM against a stand-in server that answers like routes_ai.settings_save. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeEvent, createDocument, elOf, settle } = require("./fake_dom.cjs");
const Texte = require("../seiten/texte.js");
const L = require("../seiten/ki-verwenden-logik.js");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const read = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const html = read("einstellungen.html");
const KEYS = ["vorbefuellen", "suche", "bewerten", "entwuerfe", "anschreiben_pruefen", "lebenslauf", "formulare",
  "weitere_seiten", "fragen"];
const NAMES = ["Angaben vorbefüllen", "Suche verbessern", "Stellen bewerten", "Entwürfe für Anschreiben und Dossier",
  "Anschreiben prüfen", "Vorschläge für den Lebenslauf", "Formulare ausfüllen", "Weitere Seiten", "Fragen an die KI"];

/** A state as GET /api/ki/status and POST /api/ki/einstellungen give it (routes_ai._settings_fields). */
function state(mode, off = [], saved = mode === L.CUSTOM) {
  const on = key => mode === L.ON || (mode === L.CUSTOM && !off.includes(key));
  return { ki_einstellungen: { modus: mode, ausgeschaltet: off, benutzerdefiniert_gespeichert: saved },
           funktionen: Object.fromEntries(KEYS.map(key => [key, on(key)])) };
}

/** The server's rule (ai_settings._chosen): a mode without a list keeps or brings back the saved set. */
function serverAnswer(current, body) {
  const custom = body.ausgeschaltet !== undefined || current.ki_einstellungen.benutzerdefiniert_gespeichert;
  let off = body.ausgeschaltet ?? current.ki_einstellungen.ausgeschaltet;
  if (body.ausgeschaltet === undefined && !current.ki_einstellungen.benutzerdefiniert_gespeichert && body.modus === L.CUSTOM) {
    off = KEYS.filter(key => !current.funktionen[key]);
  }
  return state(body.modus, off, custom || body.modus === L.CUSTOM);
}

function inLanguage(language, run) {
  if (language === "de") return run();
  const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) saetze[key.slice("texte:".length)] = entry[language];
    else texte[key] = entry[language];
  }
  Texte.setzeSprache(language, { sprache: language, texte, saetze });
  try { return run(); } finally { Texte.setzeSprache(); }
}

// ---------- The page ----------

const panel = id => html.slice(html.indexOf(`id="bereich-${id}"`), html.indexOf('class="settings__panel"', html.indexOf(`id="bereich-${id}"`) + 1));

test("«KI verwenden» is the first card of «KI, Budget und Sprache», before «Einwilligung»", () => {
  const ki = panel("ki");
  const cards = [...ki.matchAll(/<section class="card" id="([\w-]+)"/g)].map(found => found[1]);
  assert.equal(cards[0], "ki-verwenden");
  assert.ok(cards.indexOf("ki-verwenden") < cards.indexOf("einwilligung"));
  assert.match(ki, /<legend class="visually-hidden">KI verwenden<\/legend>/);
  assert.deepEqual([...ki.matchAll(/name="ki-modus" value="(\w+)"/g)].map(found => found[1]), ["an", "aus", "benutzerdefiniert"]);
  for (const line of ["Die KI hilft überall, wo die App sie anbietet.",
    "Es geht nichts an die KI, und es entstehen keine KI-Kosten. Die App funktioniert ohne sie.",
    "Sie wählen unter «Erweitert», welche Funktionen die KI nutzen."]) assert.ok(ki.includes(line), line);
  assert.match(ki, /<a href="#ki-funktionen" id="ki-funktionen-waehlen">Funktionen wählen<\/a>/);
});

test("«KI-Funktionen» stands in «Erweitert» with one box per feature in the order of the work, none disabled", () => {
  const erweitert = panel("erweitert");
  assert.match(erweitert, /<h2 id="ki-funktionen-titel" tabindex="-1">KI-Funktionen<\/h2>/);
  assert.deepEqual([...erweitert.matchAll(/name="ki-funktion" value="(\w+)"/g)].map(found => found[1]), KEYS);
  assert.deepEqual(L.FEATURES, KEYS);
  assert.deepEqual(KEYS.map(L.name), NAMES);
  for (const name of NAMES) assert.ok(erweitert.includes(` ${name}</label>`), name);
  assert.ok(!/disabled/.test(panel("ki").slice(0, panel("ki").indexOf('id="zugang"'))) && !/name="ki-funktion"[^>]*disabled/.test(erweitert));
  assert.ok(erweitert.includes("Weitere Seiten: nur mit eigenem API-Schlüssel."));
  assert.equal(L.view(state(L.ON), { ownKey: false }).boxes.find(box => box.key === "weitere_seiten").box, false);
  assert.equal(L.view(state(L.ON), { ownKey: true }).boxes.find(box => box.key === "weitere_seiten").box, true);
});

test("the hints of the ruling stand under each feature, with Sie and du", () => {
  const hints = {
    "einstellungen.ki-vorbefuellen": ["Die KI liest Ihren Lebenslauf und schlägt Angaben vor; Sie prüfen sie.",
      "Die KI liest deinen Lebenslauf und schlägt Angaben vor; du prüfst sie."],
    "einstellungen.ki-fragen": ["Fragen zur App und zu Ihren Unterlagen stellen.", "Fragen zur App und zu deinen Unterlagen stellen."],
    "einstellungen.ki-einwilligung-bleibt": ["Die Einwilligung bleibt bestehen; widerrufen können Sie sie in der Karte «Einwilligung».",
      "Die Einwilligung bleibt bestehen; widerrufen kannst du sie in der Karte «Einwilligung»."],
  };
  for (const [key, [sie, du]] of Object.entries(hints)) {
    assert.equal(Texte.text(key, "stelle-sie"), sie);
    assert.equal(Texte.text(key, "stelle-du"), du);
    assert.match(html, new RegExp(`data-text="${key}"[^>]*>${sie.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`), key);
  }
  assert.ok(html.includes("Noten für Treffer und Bewerbungen, auch «Alle prüfen» und Seiten, die die Erweiterung prüft."));
});

// ---------- The words ----------

test("each mode has its own status line, and «Benutzerdefiniert» gives the count", () => {
  assert.equal(L.modeLine(state(L.ON)), "KI an: alle Funktionen.");
  assert.equal(L.modeLine(state(L.OFF)), "KI aus: Es geht nichts mehr an die KI.");
  assert.equal(L.modeLine(state(L.CUSTOM, ["fragen", "bewerten"]), { ownKey: true }), "Benutzerdefiniert: 7 von 9 Funktionen an.");
  assert.equal(L.countLine(state(L.CUSTOM, ["fragen"]), { ownKey: true }), "8 von 9 Funktionen an.");
});

// UI/UX, 11.12.2026: the count says what the person sees; without an own key «Weitere Seiten» has no box and no place in it
test("without an own API key the count leaves out «Weitere Seiten», with one the total is nine", () => {
  const twoOff = state(L.CUSTOM, ["fragen", "bewerten"]);
  assert.equal(L.countLine(twoOff, { ownKey: false }), "6 von 8 Funktionen an.");
  assert.equal(L.modeLine(twoOff, { ownKey: false }), "Benutzerdefiniert: 6 von 8 Funktionen an.");
  assert.equal(L.countLine(twoOff, { ownKey: true }), "7 von 9 Funktionen an.");
  assert.equal(L.countLine(state(L.CUSTOM, ["weitere_seiten"]), { ownKey: false }), "8 von 8 Funktionen an.");
  const onlyOtherSites = state(L.CUSTOM, KEYS.filter(key => key !== "weitere_seiten"));
  assert.equal(L.countLine(onlyOtherSites, { ownKey: false }), "0 von 8 Funktionen an.");
  const view = L.view(twoOff, { ownKey: false });
  assert.deepEqual([view.count, view.total], [6, 8]);
  inLanguage("fr", () => assert.equal(L.countLine(twoOff, { ownKey: false }), "6 fonctions sur 8 activées."));
  inLanguage("en", () => assert.equal(L.modeLine(twoOff, { ownKey: false }), "Custom: 6 of 8 features on."));
});

test("in French and English one feature and none read in the singular", () => {
  const one = state(L.CUSTOM, KEYS.slice(1));
  const none = state(L.CUSTOM, KEYS);
  inLanguage("fr", () => {
    assert.equal(L.modeLine(one, { ownKey: true }), "Personnalisée\u00a0: 1 fonction sur 9 activée.");
    assert.equal(L.modeLine(none, { ownKey: true }), "Personnalisée\u00a0: 0 fonction sur 9 activée.");
    assert.equal(L.countLine(state(L.CUSTOM, ["fragen"]), { ownKey: true }), "8 fonctions sur 9 activées.");
    assert.equal(L.toggleLine("fragen", false, true), "Personnalisée\u00a0: la fonction «\u00a0Questions à l'IA\u00a0» est désactivée.");
  });
  inLanguage("en", () => {
    assert.equal(L.modeLine(one, { ownKey: true }), "Custom: 1 of 9 features on.");
    assert.equal(L.modeLine(state(L.OFF)), "AI off: nothing goes to the AI any more.");
    assert.equal(L.toggleLine("bewerten", true, false), "“Rating jobs” is on.");
  });
});

test("a box says its feature, and says «Benutzerdefiniert» when it moved the choice", () => {
  assert.equal(L.toggleLine("fragen", true, false), "«Fragen an die KI» ist an.");
  assert.equal(L.toggleLine("fragen", false, false), "«Fragen an die KI» ist aus.");
  assert.equal(L.toggleLine("bewerten", false, true), "Benutzerdefiniert: «Stellen bewerten» ist aus.");
  assert.equal(L.toggleLine("bewerten", true, true), "Benutzerdefiniert: «Stellen bewerten» ist an.");
});

test("a box under «An» or «Aus» sends «Benutzerdefiniert» with what is on now and the one change", () => {
  assert.deepEqual(L.toggleBody(state(L.ON), "fragen", false), { modus: "benutzerdefiniert", ausgeschaltet: ["fragen"] });
  assert.deepEqual(L.toggleBody(state(L.OFF), "bewerten", true),
                   { modus: "benutzerdefiniert", ausgeschaltet: KEYS.filter(key => key !== "bewerten") });
  assert.deepEqual(L.modeBody(L.CUSTOM), { modus: "benutzerdefiniert" });
});

test("the boxes always show the real state: all ticked under «An», none under «Aus»", () => {
  assert.ok(L.view(state(L.ON)).boxes.every(box => box.checked));
  assert.ok(L.view(state(L.OFF, ["fragen"], true)).boxes.every(box => !box.checked));
  assert.deepEqual(L.view(state(L.CUSTOM, ["fragen"])).boxes.filter(box => !box.checked).map(box => box.key), ["fragen"]);
});

test("without consent the card says the app asks first; under «Aus» that the consent stays", () => {
  assert.equal(L.view(state(L.ON), { consent: false }).consentNeeded, true);
  assert.equal(L.view(state(L.ON), { consent: true }).consentNeeded, false);
  assert.equal(L.view(state(L.OFF), { consent: true }).consentKept, true);
  assert.equal(L.view(state(L.OFF), { consent: false }).consentNeeded, false);
});

// ---------- ki-verwenden.js on the stand-in DOM ----------

function page({ start = state(L.ON), status: extra = { eingerichtet: true, eigener_schluessel: false, einwilligung: { erteilt: true } },
                refuse = false, hash = "" } = {}) {
  const document = createDocument();
  const el = elOf(document);
  const input = (type, name, value) => {
    const made = el("input", { type, name, value });
    document.body.append(made);
    return made;
  };
  const radios = ["an", "aus", "benutzerdefiniert"].map(value => input("radio", "ki-modus", value));
  const boxes = Object.fromEntries(KEYS.map(key => [key, input("checkbox", "ki-funktion", key)]));
  document.getElementById("ki-funktionen-titel").setAttribute("tabindex", "-1");
  const sent = [];  // plain copies: the page's objects come from another realm
  const windowListeners = {};
  let current = start;
  const context = {
    document, console, location: { hash },
    addEventListener: (type, handler) => { (windowListeners[type] ||= []).push(handler); },
    Meldungen: { clearInputError() {}, showFailure: (row, field, fehler) => { row.textContent = fehler.message; } },
    App: {
      el,
      holen: () => Promise.resolve({ ...current, ...extra }),
      senden: (route, body) => {
        sent.push(JSON.parse(JSON.stringify({ route, body })));
        if (refuse) return Promise.reject(Object.assign(new Error("Die Einstellung liess sich nicht speichern."), { status: 500 }));
        current = serverAnswer(current, body);
        return Promise.resolve(current);
      },
      status: (element, text) => { element.textContent = text; },
    },
  };
  context.window = context;
  vm.createContext(context);
  for (const name of ["texte.js", "ki-verwenden-logik.js", "ki-verwenden.js"]) {
    vm.runInContext(read(name), context, { filename: name });
  }
  const $ = id => document.getElementById(id);
  const choose = radio => { radio.checked = true; radio.dispatchEvent(new FakeEvent("change")); };
  const turn = (box, on) => { box.checked = on; box.dispatchEvent(new FakeEvent("change")); };
  const hashTo = hash => { context.location.hash = hash; for (const handler of windowListeners.hashchange || []) handler(); };
  return { document, $, radios, boxes, sent, choose, turn, hashTo };
}

test("the card shows the stored mode and the boxes their features", async () => {
  const { radios, boxes, $ } = page({ start: state(L.CUSTOM, ["fragen"]) });
  await settle();
  assert.deepEqual(radios.map(radio => radio.checked), [false, false, true]);
  assert.equal(boxes.fragen.checked, false);
  assert.equal(boxes.bewerten.checked, true);
  assert.equal($("ki-anzahl-zeile").hidden, false);
  assert.equal($("ki-anzahl").textContent, "7 von 8 Funktionen an.");
});

/** What the card «KI-Funktionen» shows: the boxes not hidden behind the line for «Weitere Seiten», and the ticked ones. */
function shownBoxes({ boxes, $ }) {
  const shown = KEYS.filter(key => !$(`ki-funktion-${key}-box`).hidden);
  return { shown: shown.length, ticked: shown.filter(key => boxes[key].checked).length };
}

test("the count says the ticked and shown boxes, without and with an own API key", async () => {
  const without = page({ start: state(L.CUSTOM, ["fragen", "bewerten"]) });
  await settle();
  const seen = shownBoxes(without);
  assert.deepEqual(seen, { shown: 8, ticked: 6 });
  assert.equal(without.$("ki-anzahl").textContent, `${seen.ticked} von ${seen.shown} Funktionen an.`);
  without.turn(without.boxes.lebenslauf, false);
  await settle();
  assert.equal(without.$("ki-anzahl").textContent, "5 von 8 Funktionen an.");

  const withKey = page({ start: state(L.CUSTOM, ["fragen", "bewerten"]),
                         status: { eingerichtet: true, eigener_schluessel: true, einwilligung: { erteilt: true } } });
  await settle();
  assert.deepEqual(shownBoxes(withKey), { shown: 9, ticked: 7 });
  assert.equal(withKey.$("ki-anzahl").textContent, "7 von 9 Funktionen an.");
});

test("choosing «Aus» saves at once, says so, unticks every box and keeps the consent", async () => {
  const { radios, boxes, sent, $ } = page();
  await settle();
  radios[1].checked = true;
  radios[1].dispatchEvent(new FakeEvent("change"));
  await settle();
  assert.deepEqual(sent, [{ route: "/api/ki/einstellungen", body: { modus: "aus" } }]);
  assert.equal($("ki-verwenden-meldung").textContent, "KI aus: Es geht nichts mehr an die KI.");
  assert.ok(Object.values(boxes).every(box => !box.checked));
  assert.equal($("ki-anzahl-zeile").hidden, true);
  assert.equal($("ki-einwilligung-bleibt").hidden, false);
  assert.ok(radios.every(radio => !radio.disabled));
});

test("a box under «An» switches the choice to «Benutzerdefiniert» and says which feature is off", async () => {
  const { radios, boxes, sent, turn, $ } = page();
  await settle();
  turn(boxes.fragen, false);
  await settle();
  assert.deepEqual(sent[0].body, { modus: "benutzerdefiniert", ausgeschaltet: ["fragen"] });
  assert.equal($("ki-funktionen-meldung").textContent, "Benutzerdefiniert: «Fragen an die KI» ist aus.");
  assert.equal(radios[2].checked, true);
  assert.equal(boxes.fragen.checked, false);

  turn(boxes.fragen, true);
  await settle();
  assert.equal($("ki-funktionen-meldung").textContent, "«Fragen an die KI» ist an.");
});

test("«Benutzerdefiniert» the first time keeps every feature as it was, later it brings back the saved set", async () => {
  const { radios, boxes, choose, turn, $ } = page();
  await settle();
  choose(radios[2]);
  await settle();
  assert.ok(Object.values(boxes).every(box => box.checked));
  assert.equal($("ki-verwenden-meldung").textContent, "Benutzerdefiniert: 8 von 8 Funktionen an.");

  turn(boxes.bewerten, false);
  await settle();
  choose(radios[0]);
  await settle();
  assert.ok(Object.values(boxes).every(box => box.checked));
  choose(radios[2]);
  await settle();
  assert.equal(boxes.bewerten.checked, false);
  assert.equal($("ki-verwenden-meldung").textContent, "Benutzerdefiniert: 7 von 8 Funktionen an.");
});

test("«Benutzerdefiniert» first chosen from «Aus» starts with every feature off", async () => {
  const { radios, boxes, choose, $ } = page({ start: state(L.OFF, [], false) });
  await settle();
  choose(radios[2]);
  await settle();
  assert.ok(Object.values(boxes).every(box => !box.checked));
  assert.equal($("ki-verwenden-meldung").textContent, "Benutzerdefiniert: 0 von 8 Funktionen an.");
});

test("a refused save shows the reason and the state the server last sent", async () => {
  const { radios, choose, $ } = page({ refuse: true });
  await settle();
  choose(radios[1]);
  await settle();
  assert.equal($("ki-verwenden-meldung").textContent, "Die Einstellung liess sich nicht speichern.");
  assert.deepEqual(radios.map(radio => radio.checked), [true, false, false]);
});

test("«Funktionen wählen» puts the focus on the heading of «KI-Funktionen»", async () => {
  const { document, hashTo, $ } = page({ start: state(L.CUSTOM, ["fragen"]) });
  await settle();
  hashTo("#ki-funktionen");
  assert.equal(document.activeElement, $("ki-funktionen-titel"));

  document.activeElement = null;
  $("ki-funktionen-waehlen").click();  // the same anchor again fires no hashchange
  assert.equal(document.activeElement, $("ki-funktionen-titel"));
});

test("a page's «In den Einstellungen ändern» leads to that feature's box, once the card is drawn (#599)", async () => {
  const { document, boxes } = page({ start: state(L.CUSTOM, ["bewerten"]), hash: "#ki-funktion-bewerten" });
  await settle();
  assert.equal(document.activeElement, boxes.bewerten);
});

test("the anchor of a feature focuses its box on a later hashchange too", async () => {
  const { document, boxes, hashTo } = page({ start: state(L.CUSTOM, ["fragen"]) });
  await settle();
  hashTo("#ki-funktion-fragen");
  assert.equal(document.activeElement, boxes.fragen);
});

test("without an own API key the anchor of «Weitere Seiten» focuses the heading, for it has no box", async () => {
  const { document, $ } = page({ start: state(L.CUSTOM, ["weitere_seiten"]), hash: "#ki-funktion-weitere_seiten" });
  await settle();
  assert.equal(document.activeElement, $("ki-funktionen-titel"));
});

test("without an own API key «Weitere Seiten» is a line of text, not a box", async () => {
  const { $ } = page();
  await settle();
  assert.equal($("ki-funktion-weitere_seiten-box").hidden, true);
  assert.equal($("ki-funktion-weitere_seiten-ohne").hidden, false);

  const withKey = page({ status: { eingerichtet: true, eigener_schluessel: true, einwilligung: { erteilt: false } } });
  await settle();
  assert.equal(withKey.$("ki-funktion-weitere_seiten-box").hidden, false);
  assert.equal(withKey.$("ki-funktion-weitere_seiten-ohne").hidden, true);
  assert.equal(withKey.$("ki-einwilligung-fehlt").hidden, false);
});
