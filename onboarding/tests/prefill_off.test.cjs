// Meine Angaben without a switched-off «Vorbefüllen» (G134, #599): under «Benutzerdefiniert» a quiet line stands in
// place of the button, with no cost line and no request for it; under «Aus» one line at the top of the start. The
// page runs as build_template.py builds it, with a stand-in for the app. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { findAll } = require("./fake_dom.cjs");
const { fr } = require("./catalog_for.cjs");
const { openPage } = require("./open_page.cjs");

const CHOICE = { track: "job", anrede: "sie", rav: true, gewaehlt: true };
const UPLOAD = { category: "lebenslauf", name: "Lebenslauf_Beispiel.pdf", size: 10, datei: "dokumente/lebenslauf/Lebenslauf_Beispiel.pdf" };
const ESTIMATE = { anzahl: 1, kosten: 0.04, dauer_minuten: 1, waehrung: "USD", guthaben: null, danach: null, nicht_gelesen: [], gekuerzt: [] };
const state = (mode, off = []) => ({ ki_einstellungen: { modus: mode, ausgeschaltet: off },
  funktionen: { vorbefuellen: mode === "an" || (mode === "benutzerdefiniert" && !off.includes("vorbefuellen")) } });

const WORDS = {
  de: { spot: "Die KI ist für «Angaben vorbefüllen» ausgeschaltet.", link: "In den Einstellungen ändern",
    page: "Die KI ist ausgeschaltet. Ohne sie nicht verfügbar: Angaben vorbefüllen.", run: "Vorbefüllen",
    title: "Unterlagen hochladen", byHand: "Von Hand ausfüllen",
    intro: "Lebenslauf, Zeugnisse, Zertifikate und frühere Anschreiben legt die App bei Ihren Dateien ab. Die Felder hier füllen Sie von Hand." },
  fr: { spot: fr("L'IA est désactivée pour «~Préremplir les informations~»."), link: "Modifier dans les paramètres",
    page: fr("L'IA est désactivée. Indisponible sans elle~: Préremplir les informations."), run: "Préremplir",
    title: "Téléverser des documents", byHand: "Remplir à la main",
    intro: "L'app classe le CV, les certificats de travail et bulletins, les certificats et les anciennes lettres de motivation avec vos fichiers. Vous remplissez les champs ici à la main." },
  en: { spot: "The AI is off for “Prefilling details”.", link: "Change in the settings",
    page: "The AI is off. Not available without it: Prefilling details.", run: "Prefill",
    title: "Upload documents", byHand: "Fill in by hand",
    intro: "The app files your CV, references and reports, certificates and earlier cover letters with your files. You fill in the fields here by hand." },
};
// No title or intro may promise prefill while it is off (UI/UX ruling d136db1b on #599)
const cardWords = (card) => ({ title: findAll(card, (n) => n.id === "prefill-title")[0].textContent,
  intro: findAll(card, (n) => n.id === "prefill-intro")[0].textContent,
  byHand: findAll(card, (n) => n.id === "prefill-by-hand")[0].textContent });

/** The app's start with one document and a name, so «Vorbefüllen» could run; `asked` records the estimates. */
async function start(ai, language = null, anrede = "sie", track = "job") {
  const asked = [];
  const backend = () => ({
    overview: async () => ({ wahl: { ...CHOICE, anrede, track }, stand: { track, data: { person: { name: "Erika Beispiel" } }, step: 0 },
      lebenslauf: null, grundlagen: null, unterlagen: [UPLOAD], vorhanden: [], tags: [] }),
    aiStatus: async () => ai,
    keep: async () => ({}),
    estimatePrefill: async () => { asked.push("schaetzung"); return ESTIMATE; },
  });
  const opened = await openPage({ language, backend });
  const card = findAll(opened.main, (n) => (n.className || "").includes("prefill-card"))[0];
  const line = (kind) => findAll(opened.main, (n) => n.tagName === "p" && (n.className || "").includes(`ki-aus--${kind}`))[0];
  return { opened, card, line, asked };
}

const runButton = (card) => findAll(card, (n) => n.id === "prefill")[0];
const linkOf = (line) => findAll(line, (n) => n.tagName === "a")[0];

test("with every feature on, «Vorbefüllen» is there with its estimate and no line", async () => {
  const { card, line, asked } = await start(state("an"));
  assert.ok(runButton(card), "«Vorbefüllen»");
  assert.deepEqual(asked, ["schaetzung"]);
  assert.equal(line("spot"), undefined);
  assert.equal(line("page"), undefined);
  assert.deepEqual(cardWords(card), { title: "Aus Ihren Unterlagen vorbefüllen", byHand: "Lieber von Hand ausfüllen",
    intro: "Lebenslauf, Zeugnisse, Zertifikate und frühere Anschreiben, alles zusammen. Die KI liest sie und füllt nur leere Felder. Sie prüfen jeden Abschnitt." });
});

for (const language of ["de", "fr", "en"]) {
  test(`with «Angaben vorbefüllen» off its line stands in place of the button (${language})`, async () => {
    const { card, line, asked } = await start(state("benutzerdefiniert", ["vorbefuellen"]), language === "de" ? null : language);
    const words = WORDS[language];
    assert.equal(runButton(card), undefined, "no «Vorbefüllen»");
    assert.equal(findAll(card, (n) => n.id === "prefill-status").length, 0, "no cost line");
    assert.deepEqual(asked, [], "no estimate asked for");
    const spot = line("spot");
    assert.equal(spot.textContent, `${words.spot} ${words.link}`);
    assert.equal(spot.getAttribute("role"), null);
    assert.equal(linkOf(spot).href, "/einstellungen#ki-funktion-vorbefuellen"); // dom.js el sets it as a property
    assert.ok(findAll(card, (n) => n.id === "prefill-by-hand").length, "filling in by hand stays");
    assert.equal(line("page"), undefined);
    assert.deepEqual(cardWords(card), { title: words.title, intro: words.intro, byHand: words.byHand });
  });

  test(`under «Aus» the start has one line at the top and the card none (${language})`, async () => {
    const { card, line, asked } = await start(state("aus"), language === "de" ? null : language);
    const words = WORDS[language];
    assert.equal(runButton(card), undefined);
    assert.deepEqual(asked, []);
    assert.equal(line("spot"), undefined);
    assert.equal(line("page").textContent, `${words.page} ${words.link}`);
    assert.equal(linkOf(line("page")).href, "/einstellungen#ki-verwenden");
    assert.deepEqual(cardWords(card), { title: words.title, intro: words.intro, byHand: words.byHand });
  });
}

test("for an apprenticeship the card with «Vorbefüllen» off speaks with du", async () => {
  const opened = await start(state("benutzerdefiniert", ["vorbefuellen"]), null, "du", "apprenticeship");
  assert.equal(cardWords(opened.card).intro,
    "Lebenslauf, Zeugnisse, Zertifikate und frühere Motivationsschreiben legt die App bei deinen Dateien ab. Die Felder hier füllst du von Hand.");
  assert.equal(runButton(opened.card), undefined);
});

test("the line speaks the same to Sie and du: it names the feature, not the person", async () => {
  for (const anrede of ["sie", "du"]) {
    const opened = await start(state("benutzerdefiniert", ["vorbefuellen"]), null, anrede);
    assert.equal(opened.line("spot").textContent, `${WORDS.de.spot} ${WORDS.de.link}`, anrede);
    assert.equal(runButton(opened.card), undefined, anrede);
  }
});
