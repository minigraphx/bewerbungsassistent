// The shared search logic in French and English (#421, G10, docs/design/sprachen.md): the texts treffer-logik.js,
// suche-anzeige.js, suchbegriffe-logik.js, verworfen-woerter-logik.js, firmen-logik.js and kununu-pruefen.js build at
// run time come in the app language with the catalog in bewerbungen/sprachen/ as /uebersetzung.js hands it to the
// pages. Search terms, cantons, places, portals, company names, title words and the lines of the search profile are
// data and stay German inside a French or English sentence; German stays as it was. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const T = require("../seiten/treffer-logik.js");
const A = require("../seiten/suche-anzeige.js");
const S = require("../seiten/suchbegriffe-logik.js");
const V = require("../seiten/verworfen-woerter-logik.js");
const F = require("../seiten/firmen-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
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

/** Runs `check` with the app in `language`, then gives the page back its own language. */
function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = check => ({ de: check(), fr: inLanguage("fr", check), en: inLanguage("en", check) });

// ---------- treffer-logik.js: rating all hits ----------

const ESTIMATE = { anzahl: 12, kosten: 0.35, dauer_minuten: 3, laden: [], nicht_ladbar: [], guthaben: 4.8, danach: 4.45,
                   reicht_fuer: null, waehrung: "CHF" };

test("the progress of rating all hits comes in the app language", () => {
  assert.deepEqual(inAll(() => T.pruefSchritt({ bewertet: 0, von: 14 }, ["a", "b", "c"], 2)), {
    de: "Stellen 1 bis 3 von 14 prüfen …",
    fr: "Évaluation des offres 1 à 3 sur 14…",
    en: "Rating jobs 1 to 3 of 14…",
  });
  assert.deepEqual(inAll(() => T.pruefSchritt({ bewertet: 4, von: 14 }, ["e"], 12)), {
    de: `Stelle 5 von 14 prüfen, seit 12${NBSP}Sekunden …`,
    fr: `Évaluation de l'offre 5 sur 14, depuis 12${NBSP}secondes…`,
    en: `Rating job 5 of 14, for 12${NBSP}seconds…`,
  });
  assert.deepEqual(inAll(() => T.inseratSchritt({ fertig: 1, von: 3 })), {
    de: "Inserat 2 von 3 holen …", fr: "Récupération de l'annonce 2 sur 3…", en: "Fetching ad 2 of 3…",
  });
});

test("the question before the run names jobs, cost and credit in the app language", () => {
  const question = inAll(() => T.confirmation(ESTIMATE, false, true));
  assert.equal(question.de.title, "12 Stellen prüfen?");
  assert.equal(question.fr.title, `Évaluer 12 offres${NBSP}?`);
  assert.equal(question.en.title, "Rate 12 jobs?");
  assert.deepEqual(question.fr.sentences, [
    "L'IA évalue 12 offres encore sans note.",
    `Cela coûte environ CHF${NBSP}0.35 et prend environ 3${NBSP}minutes.`,
    `Il reste CHF${NBSP}4.80 de crédit, ensuite environ CHF${NBSP}4.45.`,
  ]);
  assert.deepEqual(question.en.sentences, [
    "The AI rates 12 jobs without a grade yet.",
    `This costs about CHF${NBSP}0.35 and takes about 3${NBSP}minutes.`,
    `CHF${NBSP}4.80 of credit is left, afterwards about CHF${NBSP}4.45.`,
  ]);
  assert.equal(inLanguage("fr", () => T.confirmation({ ...ESTIMATE, anzahl: 1 }, true, true).title),
    `Évaluer 1 place d'apprentissage${NBSP}?`);
});

test("the cost line and a used-up credit keep the word that links to a new code", () => {
  const line = inAll(() => T.estimateLine({ ...ESTIMATE, anzahl: 2, kosten: 0.06, dauer_minuten: 1, reicht_fuer: 1, danach: 0 }));
  assert.equal(line.de, `Etwa CHF${NBSP}0.06 und 1${NBSP}Minute. Das Guthaben reicht für etwa 1 Stelle.`);
  assert.equal(line.fr, `Environ CHF${NBSP}0.06 et 1${NBSP}minute. Le crédit suffit pour environ 1 offre.`);
  assert.equal(line.en, `About CHF${NBSP}0.06 and 1${NBSP}minute. The credit is enough for about 1 job.`);
  const usedUp = inAll(() => T.costLine({ ...ESTIMATE, guthaben: 0, danach: 0 }).text);
  assert.match(usedUp.fr, /demander/);
  assert.match(usedUp.en, /request/);
});

test("the end of a run, the second look and the open hits come in the app language", () => {
  const stand = { bewertet: 10, von: 14, offen: [], ohneText: 0, gestoppt: true, kosten: 0.12 };
  assert.deepEqual(inAll(() => T.schlussText(stand, 4, "CHF")), {
    de: `10 von 14 Treffern bewertet, angehalten, noch 4 offen. Kosten: CHF${NBSP}0.12.`,
    fr: `Résultats évalués${NBSP}: 10 sur 14, arrêtée, encore 4 sans note. Coût${NBSP}: CHF${NBSP}0.12.`,
    en: `Results rated: 10 of 14, stopped, 4 still unrated. Cost: CHF${NBSP}0.12.`,
  });
  assert.equal(inLanguage("en", () => T.schlussText({ ...stand, gestoppt: false, offen: ["a", "b"] }, 0, "CHF")),
    `Results rated: 10 of 14, 2 without a usable answer, which can be retried individually. Cost: CHF${NBSP}0.12.`);
  const bewertung = { nachpruefung: { noten: [5, 4] } };
  assert.equal(inLanguage("en", () => T.nachpruefungText(bewertung, String)),
    "Checked again: rated alone, grades 5 and 4; the lower one counts.");
  assert.deepEqual(inAll(() => T.offenText(1, false)), {
    de: "1 Stelle ist noch nicht geprüft.", fr: "1 offre n'est pas encore évaluée.", en: "1 job is not rated yet.",
  });
});

test("what is searched for after the choice on Suche einstellen is a sentence of its own in every language", () => {
  assert.deepEqual(inAll(() => T.gesuchtText(["lehrstelle", "schnupperlehre"])), {
    de: "Gesucht wird: Lehrstellen und Schnupperlehren.",
    fr: `Recherche${NBSP}: places d'apprentissage et stages d'orientation.`,
    en: "Searching for: apprenticeships and trial apprenticeships.",
  });
  assert.equal(T.gesuchtText(["schnupperlehre"]), "Gesucht wird: Schnupperlehren.");
  const source = fs.readFileSync(path.join(SEITEN, "suche-einstellen.js"), "utf8");
  assert.doesNotMatch(source, /suchen\$\//, "Suche einstellen no longer cuts a word off a visible label");
  assert.match(source, /logik\.gesuchtText\(angebote\)/);
});

// ---------- suche-anzeige.js: the line of the settings, the empty list and the last search ----------

test("the summary of the search keeps search terms, cantons and places as they are", () => {
  const settings = { begriffe: ["Projektleiter", "Bauführer", "Polier", "Kalkulator"],
                     region: { kantone: ["Bern", "Solothurn"], orte: ["Thun"] }, portale: 3 };
  assert.deepEqual(inAll(() => A.zusammenfassung(settings)), {
    de: ["Sucht nach Projektleiter, Bauführer, Polier und 1 weiteren", "Kantone Bern und Solothurn", "3 Portale"],
    fr: [`Recherche${NBSP}: Projektleiter, Bauführer, Polier et 1 autre`, "Cantons Bern et Solothurn", "3 portails"],
    en: ["Searches for Projektleiter, Bauführer, Polier and 1 more", "Cantons Bern and Solothurn", "3 portals"],
  });
  const more = { begriffe: [...settings.begriffe, "Maurer"] };
  assert.deepEqual(inAll(() => A.zusammenfassung(more)[0]), {
    de: "Sucht nach Projektleiter, Bauführer, Polier und 2 weiteren",
    fr: `Recherche${NBSP}: Projektleiter, Bauführer, Polier et 2 autres`,
    en: "Searches for Projektleiter, Bauführer, Polier and 2 more",
  });
  assert.equal(inLanguage("fr", () => A.zusammenfassung({ begriffe: ["Polier"] })[0]), `Recherche${NBSP}: Polier`);
  assert.equal(inLanguage("fr", () => A.nischenText({ nischen: true, kantone: ["Bern"] }, false, true)),
    "Recherche sans lieu. Sont conservées les offres dans Bern, dans tes localités ou en télétravail.");
  assert.equal(inLanguage("en", () => A.nischenText({ nischen: true, kantone: ["Bern"] }, false, false)),
    "Searched without a place. Jobs in Bern, in your places or with remote work are kept.");
});

test("a time window of one day is a day in French and English, and stays as it was in German", () => {
  assert.deepEqual(inAll(() => A.zeitfensterWahl(1)[0].text), { de: "1 Tage", fr: "1 jour", en: "1 day" });
});

test("the empty lists and the line of the last search come in the app language", () => {
  assert.deepEqual(inLanguage("fr", () => A.leer("neu", false, "")),
    { titel: "Pas encore de recherche.", text: "La première recherche prend quelques minutes." });
  assert.equal(inLanguage("en", () => A.NOCH_NICHT.titel), "Not searched yet.");
  assert.equal(inLanguage("en", () => A.OHNE_ERWEITERUNG), "Set up the extension first.");
  const alle = [{ zustand: "neu" }, { zustand: "neu" }, { zustand: "verworfen" }];
  assert.deepEqual(inAll(() => A.letzteSuche({ datum: "2026-11-20", portale: { "jobs.ch": {} } }, alle, d => d)), {
    de: ["Letzte Suche am 2026-11-20", "jobs.ch", "3 Treffer, 2 neu"],
    fr: ["Dernière recherche le 2026-11-20", "jobs.ch", "3 offres, dont 2 nouvelles"],
    en: ["Last search on 2026-11-20", "jobs.ch", "3 results, 2 new"],
  });
  assert.deepEqual(inLanguage("en", () => A.zeitfensterWahl(21).map(w => w.text).slice(1, 3)), ["14 days", "21 days (default)"]);
});

// #524, UI/UX ruling 7.12.2026: the Stellen header has entries of its own. French counts «offres» and writes zero in
// words; the new part follows only a total of at least one. Firmen, the search-term figures and the sidebar keep the
// shared «{anzahl} Treffer» and «{anzahl} neu».
const HEADER = [
  [0, 0, { de: "keine Treffer", fr: "aucune offre", en: "no results" }],
  [1, 0, { de: "1 Treffer, 0 neu", fr: "1 offre, aucune nouvelle", en: "1 result, 0 new" }],
  [1, 1, { de: "1 Treffer, 1 neu", fr: "1 offre, dont 1 nouvelle", en: "1 result, 1 new" }],
  [12, 0, { de: "12 Treffer, 0 neu", fr: "12 offres, aucune nouvelle", en: "12 results, 0 new" }],
  [12, 1, { de: "12 Treffer, 1 neu", fr: "12 offres, dont 1 nouvelle", en: "12 results, 1 new" }],
  [12, 3, { de: "12 Treffer, 3 neu", fr: "12 offres, dont 3 nouvelles", en: "12 results, 3 new" }],
];

test("the Stellen header counts 0, 1 and n hits with 0, 1 and m new ones in its own words (#524)", () => {
  for (const [alle, neu, expected] of HEADER) assert.deepEqual(inAll(() => A.trefferZahl(alle, neu)), expected, `${alle} hits, ${neu} new`);
});

test("the header's words are its own: Firmen still reads «1 résultat, 1 à voir», apprenticeships read as jobs (#524)", () => {
  assert.deepEqual(inAll(() => F.trefferText([{ zustand: "neu" }])), { de: "1 Treffer, 1 neu", fr: "1 résultat, 1 à voir", en: "1 result, 1 new" });
  const keys = Object.keys(texte.TEXTE).filter(key => key.startsWith("stellen.kopf."));
  assert.equal(keys.length, 6, "a total and a new part for none, one and many");
  for (const language of ["de", "fr", "en"]) {
    inLanguage(language, () => {
      for (const key of keys) assert.equal(texte.text(key, "lehrstelle-du"), texte.text(key, "stelle-sie"), `${language} ${key}`);
    });
  }
});

test("a run on one portal names it as the app does in the header (#524)", () => {
  const line = A.letzteSuche({ datum: "2026-11-20", portale: { "job-room": {} } }, [{ zustand: "neu" }], d => d, "", { "job-room": "Job-Room" });
  assert.deepEqual(line, ["Letzte Suche am 2026-11-20", "Job-Room", "1 Treffer, 1 neu"]);
});

test("the tab of saved hits and a hit without a grade use the ruled words (#524)", () => {
  assert.deepEqual(inAll(() => texte.t("In Bewerbungen")), { de: "In Bewerbungen", fr: "Dans les candidatures", en: "In applications" });
  assert.deepEqual(inAll(() => texte.t("noch keine Note")), { de: "noch keine Note", fr: "pas encore de note", en: "no grade yet" });
});

// #507: «jobs.ch: Antwort 500 Sobald die Suche …» ran the reason into the catch-up sentence, and the status stayed German.
// The catch-up sentence comes from search_window.py, already in the app language, as the page gets it.
const CATCH_UP = "Sobald die Suche dort wieder geht, holt sie die Inserate ab {start} nach.";
const catchUp = () => texte.t(CATCH_UP, { start: "06.11.2026" });
const CAUGHT_UP = {
  de: "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach.",
  fr: "Dès que la recherche y fonctionne à nouveau, elle rattrape les annonces depuis le 06.11.2026.",
  en: "As soon as the search works there again, it catches up on the ads from 06.11.2026.",
};

// The page builds its lines with problemZeilen: one line per portal with a problem. Since #578 only a portal the run
// did not search carries the catch-up sentence, so a line with one is such a portal.
const lineOf = (problem, catchUpSentence) => A.problemZeilen(
  { "jobs.ch": { problem, ...(catchUpSentence ? { nicht_gesucht: true } : {}) }, "job-room": { problem: "" } }, [],
  catchUpSentence ? { "jobs.ch": catchUpSentence } : {})[0];
const NOT_SEARCHED = { de: "jobs.ch: nicht durchsucht.", fr: `jobs.ch${NBSP}: pas parcouru.`, en: "jobs.ch: not searched." };

test("a portal's 5xx status is a sentence after the portal, in the app language, before the catch-up (#507, #578)", () => {
  assert.deepEqual(inAll(catchUp), CAUGHT_UP, "the catch-up sentence as the page gets it");
  assert.deepEqual(inAll(() => lineOf("jobs.ch: Antwort 500", catchUp())), {
    de: `${NOT_SEARCHED.de} Die Seite hat gerade ein Problem (Fehler 500). ${CAUGHT_UP.de}`,
    fr: `${NOT_SEARCHED.fr} Le site a un problème en ce moment (erreur 500). ${CAUGHT_UP.fr}`,
    en: `${NOT_SEARCHED.en} The site is having a problem right now (error 500). ${CAUGHT_UP.en}`,
  });
  assert.equal(inLanguage("en", () => lineOf("jobs.ch: Antwort 503", catchUp())),
    `${NOT_SEARCHED.en} The site is having a problem right now (error 503). ${CAUGHT_UP.en}`, "every code from 500 to 599");
});

test("a 429 and the other classes of status have their own sentences (#507, #578)", () => {
  assert.deepEqual(inAll(() => lineOf("jobs.ch: Antwort 429")), {
    de: "jobs.ch: Die Seite lässt gerade keine weiteren Anfragen zu (Fehler 429).",
    fr: `jobs.ch${NBSP}: le site n'accepte plus de demandes pour l'instant (erreur 429).`,
    en: "jobs.ch: The site isn't accepting more requests right now (error 429).",
  });
  assert.deepEqual(inAll(() => [401, 403, 404, 410, 418].map(code => lineOf(`jobs.ch: Antwort ${code}`))), {
    de: ["jobs.ch: Die Seite hat die Anfrage abgelehnt (Fehler 401).", "jobs.ch: Die Seite hat die Anfrage abgelehnt (Fehler 403).",
      "jobs.ch: Die Seite hat die Adresse nicht gefunden (Fehler 404).", "jobs.ch: Die Seite hat die Adresse nicht gefunden (Fehler 410).",
      "jobs.ch: Die Seite hat mit Fehler 418 geantwortet."],
    fr: [`jobs.ch${NBSP}: le site a refusé la demande (erreur 401).`, `jobs.ch${NBSP}: le site a refusé la demande (erreur 403).`,
      `jobs.ch${NBSP}: le site n'a pas trouvé la page (erreur 404).`, `jobs.ch${NBSP}: le site n'a pas trouvé la page (erreur 410).`,
      `jobs.ch${NBSP}: le site a répondu avec l'erreur 418.`],
    en: ["jobs.ch: The site refused the request (error 401).", "jobs.ch: The site refused the request (error 403).",
      "jobs.ch: The site couldn't find the page (error 404).", "jobs.ch: The site couldn't find the page (error 410).",
      "jobs.ch: The site answered with error 418."],
  });
});

test("another reason keeps its words after the portal, in French «jobs.ch : …» with a no-break space (#507)", () => {
  assert.deepEqual(inAll(() => lineOf("jobs.ch: Seite nicht geladen")), {
    de: "jobs.ch: Seite nicht geladen.",
    fr: `jobs.ch${NBSP}: Seite nicht geladen.`,
    en: "jobs.ch: Seite nicht geladen.",
  });
  assert.deepEqual(inAll(() => lineOf("jobs.ch: Seite nicht geladen", catchUp())), {
    de: `${NOT_SEARCHED.de} Seite nicht geladen. ${CAUGHT_UP.de}`,
    fr: `${NOT_SEARCHED.fr} Seite nicht geladen. ${CAUGHT_UP.fr}`,
    en: `${NOT_SEARCHED.en} Seite nicht geladen. ${CAUGHT_UP.en}`,
  });
  assert.ok(inLanguage("fr", () => lineOf("jobs.ch: Die Antwort ist kein JSON mehr.")).startsWith(`jobs.ch${NBSP}: `));
  assert.equal(inLanguage("fr", () => lineOf("jobs.ch: Die Antwort ist kein JSON mehr.")), `jobs.ch${NBSP}: Die Antwort ist kein JSON mehr.`,
    "only a status with its code becomes a sentence");
});

test("every problem line ends as a sentence, with or without a catch-up sentence, and never twice (#507)", () => {
  assert.deepEqual(inAll(() => lineOf("jobs.ch: Seite nicht geladen")),
    { de: "jobs.ch: Seite nicht geladen.", fr: `jobs.ch${NBSP}: Seite nicht geladen.`, en: "jobs.ch: Seite nicht geladen." });
  for (const end of [".", "!", "?"]) {
    assert.equal(inLanguage("en", () => lineOf(`jobs.ch: Seite nicht geladen${end}`, catchUp())),
      `${NOT_SEARCHED.en} Seite nicht geladen${end} ${CAUGHT_UP.en}`, `a reason ending in «${end}» gets no second mark`);
    assert.equal(inLanguage("de", () => lineOf(`jobs.ch: Seite nicht geladen${end}`)), `jobs.ch: Seite nicht geladen${end}`);
  }
  assert.equal(inLanguage("de", () => lineOf("jobs.ch: Antwort 500 jobs.ch: Seite nicht geladen")),
    "jobs.ch: Die Seite hat gerade ein Problem (Fehler 500). Seite nicht geladen.", "each reason of the portal in turn, the portal named once");
  assert.equal(inLanguage("de", () => lineOf("jobs.ch: Antwort 500 2 weitere neue Inserate kommen bei der nächsten Suche dran.")),
    "jobs.ch: Die Seite hat gerade ein Problem (Fehler 500). 2 weitere neue Inserate kommen bei der nächsten Suche dran.",
    "what the extension adds after a status stays after its sentence");
});

// ---------- portal-status.js: why an ad text is missing (text_fehlt) ----------

const P = require("../seiten/portal-status.js");
const MISSING_429 = { grund: "Das Inserat von jobs.ch liess sich nicht laden. Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.",
  weg: "Das Inserat öffnen und es mit der Erweiterung speichern.", portal: "jobs.ch", status: 429, warnung: true };

test("a missing ad text names a portal's status as the problem lines do, then that the extension tries again (#507)", () => {
  assert.deepEqual(inAll(() => P.missingReason(MISSING_429)), {
    de: "jobs.ch lässt gerade keine weiteren Anfragen zu (Fehler 429). Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.",
    fr: "jobs.ch n'accepte plus de demandes pour l'instant (erreur 429). Au prochain démarrage de l'app, l'extension recharge l'annonce.",
    en: "jobs.ch isn't accepting more requests right now (error 429). The next time the app starts, the extension loads the ad again.",
  });
  const { status, ...other } = MISSING_429;
  assert.equal(inLanguage("fr", () => P.missingReason(other)), other.grund, "another failure as the app words it");
  assert.equal(P.missingReason({ ...other, fehler: "Antwort 429" }), other.grund,
    "the extension's words of an older app are never read (#527)");
  assert.equal(P.missingReason(null), "");
  assert.equal(inLanguage("en", () => T.fehlenderText({ ohne_text: true, text_fehlt: MISSING_429 }).text),
    "jobs.ch isn't accepting more requests right now (error 429). The next time the app starts, the extension loads the ad again. "
    + "Das Inserat öffnen und es mit der Erweiterung speichern.", "a hit's details on Stellen, its way as the app sent it");
});

// ---------- verworfen-woerter-logik.js: a word of dismissed hits ----------

test("the proposal to exclude a title word keeps the word as it is", () => {
  const vorschlag = { wort: "Aussendienst", verworfen: 3, andere: 2 };
  assert.deepEqual(inAll(() => V.satz(vorschlag, "stelle-du", texte)), {
    de: "Unter «Passt nicht» haben 3 Stellen «Aussendienst» im Titel.",
    fr: `Dans «${NBSP}Ne convient pas${NBSP}», 3 offres ont «${NBSP}Aussendienst${NBSP}» dans le titre.`,
    en: "Under “Does not fit”, 3 jobs have “Aussendienst” in the title.",
  });
  assert.equal(inLanguage("en", () => V.knopf(vorschlag)), "Stop showing “Aussendienst”");
  assert.equal(inLanguage("fr", () => V.filterText(1, "Aussendienst")),
    `Affichée${NBSP}: 1 offre de «${NBSP}Ne convient pas${NBSP}» avec «${NBSP}Aussendienst${NBSP}» dans le titre.`);
  assert.equal(inLanguage("en", () => V.andere(vorschlag)), "2 jobs not under “Does not fit” also have this word in the title.");
});

// ---------- firmen-logik.js and kununu-pruefen.js: kununu ----------

test("what a kununu check says keeps the company name and kununu as names", () => {
  const gefunden = { gelesen: true, kununu: { zustand: "gefunden", wert: 3.8, bewertungen: 214 } };
  assert.deepEqual(inAll(() => F.pruefErgebnis(gefunden, "Muster AG").text), {
    de: "Muster AG: kununu 3.8 von 5, 214 Bewertungen.",
    fr: `Muster AG${NBSP}: kununu 3.8 sur 5, 214 avis.`,
    en: "Muster AG: kununu 3.8 of 5, 214 reviews.",
  });
  assert.equal(inLanguage("en", () => F.pruefErgebnis({ gelesen: true, kununu: { zustand: "keine" } }, "Muster AG").text),
    "Muster AG: no reviews on kununu yet.");
});

test("a page that could not be read says where to enter the value, without cutting a translated sentence", () => {
  const ungelesen = wo => F.pruefErgebnis({ gelesen: false }, "Muster AG", { wo }).text;
  assert.equal(ungelesen("Firmen"),
    "Bei kununu liess sich für Muster AG kein Wert lesen. Der Tab bleibt offen; der Wert lässt sich unter Firmen von Hand eintragen.");
  assert.equal(inLanguage("fr", () => ungelesen("Entreprises")),
    `Aucune valeur n'a pu être lue sur kununu pour Muster AG. L'onglet reste ouvert${NBSP}; la valeur peut être saisie à la main sous Entreprises.`);
  assert.equal(inLanguage("en", () => ungelesen("")),
    "No value could be read on kununu for Muster AG. The tab stays open; the value can be entered by hand.");
});

test("the kununu mark and the company row come in the app language", () => {
  const firma = { schluessel: "muster-ag", name: "Muster AG", treffer: [], bewerbungen: [],
                  kununu: { zustand: "gefunden", wert: 3.8, bewertungen: 6, geprueft_am: "2026-11-20", seite: "ch" } };
  assert.deepEqual(inLanguage("fr", () => F.marke(firma)),
    { text: "kununu 3.8 sur 5, peu d'avis", vorlesen: "kununu 3.8 sur 5, seulement 6 avis", art: "wenige" });
  const zeile = inLanguage("en", () => F.firmenZeile(firma, "2026-11-21"));
  assert.equal(zeile.titel, "Muster AG on kununu");
  assert.equal(zeile.datum, "Checked on 20.11.2026");
  assert.ok(zeile.angaben.includes("Only 6 reviews, not very telling."), zeile.angaben.join(" | "));
});

/** kununu-pruefen.js in a small stand-in for the page, whose wait for the extension ends at once. */
function kununuPage() {
  const window = { Texte: texte, FirmenLogik: F, addEventListener() {}, removeEventListener() {}, postMessage() {} };
  const context = { window, document: { documentElement: { dataset: { bewerbungsbegleiterErweiterung: "1" } } },
                    location: { origin: "http://127.0.0.1" }, setTimeout: fn => { queueMicrotask(fn); return 1; },
                    clearTimeout() {} };
  vm.runInNewContext(fs.readFileSync(path.join(SEITEN, "kununu-pruefen.js"), "utf8"), context);
  return window.KununuPruefen;
}

test("an extension that does not answer is said in the app language", async () => {
  // the answer is an object of the page's own realm, so only its text is compared
  const pruefe = async () => (await kununuPage().pruefe({ schluessel: "muster-ag", name: "Muster AG" })).fehler;
  assert.equal(await pruefe(), "Die Erweiterung antwortet nicht. Bitte sie neu laden und es nochmals versuchen.");
  texte.setzeSprache("en", catalogFor("en"));
  try {
    assert.equal(await pruefe(), "The extension is not responding. Please reload it and try again.");
  } finally {
    texte.setzeSprache();
  }
});

// ---------- suchbegriffe-logik.js: checking the search terms ----------

test("the texts of the check come in the app language, in du only for the du set", () => {
  assert.equal(inLanguage("fr", () => S.texte("stelle-du").satz),
    "L'IA propose, tu décides. Le profil de recherche ne change que lorsque tu appliques.");
  assert.equal(inLanguage("fr", () => S.texte("stelle-sie").satz),
    "L'IA propose, vous décidez. Le profil de recherche ne change que lorsque vous appliquez.");
  assert.equal(inLanguage("en", () => S.texte("stelle-sie").wartenNotiz),
    `Usually under 30${NBSP}seconds. The search profile does not change until you apply something.`);
  assert.equal(inLanguage("en", () => S.HAUPTKNOPF), "Apply selection");
  assert.deepEqual(inLanguage("fr", () => S.TABELLE_SPALTEN),
    ["Terme", "Recherches", "Résultats", "filtrés", "seulement via ce terme", "dès la note 4"]);
});

test("the notice about a title filter term keeps the term and names the title filter as the app does", () => {
  const beleg = { begriff: "Engineer", anzahl: 1, alle: 40, unter: 1, beispiele: ["Sales Engineer"] };
  assert.deepEqual(inAll(() => S.hinweisText(beleg)), {
    de: "«Engineer» im Titelfilter: 1 von 40 Treffern, 1 davon unter Note 4, zum Beispiel Sales Engineer.",
    fr: `«${NBSP}Engineer${NBSP}» dans le filtre de titre${NBSP}: 1 sur 40 résultats, dont 1 sous la note 4, par exemple Sales Engineer.`,
    en: "“Engineer” in the title filter: 1 of 40 results, 1 of them below grade 4, for example Sales Engineer.",
  });
  assert.equal(inLanguage("en", () => S.belegSatz({ ...beleg, anzahl: 9 })),
    "Only through “Engineer”: 9 of 40 results, 1 of them below grade 4.");
});

test("the counted numbers from a single search run say so in French and English, and stay as they were in German", () => {
  assert.deepEqual(inAll(() => S.gezaehltUnterzeile({ noetig: 1 })), {
    de: "Aus den letzten 1 Suchläufen, gezählt von der App, nicht von der KI. Treffer zählt sie bei jeder Suche, Stellen nur einmal.",
    fr: "D'après la dernière série de recherches, comptée par l'app, pas par l'IA. Elle compte les résultats à chaque recherche, les offres une seule fois.",
    en: "From the last search run, counted by the app, not by the AI. It counts results at every search, jobs only once.",
  });
  assert.equal(inLanguage("fr", () => S.gezaehltUnterzeile({ noetig: 3 })),
    "D'après les 3 dernières séries de recherches, comptées par l'app, pas par l'IA. Elle compte les résultats à chaque recherche, les offres une seule fois.");
});

test("what was applied and what is too many come in the app language", () => {
  assert.equal(inLanguage("en", () => S.uebernommen(2, 1)),
    "Applied: 2 new terms, 1 removed. The next search uses it. The previous version stays under Drafts.");
  assert.equal(inLanguage("fr", () => S.kopfTeile(1).join(" · ")), "Proposition de l'IA · 1 modification");
  const gesperrt = { gesperrt: "x", zu_viel: { positiv: 2 } };
  assert.equal(inLanguage("fr", () => S.ansage({ gesperrt: "" }, gesperrt)),
    `Encore 2 termes de trop dans «${NBSP}Le titre contient l'un d'eux${NBSP}»`);
  assert.equal(inLanguage("en", () => S.ansage(gesperrt, { gesperrt: "" })), "The selection can be applied.");
});

test("the lines of the search profile stay German in every language", () => {
  const antwort = { nischen: ["E-Learning"], nur_zeilen: [{ portale: ["jobs.ch", "job-room"], begriffe: ["Didaktik"] }] };
  const namen = check => check().map(zeile => zeile.name);
  assert.deepEqual(inLanguage("fr", () => namen(() => S.endstandZeilen(antwort))),
    ["Nischen (ohne Ort suchen)", "Nur jobs.ch, job-room"]);
  assert.deepEqual(inLanguage("en", () => S.endstand({ suchbegriffe: [], positiv: [], ausschluss: [] },
    { suchbegriffe: ["Didaktik"], positiv: [], ausschluss: [] }).map(b => b.name)),
  ["Search terms", "Title contains one of them", "Title contains none of them"]);
});

test("the counted marks keep the keyword and name the title filter as the app does", () => {
  const counts = { genug: true, begriffe: [{ begriff: "Trainer", marke: "ohne_ertrag", suchen: 6, treffer_portale: 4,
    aussortiert: 4, ohne_pflichtbezug: 0, ausserhalb_region: 0 }] };
  assert.deepEqual(inLanguage("fr", () => S.markiert(counts)), [{ name: `«${NBSP}Trainer${NBSP}»`, marke: "improductif",
    rest: `${NBSP}: 6 recherches, 4 résultats, tous filtrés par le filtre de titre.` }]);
  assert.equal(inLanguage("en", () => S.markiert(counts)[0].marke), "unproductive");
  assert.deepEqual(S.markiert(counts), [{ name: "„Trainer“", marke: "ohne Ertrag",
    rest: ": 6 Suchen, 4 Treffer, alle vom Titelfilter aussortiert." }]);
});
