// Pairing on the app pages (#408, G128; docs/design/erweiterung-lokal.md, «Sichtbare Schritte»): every page confirms
// a new extension with its token without a click, and the sidebar chip shows connected, there but not connected, or
// missing. The extension's side is erweiterung/lib/local-app.js (#407). Kennungen are invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sidebar = require("../seiten/sidebar-logic.js");
const { SKIP, measure } = require("./page_layout.cjs");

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

// The UI/UX ruling on the first build of #408
const readCatalog = name => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "sprachen", name), "utf8"));

test("the settings card says its state only with the pairings, without the old line and its dot", () => {
  const page = fs.readFileSync(path.join(PAGES, "einstellungen.html"), "utf8");
  assert.doesNotMatch(page, /erweiterung-stand|settings__state/);
  assert.match(page, /id="kopplungen-leer" hidden>Noch keine Erweiterung verbunden\.</);
  assert.doesNotMatch(fs.readFileSync(path.join(PAGES, "einstellungen.js"), "utf8"), /erweiterung-stand/);
  const catalog = readCatalog("einstellungen.json");
  for (const old of ["Die Erweiterung ist verbunden.", "Die Erweiterung ist nicht verbunden.", "Die App fragt nach der Erweiterung …"]) {
    assert.equal(catalog[old], undefined, old);
  }
});

// UI/UX ruling 7.12.2026 on #522: «Trennen» stays on one line, «App in … öffnen» wraps like every quiet button and
// stays inside its card on a narrow window. Built as erweiterung-kopplungen.js builds them, words from the catalog.
const NARROW_SETTINGS_PX = 320;
const PAIRING_WORDS = (() => {
  const catalog = readCatalog("einstellungen.json");
  const of = (german, language) => (language === "de" ? german : catalog[german][language]);
  return ["de", "fr", "en"].map((language) => ({
    language,
    part: of("Trennen", language),
    open: of("App in {browser} öffnen", language).replace("{browser}", "Microsoft Edge"),
  }));
})();

const PAIRINGS_LAYOUT = `
  const card = document.getElementById("kopplungen-karte");
  for (let node = card; node; node = node.parentElement) node.hidden = false;
  for (const id of ["kopplungen", "kopplungen-oeffnen-gruppe"]) document.getElementById(id).hidden = false;
  const quiet = (text, language) => el("button", { type: "button", class: "btn btn--quiet btn--sm", lang: language }, text);
  for (const words of ${JSON.stringify(PAIRING_WORDS)}) {
    document.getElementById("kopplungen").append(el("li", { class: "pairings__row" },
      el("span", { class: "pairings__text" }, "Chrome · verbunden seit 23.11.2026"), quiet(words.part, words.language)));
    document.getElementById("kopplungen-oeffnen").append(quiet(words.open, words.language));
  }
  await document.fonts.ready;
  const lines = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
  };
  const cardRight = card.closest(".card").getBoundingClientRect().right;
  const seen = (node) => ({ label: node.textContent, lines: lines(node), right: node.getBoundingClientRect().right, cardRight,
    wraps: !/nowrap|pre$/.test(getComputedStyle(node).whiteSpace) });
  report({
    part: [...document.querySelectorAll("#kopplungen .btn--quiet")].map(seen),
    open: [...document.querySelectorAll("#kopplungen-oeffnen .btn--quiet")].map(seen),
  });`;

test("„Trennen“ stays on one line, and „App in … öffnen“ wraps inside its card at 320 px", { skip: SKIP }, () => {
  const css = fs.readFileSync(path.join(PAGES, "einstellungen.css"), "utf8");
  assert.match(css, /\.pairings__row \{[^}]*flex-wrap: wrap;[^}]*gap: 0 var\(--space-2\);/);
  const { part, open } = measure("einstellungen.html", NARROW_SETTINGS_PX, PAIRINGS_LAYOUT);
  assert.equal(part.length, 3);
  for (const button of part) assert.equal(button.lines, 1, `«${button.label}» on one line`);
  assert.ok(open.some((button) => button.label === "Ouvrir l'app dans Microsoft Edge"));
  for (const button of open) {
    assert.ok(button.wraps, `«${button.label}» can wrap like every quiet button`);
    assert.ok(button.right <= button.cardRight + 0.5, `«${button.label}» inside its card (${button.right} > ${button.cardRight})`);
  }
});

test("the setup step's line says „verbunden“ once paired and keeps its time before, never „geladen“", () => {
  const source = fs.readFileSync(path.join(PAGES, "einrichtung.js"), "utf8");
  assert.match(source, /if \(erweiterungGeladen\(\) && erweiterungVerbunden\(\)\) return Texte\.t\("verbunden"\);\n\s*return sitzung\.uebersprungen\.erweiterung \? Texte\.t\("später"\) : Texte\.t\("1 bis 2/);
  assert.doesNotMatch(source, /Texte\.t\("geladen"\)/);
  const catalog = readCatalog("einrichtung.json");
  assert.deepEqual(catalog["verbunden"], { fr: "connectée", en: "connected" });
  assert.equal(catalog["geladen"], undefined);
});

test("with the extension in another browser, „In … weitermachen“ is the step's only primary button", () => {
  const source = fs.readFileSync(path.join(PAGES, "einrichtung.js"), "utf8");
  assert.match(source, /\$\("store-haupt"\)\.className = anderer \? "btn" : "btn btn--primary";\n\s*if \(kasten\.hidden\) return;/,
               "set before the early return, so the store button is primary again once the notice goes");
  assert.match(source, /knopf\.className = anderer \? "btn btn--primary btn--sm" : "btn btn--sm";/);
});

test("on the setup page the chip has no „Verbinden“: the notice of step 2 is the one place to act", () => {
  assert.deepEqual(sidebar.extensionView("unpaired", "/einrichtung"),
                   { state: "missing", text: "Erweiterung nicht verbunden", action: null });
  assert.equal(sidebar.extensionView("unpaired", "/einstellungen").action, "reload");
  assert.equal(sidebar.extensionView("missing", "/einrichtung").action, "setup");
  assert.match(fs.readFileSync(path.join(PAGES, "sidebar.js"), "utf8"), /S\.extensionView\(state, location\.pathname\)/);
});

test("disconnecting reads right in French and English", () => {
  const raw = fs.readFileSync(path.join(__dirname, "..", "sprachen", "einstellungen.json"), "utf8");
  assert.ok(raw.includes("Déconnecter {browser}" + "\\" + "u00a0?"), "the no-break space is written as its escape");
  const catalog = JSON.parse(raw);
  const noBreak = String.fromCharCode(0xa0);
  assert.deepEqual(catalog["Verbindung mit {browser} trennen?"], { fr: `Déconnecter {browser}${noBreak}?`, en: "Disconnect {browser}?" });
  assert.deepEqual(catalog["Die Verbindung mit {browser} ist getrennt."],
                   { fr: "La connexion avec {browser} est coupée.", en: "Disconnected from {browser}." });
  assert.equal(catalog["Ist die Erweiterung dort hinzugefügt, verbindet sie sich von selbst."].en,
               "If the extension has been added there, it connects by itself.");
  for (const form of ["sie", "du"]) {
    assert.match(catalog["texte:erweiterung.trennen-text"].en[form], / It is only gone once you remove it from \{browser\}\.$/);
  }
});

// «App öffnen» from the popup (#409, step 9): the app opened this page with kopplung=popup so the extension pairs here
test("a page opened for the popup says, once paired, that it goes on in the popup, and only then", () => {
  assert.equal(sidebar.pairedForPopup("?t=erfunden&kopplung=popup", "unpaired", "connected"), true);
  assert.equal(sidebar.pairedForPopup("?kopplung=popup", null, "connected"), true);
  assert.equal(sidebar.pairedForPopup("?kopplung=popup", "connected", "connected"), false, "said once");
  assert.equal(sidebar.pairedForPopup("?kopplung=popup", "unpaired", "unpaired"), false);
  assert.equal(sidebar.pairedForPopup("?t=erfunden", "unpaired", "connected"), false, "a page the person opened");
  const source = fs.readFileSync(path.join(PAGES, "sidebar.js"), "utf8");
  assert.match(source, /S\.pairedForPopup\(location\.search, before, state\)/);
  assert.match(source, /Texte\.t\("Die Erweiterung ist mit der App verbunden\. Im Popup der Erweiterung geht es jetzt weiter\."\)/);
  assert.deepEqual(readCatalog("rahmen.json")["Die Erweiterung ist mit der App verbunden. Im Popup der Erweiterung geht es jetzt weiter."], {
    fr: "L'extension est connectée à l'app. La suite se passe dans le popup de l'extension.",
    en: "The extension is connected to the app. Carry on in the extension's popup.",
  });
});
