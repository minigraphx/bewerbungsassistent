// The page of an application without a switched-off AI feature (G134, #599): under «Benutzerdefiniert» one line each
// for drafts and check below the buttons of «Anschreiben» (and for «Passung bewerten», which belongs to rating), one in
// the dialog «Dossier gestalten» for drafts; under «Aus» one line near the top and nothing at the spots. ki.js and
// dossier-texte.js run on the stand-in DOM of fake_dom.cjs; the CV's suggestions are in lebenslauf_erstellen_seite.
// Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runPage } = require("./ki_aus_page.cjs");
const { aiState, inLanguage, LINK, spotText, pageText, LANGUAGES, SETS } = require("./ki_aus_cases.cjs");

const SCRIPTS = ["treffer-logik.js", "ki.js", "dossier-texte.js"];
const BUTTONS = { entwuerfe: "ki-entwerfen", anschreiben_pruefen: "ki-pruefen", bewerten: "ki-bewerten" };
const STUBS = { FormularLogik: { notenHinweis: () => "" }, UnterlagenWahl: {} };

const open = (ki, satz = "stelle-sie") => runPage(SCRIPTS, { ki, satz, search: "?id=b1", window: STUBS });
const spots = page => page.document.querySelectorAll("p.ki-aus--spot");

test("with every feature on, the buttons are there, the status line speaks and no line is drawn", async () => {
  const page = await open(aiState("an"));
  for (const id of Object.values(BUTTONS)) assert.equal(page.$(id).hidden, false, id);
  assert.equal(page.$("ki-status").hidden, false);
  assert.equal(page.$("dossier-entwerfen").hidden, false);
  assert.equal(spots(page).length, 0);
  assert.equal(page.$("ki-aus-seite").hidden, true);
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    for (const [key, button] of Object.entries(BUTTONS)) {
      test(`with «${key}» off its button is gone and its line stands below the row (${language}, ${satz})`, () =>
        inLanguage(language, async () => {
          const page = await open(aiState("benutzerdefiniert", [key]), satz);
          assert.equal(page.$(button).hidden, true);
          const slot = page.$(`ki-aus-${key}`);
          assert.equal(slot.hidden, false);
          assert.equal(slot.textContent, `${spotText(language, key)} ${LINK[language]}`);
          assert.equal(slot.querySelector("a").getAttribute("href"), `/einstellungen#ki-funktion-${key}`);
          for (const [other, id] of Object.entries(BUTTONS)) if (other !== key) assert.equal(page.$(id).hidden, false, id);
          assert.equal(page.$("ki-status").hidden, false, "the other buttons still need their line on the AI");
          assert.deepEqual(page.sent, []);
        }));
    }
  }
}

// The intro of «Unterlagen erstellen und prüfen» promises no draft while drafts are off (UI/UX ruling d136db1b)
const INTRO = {
  de: { "stelle-sie": "Erstellt Lebenslauf und Anschreiben als PDF und prüft sie. Fehlt noch ein Anschreiben, laden Sie zuerst ein eigenes hoch.",
    "stelle-du": "Erstellt Lebenslauf und Anschreiben als PDF und prüft sie. Fehlt noch ein Anschreiben, lade zuerst ein eigenes hoch." },
  fr: { "stelle-sie": "Crée le CV et la lettre de motivation en PDF et les vérifie. S'il manque encore une lettre de motivation, téléversez d'abord la vôtre.",
    "stelle-du": "Crée le CV et la lettre de motivation en PDF et les vérifie. S'il manque encore une lettre de motivation, téléverse d'abord la tienne." },
  en: { "stelle-sie": "Creates CV and cover letter as PDF and checks them. If a cover letter is still missing, upload your own first.",
    "stelle-du": "Creates CV and cover letter as PDF and checks them. If a cover letter is still missing, upload your own first." },
};

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    for (const [mode, off] of [["benutzerdefiniert", ["entwuerfe"]], ["aus", []]]) {
      test(`with drafts off (${mode}) the intro of the step asks for an own letter (${language}, ${satz})`, () =>
        inLanguage(language, async () => {
          const page = await runPage(SCRIPTS, { ki: aiState(mode, off), satz, search: "?id=b1", window: STUBS, ids: { "pruefen-hinweis": "p" } });
          assert.equal(page.$("pruefen-hinweis").textContent, INTRO[language][satz]);
        }));
    }
  }
}

test("with drafts on, or only the check off, the intro of the step stays as the page has it", async () => {
  for (const ki of [aiState("an"), aiState("benutzerdefiniert", ["anschreiben_pruefen"])]) {
    const page = await runPage(SCRIPTS, { ki, search: "?id=b1", window: STUBS, ids: { "pruefen-hinweis": "p" } });
    assert.equal(page.$("pruefen-hinweis").textContent, "", "ki.js leaves the text of bewerbung.html");
  }
});

test("with drafts off the dossier dialog has its own line and no «Von der KI entwerfen»", async () => {
  const page = await open(aiState("benutzerdefiniert", ["entwuerfe"]));
  assert.equal(page.$("dossier-entwerfen").hidden, true);
  assert.equal(page.$("dossier-ki-aus").hidden, true, "no line on setting up the AI");
  assert.equal(page.$("ki-aus-dossier").textContent, `${spotText("de", "entwuerfe")} ${LINK.de}`);
});

test("with all three off, the card has no line on setting up the AI, even without consent", async () => {
  const state = { ...aiState("benutzerdefiniert", ["entwuerfe", "anschreiben_pruefen", "bewerten"]),
    einwilligung: { erteilt: false, text: "Einwilligung" } };
  const page = await open(state);
  assert.equal(page.$("ki-status").hidden, true, "no «Die KI ist noch aus.»");
  assert.equal(page.$("ki-einwilligung").hidden, true, "no «KI einschalten»");
  assert.equal(page.$("ki-knoepfe").hidden, true);
  assert.equal(spots(page).length, 4, "three below the row and one in the dossier dialog");
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    test(`under «Aus» the page has one line at the top and the spots show nothing (${language}, ${satz})`, () =>
      inLanguage(language, async () => {
        const page = await open(aiState("aus"), satz);
        const top = page.$("ki-aus-seite");
        assert.equal(top.hidden, false);
        assert.equal(top.textContent,
          `${pageText(language, ["bewerten", "entwuerfe", "anschreiben_pruefen", "lebenslauf"])} ${LINK[language]}`);
        assert.equal(top.querySelector("a").getAttribute("href"), "/einstellungen#ki-verwenden");
        assert.equal(spots(page).length, 0);
        for (const id of [...Object.values(BUTTONS), "dossier-entwerfen", "ki-status", "ki-einwilligung", "ki-knoepfe"]) {
          assert.equal(page.$(id).hidden, true, id);
        }
        assert.deepEqual(page.sent, []);
      }));
  }
}
