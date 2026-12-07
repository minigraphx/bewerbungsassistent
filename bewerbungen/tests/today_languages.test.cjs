// The page Heute in French and English (#419, G10, docs/design/sprachen.md): the texts heute-logic.js builds at run
// time, dates and deadlines, the stand by stage, the line under the title and the pass over saved jobs, come in the app
// language with the catalog in bewerbungen/sprachen/ as /uebersetzung.js hands it to the pages. German stays as it was.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const H = require("../seiten/heute-logic.js");
const A = require("../seiten/bewerbungen-logic.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const TODAY = "2026-11-12";

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const files = fs.existsSync(CATALOG) ? fs.readdirSync(CATALOG) : [];
  const entries = Object.assign({}, ...files.filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

/** Runs `check` with the app in `language`, then gives the page back its own language. */
function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const b = (id, status, fields = {}) => ({ id, firma: `Firma ${id}`, stelle: `Stelle ${id}`, status, eingetragen_am: "2026-11-01", ...fields });
const ROWS = L.mitSchritten([
  b("a", "Gemerkt", { frist: "2026-11-20", stelle: "Netzplaner:in", firma: "Beispiel Energie AG" }),
  b("w", "Beworben", { beworben_am: "2026-11-10", firma: "Beispiel Versicherung" }),
  b("g", "Gespräch", { gespraech_am: "2026-11-18", firma: "Muster Bank" }),
]);
const shown = options => H.dates(ROWS, TODAY, options).map(entry => [entry.day, entry.text]);
const STAND_ROWS = L.mitSchritten([
  b("m1", "Gemerkt", { frist: "2026-11-16" }), b("m2", "Gemerkt", { frist: "2026-11-17" }), b("w", "Beworben"),
  b("g", "Gespräch"), b("z", "Zusage"), b("a1", "Absage"), b("a2", "Absage"), b("v", "Verworfen"),
]);
const hints = (options, hits = { count: 8, last: "2026-11-10T09:00:00" }) =>
  Object.values(H.stand(STAND_ROWS, hits, TODAY, options)).map(({ hint }) => hint);
const FIRST_OF_DECEMBER = new Date(2026, 11, 1);
const MONDAY = new Date(2026, 10, 23);

test("dates and deadlines come in French", () => {
  assert.deepEqual(inLanguage("fr", () => shown()), [
    ["16.11.", "Préparer l'entretien chez Muster Bank"],
    ["18.11.", "Entretien chez Muster Bank"],
    ["20.11.", "Délai pour Netzplaner:in, Beispiel Energie AG"],
    ["24.11.", "Relancer Beispiel Versicherung si aucune réponse n'est arrivée"],
  ]);
  assert.deepEqual(inLanguage("fr", () => shown({ apprenticeship: true }).slice(0, 2)), [
    ["16.11.", "Se préparer à l'invitation de Muster Bank"],
    ["18.11.", "Invitation de Muster Bank"],
  ]);
});

test("dates and deadlines come in English", () => {
  assert.deepEqual(inLanguage("en", () => shown()), [
    ["16.11.", "Prepare for the interview at Muster Bank"],
    ["18.11.", "Interview at Muster Bank"],
    ["20.11.", "Deadline for Netzplaner:in, Beispiel Energie AG"],
    ["24.11.", "Follow up with Beispiel Versicherung if there's still no reply"],
  ]);
});

test("the stand by stage words its hints in the app language, one and more apart", () => {
  assert.deepEqual(inLanguage("fr", () => hints()),
    ["de la recherche du 10.11.", "2 délais cette semaine", "1 entretien", "1 réponse positive, 2 refus, 1 écartée"]);
  assert.deepEqual(inLanguage("en", () => hints()),
    ["from the search on 10.11.", "2 deadlines this week", "1 interview", "1 offer, 2 rejections, 1 discarded"]);
  assert.equal(inLanguage("fr", () => H.stand([], null, TODAY).neu.hint), "pas encore de recherche");
  assert.equal(inLanguage("en", () => H.stand(L.mitSchritten([b("g", "Gespräch"), b("h", "Gespräch")]), null, TODAY,
    { apprenticeship: true }).beworben.hint), "2 invitations");
});

test("the line under the title counts in words in the app language", () => {
  assert.equal(inLanguage("fr", () => H.waiting(4).values.anzahl), "Quatre");
  assert.equal(inLanguage("en", () => H.waiting(12).values.anzahl), "Twelve");
  assert.equal(inLanguage("fr", () => texte.text("heute.wartet.viele", "stelle-du", H.waiting(3).values)),
    "Trois choses t'attendent, la plus importante en premier.");
  assert.equal(H.waiting(13).values.anzahl, "13");
});

test("the date in the line under the title is French with the first of a month as 1er", () => {
  assert.equal(inLanguage("fr", () => H.todayLine(FIRST_OF_DECEMBER)), "Mardi 1er décembre");
  assert.equal(inLanguage("fr", () => H.todayLine(MONDAY)), "Lundi 23 novembre");
  assert.equal(inLanguage("en", () => H.todayLine(FIRST_OF_DECEMBER)), "Tuesday 1 December");
});

test("the pass over saved jobs counts and ends in the app language", () => {
  assert.equal(inLanguage("fr", () => H.passProgress(0, 3)), "1 sur 3");
  assert.equal(inLanguage("fr", () => H.passResult({ bewerben: 2, verworfen: 1, spaeter: 1 })),
    `Tri terminé${NBSP}: 2 à postuler, 1 écartée, 1 pour plus tard.`);
  assert.equal(inLanguage("en", () => H.passResult({ verworfen: 3 })), "Review finished: 3 discarded.");
  assert.equal(inLanguage("en", () => H.passResult({})), "Review finished.");
  assert.deepEqual(inLanguage("fr", () => H.passAd({ link: "" }, "", null).zeilen), ["Le texte de l'annonce manque pour cette offre."]);
});

test("the pass names a portal's status as Stellen does (#507)", () => {
  const missing = { grund: "L'annonce de jobs.ch n'a pas pu être chargée. Au prochain démarrage de l'app, l'extension recharge l'annonce.",
    weg: "…", portal: "jobs.ch", status: 503, warnung: true };
  assert.deepEqual(inLanguage("fr", () => H.passAd({ link: "" }, "", missing).zeilen), [
    "Le texte de l'annonce manque pour cette offre.",
    "Le site de jobs.ch a un problème en ce moment (erreur 503). Au prochain démarrage de l'app, l'extension recharge l'annonce.",
    "…"]);
});

test("the pass never shows the words a failed load came with, and keeps its way to «Stellentext» (#527)", () => {
  // `fehler` as an older app sent it: the extension's own words, which now only go to the app's log
  const raw = "Anpassung für das Portal nicht geladen";
  const ways = { de: "Das Inserat öffnen und es mit der Erweiterung speichern, oder den Text unter „Stellentext“ einfügen.",
    fr: "Ouvrir l'annonce et l'enregistrer avec l'extension, ou coller le texte sous «\u00a0Texte de l'annonce\u00a0».",
    en: "Open the ad and save it with the extension, or paste the text under “Job ad text”." };
  const reasons = { de: "Das Inserat von jobs.ch liess sich nicht laden. Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.",
    fr: "L'annonce de jobs.ch n'a pas pu être chargée. Au prochain démarrage de l'app, l'extension recharge l'annonce.",
    en: "The ad from jobs.ch could not be loaded. The next time the app starts, the extension loads the ad again." };
  for (const language of ["de", "fr", "en"]) {
    for (const fehler of [raw, "Antwort 500", `Antwort 500 ${raw}`]) {
      const missing = { grund: reasons[language], weg: ways[language], portal: "jobs.ch", warnung: true, fehler };
      const lines = inLanguage(language, () => H.passAd({ link: "" }, "", missing).zeilen);
      assert.deepEqual(lines.slice(1), [reasons[language], ways[language]], `${language}: the app's reason, then the way as sent`);
      assert.ok(!lines.join(" ").includes(raw) && !lines.join(" ").includes("Antwort"), `${language}: ${lines}`);
    }
  }
});

test("the stage of an application is named in the singular, as the #420 ruling says", () => {
  assert.deepEqual(inLanguage("fr", () => ["Gemerkt", "Bewerben", "Beworben", "Gespräch"].map(s => texte.statusName(s, "stelle-sie"))),
    ["Mise de côté", "À postuler", "Envoyée", "Entretien"]);
  assert.equal(inLanguage("fr", () => texte.statusName("Gespräch", "lehrstelle-du")), "Invitation");
  assert.equal(inLanguage("en", () => texte.statusName("Beworben", "stelle-sie")), "Applied");
});

// Without a day the deadline reads «Frist: …»; its tense by the day is in heute_rav_notice.test.cjs (#519).
test("the Job-Room reminder after «Pour l'ORP :», one and more apart (#491, #519)", () => {
  const reminder = (language, anzahl, monat_iso = "2026-11") =>
    inLanguage(language, () => H.ravText({ anzahl, monat_iso, monat: "November 2026", frist: "10.12.2026" }, "stelle-sie"));
  const delay = `Délai${NBSP}: 10.12.2026.`;
  assert.equal(catalogFor("fr").texte["Fürs RAV:"], `Pour l'ORP${NBSP}:`);
  assert.equal(reminder("fr", 3), `3 candidatures de novembre 2026 ne sont pas encore saisies dans Job-Room. ${delay}`);
  assert.equal(reminder("fr", 1), `1 candidature de novembre 2026 n'est pas encore saisie dans Job-Room. ${delay}`);
  assert.equal(reminder("fr", 2, "2026-04"), `2 candidatures d'avril 2026 ne sont pas encore saisies dans Job-Room. ${delay}`,
    "French drops the e of «de» before a vowel");
  assert.match(reminder("fr", 2, "2026-08"), /^2 candidatures d'août 2026 /);
  assert.match(reminder("fr", 2, "2026-10"), /^2 candidatures d'octobre 2026 /);
  assert.equal(reminder("en", 3), "3 applications from November 2026 are not yet entered in Job-Room. Deadline: 10.12.2026.");
  assert.equal(reminder("en", 1), "1 application from November 2026 is not yet entered in Job-Room. Deadline: 10.12.2026.");
  assert.equal(H.ravText({ anzahl: 3, monat_iso: "2026-11", frist: "10.12.2026" }, "stelle-sie"),
    "3 Bewerbungen vom November 2026 sind noch nicht im Job-Room eingetragen. Frist: 10.12.2026.");
  assert.equal(H.ravText({ anzahl: 1, monat_iso: "2026-04", frist: "10.05.2026" }, "stelle-du"),
    "1 Bewerbung vom April 2026 ist noch nicht im Job-Room eingetragen. Frist: 10.05.2026.");
  assert.equal(H.ravText({ anzahl: 2, monat: "November 2026", frist: "10.12.2026" }, "stelle-sie"),
    "2 Bewerbungen vom November 2026 sind noch nicht im Job-Room eingetragen. Frist: 10.12.2026.",
    "without monat_iso the German name the server sends");
});

test("a past interview asks how it went, with its date, its text and the four answers, in French and English (#490)", () => {
  const debrief = { art: "debrief", interview: "2026-12-02", firma: "Muster Bank" };
  const words = (language, satz) => inLanguage(language, () => {
    const step = L.schrittText(debrief, 1, (key, values) => texte.text(key, satz, values));
    return [step.titel, step.zusatz, L.debriefText(debrief, satz), ...L.interviewAnswers(satz).map(answer => answer.label)];
  });
  const vous = [`Comment s'est passé l'entretien${NBSP}?`, "Entretien le 02.12.2026",
    "L'entretien a eu lieu le 02.12.2026. Un clic suffit pour noter la suite.",
    "Pas encore de réponse", "Autre entretien", "Réponse positive", "Refus"];
  assert.deepEqual(words("fr", "stelle-sie"), vous);
  assert.deepEqual(words("fr", "stelle-du"), vous);
  assert.deepEqual(words("en", "stelle-sie"), ["How did the interview go?", "Interview on 02.12.2026",
    "The interview was on 02.12.2026. One click records what happens next.", "No answer yet", "Another interview", "Offer", "Rejection"]);
  assert.deepEqual(words("fr", "lehrstelle-du").slice(0, 4), [`Comment ça s'est passé chez Muster Bank${NBSP}?`, "Invitation le 02.12.2026",
    "Tu y étais le 02.12.2026. Un clic suffit pour noter la suite.", "Pas encore de réponse"]);
  assert.equal(words("fr", "lehrstelle-du")[4], "Autre invitation");
  assert.deepEqual(words("en", "lehrstelle-du").slice(0, 3), ["How did it go at Muster Bank?", "Invitation on 02.12.2026",
    "You were there on 02.12.2026. One click records what happens next."]);
  assert.equal(words("en", "lehrstelle-du")[4], "Another invitation");
});

test("waiting for the reply after an interview speaks French and English (#490)", () => {
  const waiting = { art: "warten", zusatz: "2026-12-09", interview: "2026-12-02", firma: "Muster Bank" };
  const job = { id: "g", firma: "Muster Bank", status: "Gespräch", gespraech_am: "2026-12-02" };
  const said = (language, satz) => inLanguage(language, () => [L.schrittText(waiting, 1, (key, values) => texte.text(key, satz, values)).titel,
    L.waitingText(waiting, satz), L.answerNotice(job, "waiting", satz)]);
  assert.deepEqual(said("fr", "stelle-sie"), ["Attendre la réponse",
    "L'entretien a eu lieu le 02.12.2026. Sans réponse d'ici le 09.12.2026, relancez l'entreprise.",
    `Noté${NBSP}: vous attendez la réponse. Relance dès le 09.12.2026.`]);
  assert.deepEqual(said("fr", "stelle-du").slice(1), [
    "L'entretien a eu lieu le 02.12.2026. Sans réponse d'ici le 09.12.2026, relance l'entreprise.",
    `Noté${NBSP}: tu attends la réponse. Relance dès le 09.12.2026.`]);
  assert.equal(said("fr", "lehrstelle-du")[1], "Tu y étais le 02.12.2026. Sans réponse d'ici le 09.12.2026, relance l'entreprise.");
  assert.deepEqual(said("en", "stelle-sie"), ["Wait for the reply", "The interview was on 02.12.2026. If there's no reply by 09.12.2026, follow up.",
    "Noted: you're waiting for the reply. Follow up from 09.12.2026."]);
  assert.equal(said("en", "lehrstelle-du")[1], "You were there on 02.12.2026. If there's no reply by 09.12.2026, follow up.");
  assert.equal(inLanguage("fr", () => L.whenText({ art: "gespraech", frist: "2026-12-11" }, (key, values) => texte.text(key, "stelle-sie", values))),
    "Entretien le 11.12.2026");
  assert.equal(inLanguage("en", () => L.whenText({ art: "gespraech", frist: "2026-12-11" }, (key, values) => texte.text(key, "stelle-sie", values))),
    "Interview on 11.12.2026");
});

test("an interview four days ahead reads «Gespräch am …» on Heute, in German, French and English (#515, fails on main)", () => {
  const [row] = L.mitSchritten([b("g", "Gespräch", { gespraech_am: "2026-12-10", firma: "Muster Bank" })],
    new Map(), new Map(), new Map(), "2026-12-06");
  assert.deepEqual(row.schritt, { art: "gespraech", frist: "2026-12-10" });
  const words = (language, satz) => inLanguage(language, () => {
    const t = (key, values) => texte.text(key, satz, values);
    const step = L.schrittText(row.schritt, 1, t);
    return [step.titel, step.zusatz, L.whenText(row.schritt, t)];
  });
  assert.deepEqual(words("de", "stelle-sie"), ["Gespräch vorbereiten", "Gespräch am 10.12.2026", "Gespräch am 10.12.2026"]);
  assert.deepEqual(words("de", "lehrstelle-du").slice(1), ["Einladung am 10.12.2026", "Einladung am 10.12.2026"]);
  assert.deepEqual(words("fr", "stelle-sie").slice(1), ["Entretien le 10.12.2026", "Entretien le 10.12.2026"]);
  assert.deepEqual(words("fr", "lehrstelle-du").slice(1), ["Invitation le 10.12.2026", "Invitation le 10.12.2026"]);
  assert.deepEqual(words("en", "stelle-sie").slice(1), ["Interview on 10.12.2026", "Interview on 10.12.2026"]);
  assert.deepEqual(words("en", "lehrstelle-du").slice(1), ["Invitation on 10.12.2026", "Invitation on 10.12.2026"]);
  // Only the list's column holds the words together; the «Danach» line on Heute keeps its plain spaces
  for (const language of ["de", "fr", "en"]) assert.ok(!words(language, "stelle-sie").join(" ").includes(NBSP), language);
});

test("a past interview and a plain deadline keep their wording on Heute and in Bis wann (#515)", () => {
  const rows = L.mitSchritten([b("p", "Gespräch", { gespraech_am: "2026-12-02" }), b("m", "Gemerkt", { frist: "2026-12-10" })],
    new Map(), new Map(), new Map(), "2026-12-06");
  const t = (key, values) => texte.text(key, "stelle-sie", values);
  assert.deepEqual(rows.map(row => [L.schrittText(row.schritt, 1, t).zusatz, L.whenText(row.schritt, t), A.dueText(row, t)]), [
    ["Gespräch am 02.12.2026", "Gespräch am 02.12.2026", "Gespräch am 02.12.2026"],
    ["bewerben oder verwerfen", "Frist 10.12.2026", "10.12.2026"]]);
});

test("German stays as it was", () => {
  assert.deepEqual(shown().map(([, text]) => text), ["Gespräch bei Muster Bank vorbereiten", "Gespräch bei Muster Bank",
    "Frist für Netzplaner:in, Beispiel Energie AG", "Nachfragen bei Beispiel Versicherung, falls keine Antwort da ist"]);
  assert.equal(shown({ apprenticeship: true })[1][1], "Einladung bei Muster Bank");
  assert.deepEqual(hints(), ["aus der Suche vom 10.11.", "2 Fristen in dieser Woche", "1 Gespräch", "1 Zusage, 2 Absagen, 1 verworfen"]);
  assert.equal(H.waiting(4).values.anzahl, "Vier");
  assert.equal(H.todayLine(FIRST_OF_DECEMBER), FIRST_OF_DECEMBER.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" }));
  assert.equal(H.todayLine(MONDAY), "Montag, 23. November");
  assert.equal(H.passResult({ bewerben: 1, verworfen: 2 }), "Durchgang fertig: 1 zum Bewerben, 2 verworfen.");
  assert.deepEqual(["Gemerkt", "Beworben", "Gespräch", "Absage"].map(s => texte.statusName(s, "stelle-sie")),
    ["Gemerkt", "Beworben", "Gespräch", "Absage"]);
});
