// «App entfernen» (#359, G150, UI/UX ruling of 9.12.2026): the card's hint, the confirmation naming only what is there,
// and the result page from the removal's report codes, in de (Sie and du), fr and en. Paths are invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/app-entfernen-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const APP_DIR = "/Users/erfunden/Library/Application Support/Bewerbungsbegleiter";
const DATA = "/Users/erfunden/Documents/Bewerbungsbegleiter";
const APPIMAGE = "/home/erfunden/Programme/Bewerbungsbegleiter.AppImage";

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

function inLanguage(language, check) {
  if (language !== "de") texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache("de", null);
  }
}

const report = (more = {}) => ({ art: L.MACOS, entfernt: [], nichtEntfernt: [], appOrdner: APP_DIR, datenordner: DATA,
                                 appimage: null, ...more });
const joined = line => line.parts.join(line.path ?? "");

test("only the text set stelle-sie speaks with Sie", () => {
  assert.equal(L.speaksDu("stelle-sie"), false);
  assert.equal(L.speaksDu("stelle-du"), true);
  assert.equal(L.speaksDu("lehrstelle-du"), true);
  assert.equal(L.speaksDu(undefined), false);
});

test("the card's hint names the menu entry only on Linux and speaks as the text set does", () => {
  const sie = L.cardHint(L.MACOS, false);
  assert.match(sie, /^Entfernt, was die App ausserhalb des Datenordners/);
  assert.match(sie, /Der Datenordner mit Ihren Angaben und Bewerbungen bleibt\. Danach schliesst sich die App, und Sie löschen sie selbst\./);
  assert.match(sie, /Für ein Update oder eine neue Einrichtung braucht es das nicht\.$/);
  assert.doesNotMatch(sie, /Linux/);
  assert.match(L.cardHint(L.APPIMAGE, true), /Claude Desktop, unter Linux auch den Eintrag im Menü\. Der Datenordner mit deinen Angaben .* und du löschst sie selbst\./);
  assert.match(L.cardHint(L.LINUX, false), /unter Linux auch den Eintrag im Menü/);
  assert.doesNotMatch(L.cardHint(L.STORE, false), /Linux/);
});

test("the confirmation names only what is there, the AI lines first, and always what goes too", () => {
  const nothing = L.dialog({ art: L.MACOS, vorhanden: { zugang: false, eigenerSchluessel: false, claudeDesktop: false } }, false);
  assert.deepEqual(nothing.lines, ["Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch."]);
  assert.equal(nothing.title, "App von diesem Computer entfernen?");
  assert.equal(nothing.intro, "Das lässt sich nicht rückgängig machen:");
  assert.equal(nothing.after, "Ihr Datenordner mit Angaben und Bewerbungen bleibt. Danach schliesst sich die App.");
  assert.deepEqual([nothing.cancel, nothing.confirm, nothing.running], ["Abbrechen", "App entfernen", "Wird entfernt …"]);

  const all = L.dialog({ art: L.APPIMAGE, vorhanden: { zugang: true, eigenerSchluessel: true, claudeDesktop: true } }, true);
  assert.deepEqual(all.lines, [
    "Der Zugang zur KI geht. Für eine neue Einrichtung brauchst du wieder einen Einladungscode.",
    "Dein eigener API-Schlüssel wird aus dem Schlüsselbund gelöscht. Für eine neue Einrichtung gibst du ihn wieder ein.",
    "Claude Desktop: Der Eintrag der App geht, deine übrigen Einstellungen dort bleiben. Die Sicherung, die die App vor ihrem ersten Eintrag angelegt hat, wird gelöscht und lässt sich nicht zurückholen.",
    "Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch, unter Linux der Eintrag im Menü.",
  ]);
  assert.equal(all.after, "Dein Datenordner mit Angaben und Bewerbungen bleibt. Danach schliesst sich die App.");
});

test("an unreadable keychain still warns about the AI access, in one line instead of the two", () => {
  const sie = L.dialog({ art: L.MACOS, vorhanden: { zugang: false, eigenerSchluessel: false, claudeDesktop: true,
                                                    schluesselbundUnklar: true } }, false);
  assert.equal(sie.lines.length, 3);
  assert.equal(sie.lines[0], "Der Zugang zur KI im Schlüsselbund geht, falls einer gespeichert ist. Für eine neue Einrichtung brauchen Sie dann wieder einen Einladungscode oder Ihren eigenen API-Schlüssel.");
  assert.match(sie.lines[1], /^Claude Desktop: /);
  const du = L.dialog({ art: L.LINUX, vorhanden: { schluesselbundUnklar: true } }, true);
  assert.equal(du.lines[0], "Der Zugang zur KI im Schlüsselbund geht, falls einer gespeichert ist. Für eine neue Einrichtung brauchst du dann wieder einen Einladungscode oder deinen eigenen API-Schlüssel.");
  assert.equal(du.lines.length, 2);
});

test("everything removed: the title says so, the parts in the hint's order, the steps for this platform", () => {
  const page = L.result(report({ entfernt: ["app-ordner", "claude-desktop", "schluesselbund", "browser"] }), false);
  assert.equal(page.title, "Die App ist von diesem Computer entfernt.");
  assert.deepEqual(page.removed, ["Einstellungen und Protokoll", "Zugang zur KI im Schlüsselbund",
                                  "Verbindung zur Browser-Erweiterung", "Eintrag in Claude Desktop und seine Sicherung"]);
  assert.deepEqual(page.failed, []);
  assert.deepEqual(page.finish.map(joined), [
    "Die Browser-Erweiterung entfernen Sie in Chrome oder Edge unter Erweiterungen.",
    "Die App selbst: Bewerbungsbegleiter aus dem Ordner Programme in den Papierkorb ziehen.",
    `Ihr Datenordner bleibt unter ${DATA}. Brauchen Sie ihn nicht mehr, löschen Sie ihn selbst; eine neue Einrichtung übernimmt ihn sonst.`]);
  assert.equal(page.finish[2].path, DATA);
  assert.deepEqual(page.finish[2].parts, ["Ihr Datenordner bleibt unter ", ". Brauchen Sie ihn nicht mehr, löschen Sie ihn selbst; eine neue Einrichtung übernimmt ihn sonst."]);
  assert.equal(page.end, "Die App ist geschlossen. Dieses Fenster können Sie jetzt schliessen.");
  assert.deepEqual([page.removedHeading, page.failedHeading, page.finishHeading, page.copy],
                   ["Entfernt", "Nicht entfernt", "Zum Schluss", "Pfad kopieren"]);
});

test("a locked keychain, an open file and any other part each say what to do; the title counts them", () => {
  const one = L.result(report({ entfernt: ["browser"], nichtEntfernt: ["schluesselbund-gesperrt"] }), false);
  assert.equal(one.title, "Die App ist entfernt, bis auf einen Teil.");
  assert.deepEqual(one.failed.map(joined), ["Zugang zur KI im Schlüsselbund: Der Schlüsselbund ist gesperrt. Entsperren Sie ihn. Dann die App starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen."]);

  const three = L.result(report({ nichtEntfernt: ["link", "app-ordner", "schluesselbund-gesperrt"] }), true);
  assert.equal(three.title, "Die App ist entfernt, bis auf 3 Teile.");
  assert.deepEqual(three.failed.map(joined), [
    `Einstellungen und Protokoll: Eine Datei war noch offen. Lösche den Ordner ${APP_DIR} selbst.`,
    "Zugang zur KI im Schlüsselbund: Der Schlüsselbund ist gesperrt. Entsperre ihn. Dann die App starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen.",
    "Öffnen von Einladungslinks: Das ging nicht. Die App nochmals starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen.",
  ]);
  assert.equal(three.failed[0].path, APP_DIR);
  assert.deepEqual(three.removed, []);

  const other = L.result(report({ nichtEntfernt: ["schluesselbund"] }), false);
  assert.deepEqual(other.failed.map(joined), ["Zugang zur KI im Schlüsselbund: Das ging nicht. Die App nochmals starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen."]);
});

test("the last step follows the install: Store, AppImage with its file, none from source; no data folder, no line", () => {
  const store = L.result(report({ art: L.STORE, datenordner: null }), false);
  assert.deepEqual(store.finish.map(joined), [
    "Die Browser-Erweiterung entfernen Sie in Chrome oder Edge unter Erweiterungen.",
    "Die App selbst: Im Startmenü mit der rechten Maustaste auf Bewerbungsbegleiter klicken und «Deinstallieren» wählen."]);
  const image = L.result(report({ art: L.APPIMAGE, appimage: APPIMAGE }), true);
  assert.equal(joined(image.finish[1]), `Die App selbst: die Datei ${APPIMAGE} löschen, mit der du die App startest.`);
  assert.equal(image.finish[1].path, APPIMAGE);
  const source = L.result(report({ art: L.LINUX }), false);
  assert.equal(source.finish.length, 2);
  assert.doesNotMatch(joined(source.finish[1]), /Die App selbst/);
});

test("in French and English every text comes from the catalog, with vous and tu as ruled", () => {
  inLanguage("fr", () => {
    const vous = L.dialog({ art: L.MACOS, vorhanden: { zugang: true, eigenerSchluessel: false, claudeDesktop: true } }, false);
    assert.equal(vous.title, `Retirer l'app de cet ordinateur${NBSP}?`);
    assert.equal(vous.intro, `Cela ne peut pas être annulé${NBSP}:`);
    assert.equal(vous.lines[0], "L'accès à l'IA disparaît. Pour une nouvelle configuration, il vous faudra de nouveau un code d'invitation.");
    assert.equal(vous.confirm, "Retirer l'app");
    assert.equal(vous.cancel, "Annuler");
    const unclear = L.dialog({ art: L.MACOS, vorhanden: { schluesselbundUnklar: true } }, false);
    assert.equal(unclear.lines[0], "L'accès à l'IA dans le trousseau disparaît, s'il y en a un. Pour une nouvelle configuration, il vous faudra alors de nouveau un code d'invitation ou votre clé API personnelle.");
    assert.equal(L.dialog({ art: L.MACOS, vorhanden: { schluesselbundUnklar: true } }, true).lines[0],
                 "L'accès à l'IA dans le trousseau disparaît, s'il y en a un. Pour une nouvelle configuration, il te faudra alors de nouveau un code d'invitation ou ta clé API personnelle.");
    const tu = L.result(report({ art: L.APPIMAGE, appimage: APPIMAGE, nichtEntfernt: ["schluesselbund-gesperrt"] }), true);
    assert.equal(tu.title, "L'app est retirée, sauf une partie.");
    assert.equal(joined(tu.failed[0]), `Accès à l'IA dans le trousseau${NBSP}: le trousseau est verrouillé. Déverrouille-le. Puis lancer l'app, choisir de nouveau le dossier de données dans la configuration et choisir encore une fois «${NBSP}Retirer l'app${NBSP}» sous Paramètres › Avancé.`);
    assert.equal(joined(L.result(report({ nichtEntfernt: ["link"] }), false).failed[0]),
                 `Ouverture des liens d'invitation${NBSP}: cela n'a pas fonctionné. Relancer l'app, choisir de nouveau le dossier de données dans la configuration et choisir encore une fois «${NBSP}Retirer l'app${NBSP}» sous Paramètres › Avancé.`);
    assert.equal(joined(tu.finish[1]), `L'app elle-même${NBSP}: supprimer le fichier ${APPIMAGE} avec lequel tu lances l'app.`);
    assert.match(L.cardHint(L.LINUX, false), /sous Linux aussi l'entrée dans le menu\. Le dossier de données avec vos informations/);
  });
  inLanguage("en", () => {
    const page = L.result(report({ nichtEntfernt: ["claude-desktop", "app-ordner"] }), false);
    assert.equal(page.title, "The app is removed, except for 2 parts.");
    assert.deepEqual(page.failed.map(joined), [
      `Settings and log: a file was still open. Delete the folder ${APP_DIR} yourself.`,
      "Entry in Claude Desktop and its backup: that did not work. Start the app again, choose the data folder again in the setup and choose “Remove the app” once more under Settings › Advanced."]);
    assert.equal(joined(L.result(report({ nichtEntfernt: ["schluesselbund-gesperrt"] }), true).failed[0]),
                 "AI access in the keychain: the keychain is locked. Unlock it. Then start the app, choose the data folder again in the setup and choose “Remove the app” once more under Settings › Advanced.");
    assert.equal(L.dialog({ art: L.MACOS, vorhanden: { schluesselbundUnklar: true } }, true).lines[0],
                 "The AI access in the keychain goes, if there is one. A new setup then needs an invitation code or your personal API key again.");
    assert.equal(joined(page.finish[1]), "The app itself: drag Bewerbungsbegleiter from the Applications folder to the Bin.");
    assert.equal(page.end, "The app is closed. You can close this window now.");
    assert.equal(L.dialog({ art: L.STORE, vorhanden: {} }, false).running, "Removing…");
  });
});
