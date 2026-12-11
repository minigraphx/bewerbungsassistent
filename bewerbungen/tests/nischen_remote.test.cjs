// The switch for remote niche hits outside the region (G125, #390, extends G111), without DOM: when Suche einstellen
// shows it, and the four texts that say «mit Remote» or «ohne Remote» in their variant for the switch turned off.
// Invented terms; the cantons and towns are those of the invented template profile, or far from it.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Anzeige = require("../seiten/suche-anzeige.js");
const Rahmen = require("../seiten/suche-rahmen-logik.js");
const Ertrag = require("../seiten/suche-ertrag-logik.js");

const REGION = { kantone: ["BE", "SO"], orte: ["Bern"], umkreis_km: 20, schweizweit: false, nischen: 2 };
const AUS = { ...REGION, nischen_remote: false };

test("the switch shows only in a job search with niches and chosen cantons", () => {
  assert.equal(Anzeige.nischenSchalter(REGION, false), true);
  assert.equal(Anzeige.nischenSchalter(AUS, false), true);
  assert.equal(Anzeige.nischenSchalter(REGION, true), false, "not for apprenticeships");
  assert.equal(Anzeige.nischenSchalter({ ...REGION, nischen: 0 }, false), false, "not without niches");
  assert.equal(Anzeige.nischenSchalter({ ...REGION, kantone: [], schweizweit: true }, false), false, "not without cantons");
  assert.equal(Anzeige.nischenSchalter(null, false), false);
});

test("the Nischen row keeps its wording while the switch is on, also when the page does not say", () => {
  const an = "Ohne Ort gesucht. Behalten werden Stellen in BE und SO, an Ihren Orten oder mit Remote.";
  assert.equal(Anzeige.nischenText(REGION, false), an);
  assert.equal(Anzeige.nischenText({ ...REGION, nischen_remote: true }, false), an);
});

test("with the switch off the Nischen row leaves out remote work, in the person's form of address", () => {
  assert.equal(Anzeige.nischenText(AUS, false), "Ohne Ort gesucht. Behalten werden Stellen in BE und SO und an Ihren Orten.");
  assert.equal(Anzeige.nischenText(AUS, false, true), "Ohne Ort gesucht. Behalten werden Stellen in BE und SO und an deinen Orten.");
  assert.equal(Anzeige.nischenText({ ...AUS, kantone: [], schweizweit: true }, false), "Ohne Ort gesucht, in der ganzen Schweiz.");
});

test("with the switch off the hint under the cantons says the app keeps no jobs outside them", () => {
  const ohne = "Ohne Auswahl sucht die App in der ganzen Schweiz, Stellen nahe dem Wohnort zuerst.";
  assert.equal(Rahmen.kantoneHinweis(false, 2, false), `${ohne} Nischen sucht die App ohne Ort; Stellen ausserhalb dieser `
    + "Kantone behält sie nicht.");
  assert.equal(Rahmen.kantoneHinweis(false, 2, true), `${ohne} Nischen sucht die App ohne Ort; Stellen ausserhalb dieser `
    + "Kantone behält sie nur, wenn das Inserat Remote nennt.");
  assert.equal(Rahmen.kantoneHinweis(false, 0, false), ohne);
});

const NISCHE = { portal: "", ort: "", ort_name: "", nischen: true, suchen: 30, treffer: 15, neu: 4, ab_note_4: 1, aussortiert: 0,
  ausserhalb_region: 31, ohne_ertrag: false,
  ausserhalb_orte: [{ ort: "Lugano", anzahl: 12 }, { ort: "St. Gallen", anzahl: 7 }], ausserhalb_andere: 12 };

test("with the switch off the caption under the niche row names no remote work", () => {
  assert.equal(Ertrag.ausserhalbOrte(NISCHE, false), "Ausserhalb der Region: Lugano 12, St. Gallen 7, andere 12");
  assert.equal(Ertrag.ausserhalbOrte(NISCHE, true), "Ausserhalb der Region, ohne Remote: Lugano 12, St. Gallen 7, andere 12");
  assert.equal(Ertrag.ausserhalbOrte(NISCHE), "Ausserhalb der Region, ohne Remote: Lugano 12, St. Gallen 7, andere 12");
});

test("with the switch off «Ausserhalb der Region» is explained without remote work", () => {
  const vorher = "Aus den letzten 3 Suchläufen, gezählt wie bei den Suchbegriffen. „Ohne Ort“ sind Suchen ohne Ortsangabe, etwa für die Nischen.";
  assert.equal(Ertrag.ortHinweis(3, true, false, false),
    `${vorher} „Ausserhalb der Region“: Die Stelle liegt ausserhalb Ihrer Kantone und Orte.`);
  assert.equal(Ertrag.ortHinweis(3, true, true, false),
    `${vorher} „Ausserhalb der Region“: Die Stelle liegt ausserhalb deiner Kantone und Orte.`);
  assert.match(Ertrag.ortHinweis(3, true, false, true), /und das Inserat nennt kein Remote\.$/);
  assert.equal(Ertrag.ortHinweis(3, false, false, false), vorher);
});

class FakeElement {
  constructor() { Object.assign(this, { attrs: new Map(), listeners: {}, checked: false, text: "" }); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  get hidden() { return this.attrs.has("hidden"); }
  set hidden(value) { if (value) this.attrs.set("hidden", ""); else this.attrs.delete("hidden"); }
  get textContent() { return this.text; }
  set textContent(value) { this.text = String(value); }
  replaceChildren(...nodes) { this.text = nodes.map(String).join(""); }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  querySelectorAll() { return []; }
  focus() { FakeElement.focused = this; }
}

const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };

/** suche-einstellen.js with the stand-ins it needs; `region` as /api/suche/liste gives it, `senden` the POST. */
async function settingsPage(region, senden) {
  const elements = new Map();
  const events = [];
  const said = [];
  const doc = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new FakeElement()); return elements.get(id); },
    addEventListener() {},
    dispatchEvent(event) { events.push(event.type); },
  };
  const routes = {
    "/api/suche/liste": { art: "stelle", region, einstellungen: { auto_bewerten: false, zuschauen: false }, grenze: 1, portale: [] },
    "/api/suche/rahmen": { pensum: "", ausschluss: [], titel_ausschluss: [], titel_positiv: [], werte: {} },
    "/api/firmen/ausgeschlossen": { firmen: [] },
    "/api/suchbegriffe/schaetzung": { verfuegbar: false },
    "/api/suche/ertrag": { art: "stelle", begriffe: [], orte: [], laeufe: 0 },
  };
  const window = {
    App: { el: () => new FakeElement(), holen: async route => routes[route], senden,
      status: (zeile, text, stufe) => said.push({ zeile, text, stufe }), textsatz: async () => "stelle-sie" },
    Texte: { ...require("../seiten/texte.js"), anwenden: () => {} },
    SucheAnzeige: Anzeige, DotLine: { render: () => [] }, TrefferLogik: { wahlAus: () => "lehrstelle" },
    SuchbegriffeLogik: {}, SucheRahmen: { zeige() {} }, TitelfilterBeispiele: { begriffe() {}, beispiele() {} },
    Suchbegriffe: { zeige() {} }, Suchliste: { portale() {}, pflicht() {}, gruppe() {} }, PortalWahl: { zeige() {} },
    NichtGesucht: { zeige() {} },
    SucheErtrag: { zeige() {} }, DoppeltGesucht: { lade() {} }, OrteHinweise: { lade() {} },
  };
  const context = { window, document: doc, console, setTimeout, CustomEvent: class { constructor(type) { this.type = type; } } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "seiten", "suche-einstellen.js"), "utf8"), context);
  await settle();
  const schalter = doc.getElementById("nischen-remote-schalter");
  const umschalten = async () => {
    schalter.checked = !schalter.checked;
    for (const handler of schalter.listeners.change || []) handler({ target: schalter });
    await settle();
  };
  const zurueck = doc.getElementById("nischen-remote-zurueck");
  const zuruecksetzen = async () => {
    for (const handler of zurueck.listeners.click || []) handler({ target: zurueck });
    await settle();
  };
  FakeElement.focused = null;
  return { section: doc.getElementById("nischen-remote"), schalter, umschalten, events, said, zurueck, zuruecksetzen,
    hinweis: doc.getElementById("nischen-remote-hinweis"), nischenText: doc.getElementById("nischen-text"),
    focused: () => FakeElement.focused };
}

test("the page shows the switch where it applies, set as the profile says", async () => {
  const an = await settingsPage(REGION, async () => ({}));
  assert.equal(an.section.hidden, false);
  assert.equal(an.schalter.checked, true);
  const aus = await settingsPage(AUS, async () => ({}));
  assert.equal(aus.schalter.checked, false);
  const ohneKantone = await settingsPage({ ...REGION, kantone: [], schweizweit: true }, async () => ({}));
  assert.equal(ohneKantone.section.hidden, true);
});

test("switching saves through the card route and reloads the page, a refusal puts the switch back", async () => {
  const sent = [];
  const page = await settingsPage(REGION, async (route, body) => { sent.push([route, body]); return {}; });
  await page.umschalten();
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [["/api/suche/rahmen", { nischen_remote: false }]]);  // from the page's realm
  assert.deepEqual(page.events, ["suchprofil-geaendert"]);
  assert.deepEqual(page.said.map(m => [m.text, m.stufe]), [["Gespeichert. Gilt ab der nächsten Suche.", "ok"]]);

  const refused = await settingsPage(REGION, async () => { throw new Error("Zuerst Meine Angaben abschliessen."); });
  await refused.umschalten();
  assert.equal(refused.schalter.checked, true);
  assert.deepEqual(refused.events, []);
  assert.deepEqual(refused.said.map(m => [m.text, m.stufe]), [["Nicht gespeichert. Zuerst Meine Angaben abschliessen.", "fehler"]]);
});

test("Suche einstellen has the switch in its own section Nischen under Erweitert, after Titelfilter and before Ablauf", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "seiten", "suche-einstellen.html"), "utf8");
  const erweitert = html.slice(html.indexOf('<details id="erweitert"'));
  const titelfilter = erweitert.indexOf('id="titelfilter"');
  const nischen = erweitert.indexOf('<section id="nischen-remote"');
  const ablauf = erweitert.indexOf('aria-labelledby="ablauf-titel"');
  assert.ok(titelfilter > 0 && titelfilter < nischen && nischen < ablauf);
  const teil = erweitert.slice(nischen, ablauf);
  assert.match(teil, /<h3 id="nischen-remote-titel">Nischen<\/h3>/);
  assert.match(teil, /<label class="switch"><input type="checkbox" role="switch" id="nischen-remote-schalter"/);
  assert.match(teil, /Nischen-Treffer ausserhalb der Region behalten, wenn das Inserat Remote nennt<\/span><\/label>/);
  assert.match(teil, /<section id="nischen-remote"[^>]* hidden>/, "hidden until the page knows it applies");
});

test("the hint stands outside the label in its own element that describes the switch, with the reset after it (G153)", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "seiten", "suche-einstellen.html"), "utf8");
  const teil = html.slice(html.indexOf('<section id="nischen-remote"'), html.indexOf('id="nischen-remote-meldung"'));
  assert.match(teil, /id="nischen-remote-schalter" aria-describedby="nischen-remote-hinweis"/);
  const label = teil.slice(teil.indexOf("<label"), teil.indexOf("</label>"));
  assert.doesNotMatch(label, /search__hint|id="nischen-remote-hinweis"/, "the hint is not part of the switch's name");
  // the description is the span with the sentences only, so the reset's label is not read as part of it
  assert.match(teil, /<span id="nischen-remote-hinweis"><\/span> <button type="button" class="link switch__action" id="nischen-remote-zurueck" hidden>Wie im Suchprofil<\/button>/);
  for (const name of fs.readdirSync(path.join(__dirname, "..", "sprachen"))) {
    const katalog = fs.readFileSync(path.join(__dirname, "..", "sprachen", name), "utf8");
    assert.doesNotMatch(katalog, /Gilt auch, wenn das Suchprofil Remote ausschliesst/, `old hint left in ${name}`);
  }
});

// G153: the four states of the hint (UI/UX 11.12.2026), as /api/suche/liste gives the region
const JA = { ...REGION, nischen_remote: true, nischen_remote_profil: "ja", nischen_remote_gewaehlt: false };
const FEHLT = { ...REGION, nischen_remote: true, nischen_remote_profil: "", nischen_remote_gewaehlt: false };
const NEIN = { ...REGION, nischen_remote: false, nischen_remote_profil: "nein", nischen_remote_gewaehlt: false };
const NEIN_BEHALTEN = { ...NEIN, nischen_remote: true, nischen_remote_gewaehlt: true };
const JA_AUS = { ...JA, nischen_remote: false, nischen_remote_gewaehlt: true };

test("the hint says why the profile sets the switch, or that it is the person's own choice", () => {
  assert.equal(Anzeige.nischenHinweis(JA), "Voreingestellt an, weil Ihr Suchprofil Remote zulässt. Ausgeschaltet sortiert "
    + "die App sie aus wie andere Treffer ausserhalb der Region.");
  assert.equal(Anzeige.nischenHinweis(FEHLT), "Voreingestellt an, weil Ihr Suchprofil Remote nicht ausschliesst. "
    + "Ausgeschaltet sortiert die App sie aus wie andere Treffer ausserhalb der Region.");
  assert.equal(Anzeige.nischenHinweis(NEIN), "Voreingestellt aus, weil Ihr Suchprofil Remote ausschliesst. Eingeschaltet "
    + "behält die App sie trotzdem.");
  assert.equal(Anzeige.nischenHinweis(NEIN_BEHALTEN), "Von Ihnen gewählt. Nach Ihrem Suchprofil wäre der Schalter aus.");
  assert.equal(Anzeige.nischenHinweis(JA_AUS), "Von Ihnen gewählt. Nach Ihrem Suchprofil wäre der Schalter an.");
  assert.equal(Anzeige.nischenHinweis({ ...JA_AUS, nischen_remote_profil: "nein" }),
    "Von Ihnen gewählt. Nach Ihrem Suchprofil wäre der Schalter aus.", "an own choice equal to the profile is still own");
});

test("the hint in the du form", () => {
  assert.match(Anzeige.nischenHinweis(JA, true), /^Voreingestellt an, weil dein Suchprofil Remote zulässt\./);
  assert.match(Anzeige.nischenHinweis(FEHLT, true), /^Voreingestellt an, weil dein Suchprofil Remote nicht ausschliesst\./);
  assert.match(Anzeige.nischenHinweis(NEIN, true), /^Voreingestellt aus, weil dein Suchprofil Remote ausschliesst\./);
  assert.equal(Anzeige.nischenHinweis(JA_AUS, true), "Von dir gewählt. Nach deinem Suchprofil wäre der Schalter an.");
});

test("after a toggle or a reset the region reads as the next list would give it", () => {
  assert.deepEqual(Anzeige.nischenNach(JA, false), JA_AUS, "off is always an own choice");
  assert.deepEqual(Anzeige.nischenNach(JA_AUS, true), JA, "on where the profile keeps them writes no line");
  assert.deepEqual(Anzeige.nischenNach(NEIN, true), NEIN_BEHALTEN);
  assert.deepEqual(Anzeige.nischenNach(NEIN_BEHALTEN, null), NEIN);
  assert.deepEqual(Anzeige.nischenNach(JA_AUS, null), JA);
  assert.equal(Anzeige.nischenZurueck(NEIN), "Wieder wie im Suchprofil: aus.");
  assert.equal(Anzeige.nischenZurueck(JA), "Wieder wie im Suchprofil: an.");
});

for (const [name, region, an, hinweis, zurueck] of [
  ["a1 «Remote: ja»", JA, true, /^Voreingestellt an, weil Ihr Suchprofil Remote zulässt\./, false],
  ["a2 no Remote line", FEHLT, true, /^Voreingestellt an, weil Ihr Suchprofil Remote nicht ausschliesst\./, false],
  ["b «Remote: nein»", NEIN, false, /^Voreingestellt aus, weil Ihr Suchprofil Remote ausschliesst\./, false],
  ["c own choice", NEIN_BEHALTEN, true, /^Von Ihnen gewählt\. Nach Ihrem Suchprofil wäre der Schalter aus\.$/, true],
]) {
  test(`the page shows state ${name}: switch, hint and reset`, async () => {
    const page = await settingsPage(region, async () => ({}));
    assert.equal(page.schalter.checked, an);
    assert.match(page.hinweis.textContent, hinweis);
    assert.equal(page.zurueck.hidden, !zurueck);
  });
}

test("«Wie im Suchprofil» removes the own choice, says so and puts the focus on the switch (c to b)", async () => {
  const sent = [];
  const page = await settingsPage(NEIN_BEHALTEN, async (route, body) => { sent.push([route, body]); return {}; });
  assert.equal(page.nischenText.textContent, "Ohne Ort gesucht. Behalten werden Stellen in BE und SO, an Ihren Orten oder mit Remote.");
  await page.zuruecksetzen();
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [["/api/suche/rahmen", { nischen_remote: null }]]);
  assert.equal(page.schalter.checked, false);
  assert.match(page.hinweis.textContent, /^Voreingestellt aus, weil Ihr Suchprofil Remote ausschliesst\./);
  assert.equal(page.zurueck.hidden, true);
  assert.equal(page.focused(), page.schalter, "never the body");
  assert.deepEqual(page.said.map(m => [m.text, m.stufe]), [["Wieder wie im Suchprofil: aus.", "ok"]]);
  assert.equal(page.nischenText.textContent, "Ohne Ort gesucht. Behalten werden Stellen in BE und SO und an Ihren Orten.",
    "the Nischen row follows at once");
});

test("a toggle redraws the Nischen row and the hint at once", async () => {
  const page = await settingsPage(JA, async () => ({}));
  await page.umschalten();
  assert.equal(page.nischenText.textContent, "Ohne Ort gesucht. Behalten werden Stellen in BE und SO und an Ihren Orten.");
  assert.equal(page.hinweis.textContent, "Von Ihnen gewählt. Nach Ihrem Suchprofil wäre der Schalter an.");
  assert.equal(page.zurueck.hidden, false);
  await page.umschalten();
  assert.equal(page.nischenText.textContent, "Ohne Ort gesucht. Behalten werden Stellen in BE und SO, an Ihren Orten oder mit Remote.");
  assert.match(page.hinweis.textContent, /^Voreingestellt an, weil Ihr Suchprofil Remote zulässt\./);
  assert.equal(page.zurueck.hidden, true);
});

test("a refused reset leaves the switch and the choice as they were", async () => {
  const page = await settingsPage(NEIN_BEHALTEN, async () => { throw new Error("Zuerst Meine Angaben abschliessen."); });
  await page.zuruecksetzen();
  assert.equal(page.schalter.checked, true);
  assert.equal(page.zurueck.hidden, false);
  assert.deepEqual(page.said.map(m => [m.text, m.stufe]), [["Nicht gespeichert. Zuerst Meine Angaben abschliessen.", "fehler"]]);
});
