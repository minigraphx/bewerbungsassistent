// The card «App entfernen» on Einstellungen (#359, G150, UI/UX ruling of 9.12.2026): app-entfernen.js itself in
// node:vm, on the stand-in DOM and a stand-in app server. Without the route the card stays hidden; the dialog names
// only what is there, focus starts on «Abbrechen», and Esc waits while the removal runs; the result page replaces the
// whole page with the failed parts first, paths in <code> with a button to copy, and the focus on its title. Invented
// paths only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeEvent, createDocument, elOf, fakeTimers, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const ROUTE = "/api/app/entfernen";
const DATA = "/Users/erfunden/Documents/Bewerbungsbegleiter";
const APP_DIR = "/Users/erfunden/Library/Application Support/Bewerbungsbegleiter";
const SCRIPTS = ["texte.js", "app-entfernen-logik.js", "app-entfernen.js"];
const STATE = { art: "macos", vorhanden: { zugang: true, eigenerSchluessel: false, claudeDesktop: true } };

function page({ state = STATE, refuse = false, satz = "stelle-sie", answer } = {}) {
  const document = createDocument();
  const el = elOf(document);
  const card = document.getElementById("app-entfernen");
  card.hidden = true;
  const sent = [];
  const copied = [];
  const statuses = [];
  const timers = fakeTimers();
  let finish;
  const context = {
    document, console, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    navigator: { clipboard: { writeText: text => { copied.push(text); return Promise.resolve(); } } },
    App: {
      el,
      holen: route => (route === ROUTE && !refuse ? Promise.resolve(state) : Promise.reject(new Error("Not Found"))),
      senden: (route, body) => {
        sent.push({ route, body });
        return answer ?? new Promise((resolve, reject) => { finish = { resolve, reject }; });
      },
      status: (element, text, level) => { statuses.push({ text, level }); element.textContent = text; },
      textsatz: () => Promise.resolve(satz),
    },
  };
  context.window = context;
  vm.createContext(context);
  for (const name of SCRIPTS) vm.runInContext(fs.readFileSync(path.join(SEITEN, name), "utf8"), context, { filename: name });
  const $ = id => document.getElementById(id);
  return { document, $, card, sent, copied, statuses, timers, settleWith: () => finish };
}

test("the page has the card last in Erweitert, a danger button, and a dialog with «Abbrechen» first and focused", () => {
  const html = fs.readFileSync(path.join(SEITEN, "einstellungen.html"), "utf8");
  const erweitert = html.slice(html.indexOf('id="bereich-erweitert"'), html.indexOf('id="bereich-ueber"'));
  assert.ok(erweitert.indexOf('id="app-entfernen"') > erweitert.indexOf('id="vorabversionen"'));
  assert.match(erweitert, /<button type="button" class="btn btn--danger" id="entfernen-fragen">App entfernen …<\/button>/);
  assert.match(erweitert, /<dialog class="dialog" id="entfernen-dialog" aria-labelledby="entfernen-titel" aria-describedby="entfernen-intro entfernen-liste entfernen-danach">/);
  assert.match(erweitert, /<p class="dialog__text" id="entfernen-laeuft" role="status" aria-live="polite" tabindex="-1"><\/p>/);
  assert.match(erweitert, /id="entfernen-abbrechen" autofocus>Abbrechen<\/button><button type="button" class="btn btn--danger" id="entfernen-ok">App entfernen<\/button>/);
  assert.ok(html.indexOf("/app-entfernen-logik.js") < html.indexOf("/app-entfernen.js"));
});

test("without the route, as in the plain app and the classic Windows install, the card stays hidden", async () => {
  const { card } = page({ refuse: true });
  await settle();
  assert.equal(card.hidden, true);
});

test("the card shows its hint in the text set, and the dialog lists only what is there", async () => {
  const { $, card } = page({ satz: "stelle-du" });
  await settle();
  assert.equal(card.hidden, false);
  assert.match($("entfernen-hinweis").textContent, /Der Datenordner mit deinen Angaben und Bewerbungen bleibt\./);

  $("entfernen-fragen").click();
  assert.equal($("entfernen-dialog").open, true);
  assert.equal($("entfernen-titel").textContent, "App von diesem Computer entfernen?");
  assert.deepEqual($("entfernen-liste").children.map(item => item.textContent), [
    "Der Zugang zur KI geht. Für eine neue Einrichtung brauchst du wieder einen Einladungscode.",
    "Claude Desktop: Der Eintrag der App geht, deine übrigen Einstellungen dort bleiben. Die Sicherung, die die App vor ihrem ersten Eintrag angelegt hat, wird gelöscht und lässt sich nicht zurückholen.",
    "Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch.",
  ]);
  $("entfernen-abbrechen").click();
  assert.equal($("entfernen-dialog").open, false);
});

test("a keychain the app could not read still warns about the AI access in the dialog", async () => {
  const { $ } = page({ state: { art: "macos", vorhanden: { zugang: false, eigenerSchluessel: false, claudeDesktop: false,
                                                           schluesselbundUnklar: true } } });
  await settle();
  $("entfernen-fragen").click();
  assert.deepEqual($("entfernen-liste").children.map(item => item.textContent), [
    "Der Zugang zur KI im Schlüsselbund geht, falls einer gespeichert ist. Für eine neue Einrichtung brauchen Sie dann wieder einen Einladungscode oder Ihren eigenen API-Schlüssel.",
    "Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch.",
  ]);
});

test("while it runs both buttons are off, Esc waits, and the result page replaces the page with the focus on its title", async () => {
  const { document, $, sent, copied, timers, settleWith } = page();
  await settle();
  $("entfernen-fragen").click();
  $("entfernen-ok").click();
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ route: ROUTE, body: { bestaetigt: true } }]);  // from the page's realm
  assert.equal($("entfernen-ok").disabled, true);
  assert.equal($("entfernen-abbrechen").disabled, true);
  assert.equal($("entfernen-laeuft").textContent, "Wird entfernt …");
  assert.equal(document.activeElement, $("entfernen-laeuft"));  // the buttons are off, so the focus goes to the line
  const esc = new FakeEvent("cancel");
  $("entfernen-dialog").dispatchEvent(esc);
  assert.equal(esc.defaultPrevented, true);
  $("entfernen-ok").click();
  assert.equal(sent.length, 1);

  settleWith().resolve({ art: "macos", entfernt: ["browser", "app-ordner"], nichtEntfernt: ["schluesselbund"],
                         appOrdner: APP_DIR, datenordner: DATA, appimage: null });
  await settle();
  const main = document.body.children[0];
  assert.equal(document.body.children.length, 1);
  const title = main.querySelector("h1");
  assert.equal(title.textContent, "Die App ist entfernt, bis auf einen Teil.");
  assert.equal(document.activeElement, title);
  assert.equal(document.title, title.textContent);
  assert.deepEqual(main.querySelectorAll("h2").map(heading => heading.textContent), ["Nicht entfernt", "Entfernt", "Zum Schluss"]);
  assert.deepEqual(main.querySelectorAll("ul")[1].children.map(item => item.textContent),
                   ["Einstellungen und Protokoll", "Verbindung zur Browser-Erweiterung"]);
  const codes = main.querySelectorAll("code");
  assert.deepEqual(codes.map(code => code.textContent), [DATA]);
  const copy = main.querySelectorAll("button");
  assert.deepEqual(copy.map(button => button.textContent), ["Pfad kopieren"]);
  assert.ok(codes[0].id);
  assert.equal(copy[0].getAttribute("aria-describedby"), codes[0].id);
  const notice = main.querySelector("[role=status]");
  assert.equal(notice.className, "visually-hidden");
  assert.equal(notice.textContent, "");
  copy[0].click();
  assert.deepEqual(copied, [DATA]);
  await settle();
  assert.equal(copy[0].textContent, "Kopiert");
  assert.equal(notice.textContent, "Kopiert.");
  timers.advance(2000);
  assert.equal(copy[0].textContent, "Pfad kopieren");
  assert.equal(main.children.at(-1).textContent, "Die App ist geschlossen. Dieses Fenster können Sie jetzt schliessen.");
});

test("a refused removal closes the dialog, frees the buttons and says why on the card", async () => {
  const { $, statuses, settleWith } = page();
  await settle();
  $("entfernen-fragen").click();
  $("entfernen-ok").click();
  settleWith().reject(new Error("Die App antwortet nicht."));
  await settle();
  assert.equal($("entfernen-dialog").open, false);
  assert.equal($("entfernen-ok").disabled, false);
  assert.equal($("entfernen-laeuft").textContent, "");
  assert.deepEqual(statuses, [{ text: "Die App antwortet nicht.", level: "danger" }]);
});
