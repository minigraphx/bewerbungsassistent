// Pairing on the app pages (#408, G128; docs/design/erweiterung-lokal.md, «Sichtbare Schritte»): every page confirms
// a new extension with its token without a click, and the sidebar chip shows connected, there but not connected, or
// missing. The extension's side is erweiterung/lib/local-app.js (#407). Kennungen are invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sidebar = require("../seiten/sidebar-logic.js");

const PAGES = path.join(__dirname, "..", "seiten");
const KENNUNG = "erfundeneKennung_0123456";
const fromExtension = (art, more = {}) => ({ quelle: "bewerbungsbegleiter-erweiterung", art, ...more });

test("a pairing request of the extension names the kennung the page confirms, nothing else counts", () => {
  assert.equal(sidebar.pairingRequest(fromExtension("kopplung", { kennung: KENNUNG })), KENNUNG);
  for (const kennung of ["kurz", `${KENNUNG}/`, "ä".repeat(20), 42, undefined]) {
    assert.equal(sidebar.pairingRequest(fromExtension("kopplung", { kennung })), null, String(kennung));
  }
  assert.equal(sidebar.pairingRequest(fromExtension("da", { kennung: KENNUNG })), null);
  assert.equal(sidebar.pairingRequest({ quelle: "bewerbungsbegleiter-seite", art: "kopplung", kennung: KENNUNG }), null);
});

test("the chip follows what the extension reports: there, connected, not connected, confirmed", () => {
  const after = (...messages) => messages.reduce(sidebar.extensionState, null);
  assert.equal(after(), null);
  assert.equal(after(fromExtension("da")), "announced");
  assert.equal(after(fromExtension("da"), fromExtension("verbindung", { gekoppelt: false })), "unpaired");
  assert.equal(after(fromExtension("verbindung", { gekoppelt: true }), fromExtension("da")), "connected");
  assert.equal(after(fromExtension("verbindung", { gekoppelt: false }),
                     fromExtension("antwort", { frage: "kopplung-bestaetigt", antwort: { gekoppelt: true } })), "connected");
  assert.equal(after(fromExtension("verbindung", { gekoppelt: false }),
                     fromExtension("antwort", { frage: "kopplung-bestaetigt", antwort: { gekoppelt: false } })), "unpaired");
  assert.equal(after(fromExtension("antwort", { frage: "status", antwort: { gekoppelt: true } })), null);
});

test("once the wait is over: an extension that never reports a pairing is an older one on Native Messaging", () => {
  assert.equal(sidebar.settledExtension(null), "missing");
  assert.equal(sidebar.settledExtension("announced"), "connected");
  assert.equal(sidebar.settledExtension("unpaired"), "unpaired");
  assert.equal(sidebar.settledExtension("connected"), "connected");
});

test("connected, there but not connected (Verbinden reloads), missing (Einrichten): the words of the UI/UX ruling", () => {
  assert.deepEqual(sidebar.extensionView("connected"), { state: "connected", text: "Erweiterung verbunden", action: null });
  assert.deepEqual(sidebar.extensionView("unpaired"), { state: "missing", text: "Erweiterung nicht verbunden", action: "reload" });
  assert.deepEqual(sidebar.extensionView("missing"), { state: "missing", text: "Erweiterung nicht verbunden", action: "setup" });
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "sprachen", "rahmen.json"), "utf8"));
  assert.deepEqual(catalog["Verbinden"], { fr: "Connecter", en: "Connect" });
});

const pairing = require("../seiten/erweiterung-kopplung-logik.js");
test("settings name each pairing by its browser and day, never by what a page could put in", () => {
  assert.deepEqual(pairing.pairingParts({ kennung: KENNUNG, browser: "chrome", seit: "2026-11-23" }),
                   ["Chrome", "verbunden seit 23.11.2026"]);
  assert.deepEqual(pairing.pairingParts({ kennung: KENNUNG, browser: "edge", seit: "2026-01-05" }),
                   ["Edge", "verbunden seit 05.01.2026"]);
  assert.equal(pairing.pairingParts({ kennung: KENNUNG, browser: "<b>Firefox</b>", seit: "2026-01-05" }), null);
  assert.equal(pairing.browserName("andere"), null);
});

test("„App in … öffnen“ for each browser this computer has and no pairing names", () => {
  const found = [{ wert: "standard", gefunden: true }, { wert: "chrome", gefunden: true }, { wert: "edge", gefunden: true }];
  assert.deepEqual(pairing.browsersToOpen(found, []), ["chrome", "edge"]);
  assert.deepEqual(pairing.browsersToOpen(found, [{ browser: "chrome" }]), ["edge"]);
  assert.deepEqual(pairing.browsersToOpen([{ wert: "chrome", gefunden: false }, { wert: "edge", gefunden: true }],
                                          [{ browser: "edge" }]), []);
  assert.deepEqual(pairing.browsersToOpen(null, []), [], "outside the desktop app nothing opens a browser");
});

test("setup step 2: nothing new before 15 seconds, then this browser or the other one", () => {
  const at = (since, more) => pairing.setupStep({ here: null, asking: [], page: "edge", since, now: 20000, ...more });
  assert.equal(at(null).kind, "wait", "no request at all: keep waiting");
  assert.equal(at(10000, { here: "unpaired" }).kind, "wait", "no counter, no text before 15 seconds");
  assert.equal(at(5000, { here: "connected" }).kind, "connected");
  assert.equal(at(5000, { here: "unpaired" }).kind, "same");
  assert.deepEqual(at(5000, { asking: ["chrome"] }), { kind: "other", browser: "chrome" });
  assert.deepEqual(at(5000, { asking: ["edge"] }), { kind: "same" });
  assert.deepEqual(at(5000, { page: "andere", asking: ["edge"] }), { kind: "other", browser: "edge" });
  assert.equal(pairing.SETUP_WAIT_MS, 15000);
});

test("the setup step is done only once the extension is paired, and step 2 opens the other browser there", () => {
  const source = fs.readFileSync(path.join(PAGES, "einrichtung.js"), "utf8");
  assert.match(source, /case "erweiterung": return !info\?\.erweiterung \|\| \(Boolean\(erweiterungGeladen\(\)\) && erweiterungVerbunden\(\)\)/);
  assert.match(source, /erweiterungZustand\(\) !== "bereit" \|\| !erweiterungVerbunden\(\)\) return;/);
  assert.match(source, /senden\("\/api\/app\/browser\/oeffnen", \{ browser, seite: "einrichtung" \}\)/);
  assert.match(source, /Texte\.t\("Erweiterung verbunden\."\)/);
  const page = fs.readFileSync(path.join(PAGES, "einrichtung.html"), "utf8");
  assert.ok(page.indexOf("/erweiterung-kopplung-logik.js") < page.indexOf("/einrichtung.js"));
});

test("„Trennen“ asks in a dialog with a plain button, and the card sets its words only as text", () => {
  const page = fs.readFileSync(path.join(PAGES, "einstellungen.html"), "utf8");
  assert.match(page, /<button type="button" class="btn" id="trennen-ok">Trennen<\/button>/, "normal style, not red");
  assert.match(page, /id="trennen-abbrechen" autofocus>Abbrechen</);
  const script = fs.readFileSync(path.join(PAGES, "erweiterung-kopplungen.js"), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML/);
  assert.match(script, /senden\("\/api\/erweiterung\/trennen", \{ kennung: pairing\.kennung \}\)/);
  assert.match(script, /Texte\.text\("erweiterung\.trennen-text"/);
});

test("every page confirms the pairing with its token and hands the confirmation back through the bridge", () => {
  const source = fs.readFileSync(path.join(PAGES, "sidebar.js"), "utf8");
  assert.match(source, /senden\("\/api\/erweiterung\/kopplung\/bestaetigen", \{ kennung \}\)/);
  assert.match(source, /quelle: "bewerbungsbegleiter-seite", art: "kopplung-bestaetigt", kennung, bestaetigung: answer\.bestaetigung/);
  assert.match(source, /location\.reload\(\)/, "„Verbinden“ loads the page again, which pairs");
  assert.doesNotMatch(source, /innerHTML/);
});
