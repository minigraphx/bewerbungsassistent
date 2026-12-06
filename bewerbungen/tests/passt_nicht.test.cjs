// Hits say «Passt nicht» where they said «Verwerfen» (#489, G143, UI/UX ruling on #483): every text of Stellen, Firmen
// and Suche einstellen about such hits, word for word in de, fr and en, with the catalog in bewerbungen/sprachen/ as
// /uebersetzung.js hands it to the pages. The stored state stays «verworfen», and an application keeps «Verworfen».
// French puts a no-break space before «:» and inside « ». Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const anzeige = require("../seiten/suche-anzeige.js");
const W = require("../seiten/wieder-logik.js");
const M = require("../seiten/merken-ab-note-logik.js");
const F = require("../seiten/firmen-logik.js");
const V = require("../seiten/verworfen-woerter-logik.js");
const K = require("../seiten/ki-ausschluesse-logik.js");
const T = require("../seiten/treffer-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before «:» and inside « »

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

function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = check => ({ de: check(), fr: inLanguage("fr", check), en: inLanguage("en", check) });
const tr = (de, frText, en) => ({ de, fr: fr(frText), en });

/** The tabs of a page in their order, each as its label without the count. */
function tabs(page) {
  const html = fs.readFileSync(path.join(SEITEN, page), "utf8");
  return [...html.matchAll(/<a class="tabs__tab"[^>]*data-reiter="([^"]+)"[^>]*>([^<]*)</g)].map(([, name, label]) => [name, label.trim()]);
}

test("the button and the tab say «Passt nicht», between Nicht jetzt and Firmen, on Stellen and on Firmen", () => {
  assert.deepEqual(inAll(() => texte.t("Passt nicht")), tr("Passt nicht", "Ne convient pas", "Does not fit"));
  // #483 puts «Nicht jetzt» before it (tests/nicht_jetzt.test.cjs)
  const order = [["neu", "Neu"], ["in-bewerbungen", "In Bewerbungen"], ["nicht-jetzt", "Nicht jetzt"], ["verworfen", "Passt nicht"],
    ["firmen", "Firmen"]];
  assert.deepEqual(tabs("treffer.html"), order, "the address stays #verworfen");
  assert.deepEqual(tabs("firmen.html"), order);
});

test("the empty tab says there is nothing yet", () => {
  assert.deepEqual(inAll(() => anzeige.leer("verworfen", true, "")),
    { de: { titel: "Hier steht noch nichts.", text: "" }, fr: { titel: "Rien ici pour l'instant.", text: "" },
      en: { titel: "Nothing here yet.", text: "" } });
});

test("the caption of the tab says what the hits there are for jobs, and how one comes back for apprenticeships", () => {
  const caption = satz => inAll(() => texte.text("suche.passt-nicht", satz));
  const jobs = tr("Stellen, die nicht passen. Aus ihnen schlägt die App vor, was die Suche künftig weglässt.",
    "Des offres qui ne conviennent pas. L'app s'en sert pour proposer ce que la recherche ignorera à l'avenir.",
    "Jobs that do not fit. From them, the app suggests what the search leaves out in future.");
  assert.deepEqual(caption("stelle-sie"), jobs);
  assert.deepEqual(caption("stelle-du"), jobs);
  // UI/UX ruling on #489: suggestions from these hits exist only for jobs, so the apprenticeship caption names «Zurückholen»,
  // which puts a hit back under «Neu» (routes_search.discard with zurueck)
  assert.deepEqual(caption("lehrstelle-du"), tr(
    "Lehrstellen, die nicht passen. Mit «Zurückholen» kommt eine wieder zu Neu.",
    "Places d'apprentissage qui ne conviennent pas. «~Récupérer~» en remet une dans Nouvelles.",
    "Apprenticeships that do not fit. “Restore” puts one back under New."));
  assert.deepEqual(inAll(() => [texte.t("Zurückholen"), texte.t("Neu")]),
    { de: ["Zurückholen", "Neu"], fr: ["Récupérer", "Nouvelles"], en: ["Restore", "New"] }, "the caption names the labels the page shows");
});

test("a hit under «Passt nicht» that is advertised again stays there, and the run's hint counts it there", () => {
  const hit = { zustand: "verworfen", wieder_ausgeschrieben: [{ datum: "2026-11-18", portal: "jobs.ch", link: "https://www.jobs.ch/x" }] };
  const line = satz => inAll(() => W.discardedLine(hit, satz).text);
  const stays = de => tr(de, "Republiée le 18.11. Elle reste dans «~Ne convient pas~».", "Advertised again on 18.11. It stays under “Does not fit”.");
  // UI/UX ruling on #489: the German sentence names what stays, never a sentence-initial «Sie»
  assert.deepEqual(line("stelle-sie"), stays("Wieder ausgeschrieben am 18.11. Die Stelle bleibt unter «Passt nicht»."));
  assert.deepEqual(line("stelle-du"), stays("Wieder ausgeschrieben am 18.11. Die Stelle bleibt unter «Passt nicht»."));
  assert.deepEqual(line(undefined), stays("Wieder ausgeschrieben am 18.11. Die Stelle bleibt unter «Passt nicht»."));
  assert.deepEqual(line("lehrstelle-du"), stays("Wieder ausgeschrieben am 18.11. Die Lehrstelle bleibt unter «Passt nicht»."));
  const part = verworfen => inAll(() => W.runHint({ wieder_ausgeschrieben: { bewerbungen: 0, verworfen } }, () => ""));
  assert.equal(part(1).de, "1 Inserat aus dem letzten Suchlauf kannte die App schon, mit neuem Link: 1 unter «Passt nicht». "
    + "Es steht nicht unter Neu.");
  assert.ok(part(1).fr.includes(fr("1 dans «~Ne convient pas~»")), part(1).fr);
  assert.ok(part(1).en.includes("1 under “Does not fit”"), part(1).en);
  assert.ok(part(3).de.includes("3 unter «Passt nicht»"), part(3).de);
  assert.ok(part(3).fr.includes(fr("3 dans «~Ne convient pas~»")), part(3).fr);
  assert.ok(part(3).en.includes("3 under “Does not fit”"), part(3).en);
});

test("the repost line on the page says Lehrstelle in an apprenticeship's text set", () => {
  const vm = require("node:vm");
  const el = (tag, attrs, ...children) => ({ tag, attrs, children });
  const window = { App: { el }, WiederLogik: W };
  vm.runInNewContext(fs.readFileSync(path.join(SEITEN, "treffer-wieder.js"), "utf8"), { window });
  const hit = { zustand: "verworfen", wieder_ausgeschrieben: [{ datum: "2026-11-18", portal: "jobs.ch", link: "https://www.jobs.ch/x" }] };
  const said = satz => window.TrefferWieder.zeile(hit, satz).children[0];
  assert.equal(said("lehrstelle-du"), "Wieder ausgeschrieben am 18.11. Die Lehrstelle bleibt unter «Passt nicht». ");
  assert.equal(said("stelle-du"), "Wieder ausgeschrieben am 18.11. Die Stelle bleibt unter «Passt nicht». ");
});

test("saving all from a grade leaves the hits under «Passt nicht» as they are", () => {
  // #483 names «Nicht jetzt» in the same sentence
  assert.deepEqual(inAll(() => M.bestaetigung({ anzahl: 1, note: 4.5, treffer: [] }).nachsatz), tr(
    "Treffer ohne Note und solche, die schon gemerkt sind oder unter «Nicht jetzt» oder «Passt nicht» stehen, bleiben, wie sie sind.",
    "Les résultats sans note et ceux déjà mis de côté ou dans «~Pas maintenant~» ou «~Ne convient pas~» restent tels quels.",
    "Unrated results and those already saved or under “Not now” or “Does not fit” stay as they are."));
});

test("a company whose hits all do not fit says so on Firmen", () => {
  assert.deepEqual(inAll(() => F.trefferText([{ zustand: "verworfen" }])),
    tr("1 Treffer, passt nicht", "1 résultat, ne convient pas", "1 result, does not fit"));
  assert.deepEqual(inAll(() => F.trefferText([{ zustand: "verworfen" }, { zustand: "verworfen" }])),
    tr("2 Treffer, passen nicht", "2 résultats, ne conviennent pas", "2 results, do not fit"));
});

test("a title word of the hits under «Passt nicht» is proposed with their place", () => {
  const vorschlag = { wort: "Aussendienst", verworfen: 3, andere: 2 };
  const sentence = tr("Unter «Passt nicht» haben 3 Stellen «Aussendienst» im Titel.",
    "Dans «~Ne convient pas~», 3 offres ont «~Aussendienst~» dans le titre.",
    "Under “Does not fit”, 3 jobs have “Aussendienst” in the title.");
  assert.deepEqual(inAll(() => V.satz(vorschlag, "stelle-sie", texte)), sentence);
  assert.deepEqual(inAll(() => V.satz(vorschlag, "stelle-du", texte)), sentence);
  assert.deepEqual(inAll(() => V.andere({ ...vorschlag, andere: 1 })), tr(
    "Auch 1 Stelle, die nicht unter «Passt nicht» steht, hat dieses Wort im Titel.",
    "1 offre hors de «~Ne convient pas~» a aussi ce mot dans le titre.",
    "1 job not under “Does not fit” also has this word in the title."));
  assert.deepEqual(inAll(() => V.andere(vorschlag)), tr(
    "Auch 2 Stellen, die nicht unter «Passt nicht» stehen, haben dieses Wort im Titel.",
    "2 offres hors de «~Ne convient pas~» ont aussi ce mot dans le titre.",
    "2 jobs not under “Does not fit” also have this word in the title."));
  assert.deepEqual(inAll(() => V.filterText(1, "Aussendienst")), tr(
    "Gezeigt: 1 Stelle unter «Passt nicht» mit «Aussendienst» im Titel.",
    "Affichée~: 1 offre de «~Ne convient pas~» avec «~Aussendienst~» dans le titre.",
    "Shown: 1 job under “Does not fit” with “Aussendienst” in the title."));
  assert.deepEqual(inAll(() => V.filterText(3, "Aussendienst")), tr(
    "Gezeigt: 3 Stellen unter «Passt nicht» mit «Aussendienst» im Titel.",
    "Affichées~: 3 offres de «~Ne convient pas~» avec «~Aussendienst~» dans le titre.",
    "Shown: 3 jobs under “Does not fit” with “Aussendienst” in the title."));
  assert.deepEqual(inAll(() => V.nichtGeladen("x")), tr("Der Vorschlag aus «Passt nicht» fehlt. x",
    "La proposition tirée de «~Ne convient pas~» manque. x", "The suggestion from “Does not fit” is missing. x"));
});

test("the AI's reasons name the hits under «Passt nicht», heading and all", () => {
  const html = fs.readFileSync(path.join(SEITEN, "suche-einstellen.html"), "utf8");
  assert.match(html, /<h3 id="ki-ausschluesse-titel">Gründe aus «Passt nicht»<\/h3>/);
  assert.deepEqual(inAll(() => texte.t("Gründe aus «Passt nicht»")),
    tr("Gründe aus «Passt nicht»", "Motifs tirés de «~Ne convient pas~»", "Reasons from “Does not fit”"));
  const leer = anzahl => inAll(() => K.ansicht({ anzahl, mindestens: 3 }, false, "stelle-sie", texte).satz);
  assert.deepEqual(leer(0), tr(
    "Unter «Passt nicht» steht keine Stelle, die das Suchprofil noch nicht ausschliesst. Ab 3 Stellen unter «Passt nicht» kann "
      + "die KI hier vorschlagen, was Sie künftig nicht mehr sehen wollen.",
    "Aucune offre dans «~Ne convient pas~» que le profil de recherche n'exclut pas encore. À partir de 3 offres dans "
      + "«~Ne convient pas~», l'IA peut proposer ici ce que vous ne voulez plus voir.",
    "No job under “Does not fit” that the search profile does not exclude yet. Once there are 3 jobs under “Does not fit”, "
      + "the AI can suggest here what you no longer want to see."));
  assert.equal(leer(1).de.split(". Ab")[0], "Erst 1 Stelle unter «Passt nicht», die das Suchprofil noch nicht ausschliesst");
  assert.equal(leer(2).de.split(". Ab")[0], "Erst 2 Stellen unter «Passt nicht», die das Suchprofil noch nicht ausschliesst");
  assert.ok(leer(1).fr.startsWith(fr("Seulement 1 offre dans «~Ne convient pas~» que le profil de recherche n'exclut pas encore.")));
  assert.ok(leer(2).fr.startsWith(fr("Seulement 2 offres dans «~Ne convient pas~» que le profil de recherche n'exclut pas encore.")));
  assert.ok(leer(1).en.startsWith("Only 1 job under “Does not fit” that the search profile does not exclude yet."));
  assert.ok(leer(2).en.startsWith("Only 2 jobs under “Does not fit” that the search profile does not exclude yet."));
  assert.deepEqual(inAll(() => K.stuetze({ treffer: [{}, {}] })),
    tr("Aus 2 Stellen unter «Passt nicht»:", "D'après 2 offres de «~Ne convient pas~»~:", "From 2 jobs under “Does not fit”:"));
});

test("the text sets of Suche einstellen swap the dismissed jobs for «Passt nicht» and nothing else", () => {
  const set = (key, satz, werte) => inAll(() => texte.text(key, satz, werte));
  assert.deepEqual(set("einstellen.ki-ausschluesse", "stelle-sie", { anzahl: 5 }), tr(
    "Die KI sucht in den 5 Stellen unter «Passt nicht», die das Suchprofil noch nicht ausschliesst, nach gemeinsamen Gründen, "
      + "etwa Pensum, Branche, Arbeitsort oder Wörter im Titel. Ins Suchprofil kommt nur, was Sie übernehmen.",
    "L'IA cherche des motifs communs, comme le taux d'activité, le secteur, le lieu de travail ou des mots du titre, dans les "
      + "5 offres dans «~Ne convient pas~» que le profil de recherche n'exclut pas encore. Seul ce que vous appliquez entre dans "
      + "le profil de recherche.",
    "The AI looks for common reasons, such as workload, industry, place of work or words in the title, in the 5 jobs under "
      + "“Does not fit” that the search profile does not exclude yet. Only what you apply goes into the search profile."));
  assert.deepEqual(set("einstellen.ki-ausschluesse-was", "stelle-du"), tr(
    "Nur Titel, Firma, Ort und Pensum der Stellen unter «Passt nicht». Kein Lebenslauf, kein Suchprofil, nichts über dich.",
    "Seulement le titre, l'entreprise, le lieu et le taux d'activité des offres dans «~Ne convient pas~». Pas de CV, pas de "
      + "profil de recherche, rien sur toi.",
    "Only title, company, place and workload of the jobs under “Does not fit”. No CV, no search profile, nothing about you."));
  assert.deepEqual(set("einstellen.ki-ausschluesse-rest", "stelle-sie", { mindestens: 3 }), tr(
    "Die Vorschläge unten können Sie weiter übernehmen oder zurücknehmen. Neue gibt es wieder ab 3 Stellen unter "
      + "«Passt nicht», die das Suchprofil noch nicht ausschliesst.",
    "Vous pouvez continuer à appliquer ou retirer les propositions ci-dessous. De nouvelles propositions sont possibles à "
      + "partir de 3 offres dans «~Ne convient pas~» que le profil de recherche n'exclut pas encore.",
    "You can still apply or withdraw the proposals below. New ones are possible again from 3 jobs under “Does not fit” "
      + "that the search profile does not exclude yet."));
  assert.deepEqual(set("einstellen.ki-ausschluesse-leer", "stelle-du", { mindestens: 3 }), tr(
    "Ab 3 Stellen unter «Passt nicht» kann die KI hier vorschlagen, was du künftig nicht mehr sehen willst.",
    "À partir de 3 offres dans «~Ne convient pas~», l'IA peut proposer ici ce que tu ne veux plus voir.",
    "Once there are 3 jobs under “Does not fit”, the AI can suggest here what you no longer want to see."));
});

test("an application keeps «Verworfen», and a hit keeps its stored state and address", () => {
  assert.deepEqual(inAll(() => texte.statusName("Verworfen", "stelle-sie")), { de: "Verworfen", fr: "Écartée", en: "Discarded" });
  assert.deepEqual(inAll(() => texte.t("Verwerfen")), { de: "Verwerfen", fr: "Écarter", en: "Discard" });
  assert.equal(T.reiterAus("#verworfen"), "verworfen", "the tab shows the hits stored as «verworfen»");
  assert.equal(T.reiterName("verworfen"), "verworfen");
  assert.equal(T.reiterZahl([{ zustand: "verworfen" }, { zustand: "neu" }], "verworfen"), 1);
});
