// Following up after sending and after an interview (#510, UI/UX ruling of 5.12.2026): before its date the waiting
// card says by when, as #490 does; on its date and after it following up is due, the card says so, and Heute shows it
// as a to-do that counts in the badge. It never just disappears. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const H = require("../seiten/heute-logic.js");
const logik = require("../seiten/bewerbung-logik.js");
const BT = require("../seiten/bewerbung-texte.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const TODAY = "2026-12-05";

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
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

// Sent and entered in Job-Room, so waiting is the step; following up is due 14 days after sending.
const sent = beworben_am => ({ id: "a", firma: "Muster AG", stelle: "Sachbearbeiterin", status: "Beworben",
  eingetragen_am: "2026-11-01", beworben_am, rav_eingetragen_am: beworben_am });
const SENT = { ahead: sent("2026-11-25"), today: sent("2026-11-21"), passed: sent("2026-11-10") };
// After «Noch keine Antwort» (#490) following up is due a week after the interview.
const interview = gespraech_am => ({ ...sent("2026-11-05"), status: "Gespräch", gespraech_am, gespraech_offen_am: TODAY });
const INTERVIEW = { ahead: interview("2026-12-03"), today: interview("2026-11-28"), passed: interview("2026-11-20") };

/** The waiting card on the page of the application: [title, text]. */
function card(b, satz = "stelle-sie") {
  const t = (key, values) => texte.text(key, satz, values);
  const art = logik.naechster({ bewerbung: b, stellentext: "", pdfs: {}, varianten: [], hat_anschreiben: false }, { heute: TODAY }).art;
  return BT.card(art, { t, firma: b.firma, ...logik.waitingCard(b, t, TODAY) });
}

/** Heute: the to-dos as [art, title, text under it], as the card and Danach show them. */
function toDos(b, ravOpen = false) {
  const t = (key, values) => texte.text(key, "stelle-sie", values);
  const rows = L.mitSchritten([b], new Map(), new Map([[b.id, ravOpen ? null : "Schon im Job-Room eingetragen."]]), new Map(), TODAY);
  return L.stehtAn(rows, Infinity).map(item => {
    const { titel, zusatz } = L.schrittText(item.eintraege[0].schritt, 1, t);
    return [item.art, titel, zusatz];
  });
}

test("before its date the waiting card says by when to follow up, in the words of #490", () => {
  const ahead = inAll(() => [card(SENT.ahead), card(SENT.ahead, "stelle-du")]);
  assert.deepEqual(ahead.de, [["Antwort abwarten", "Kommt bis 09.12.2026 keine Antwort, fragen Sie nach."],
    ["Antwort abwarten", "Kommt bis 09.12.2026 keine Antwort, frag nach."]]);
  assert.deepEqual(ahead.fr.map(([, text]) => text), ["Sans réponse d'ici le 09.12.2026, relancez l'entreprise.",
    "Sans réponse d'ici le 09.12.2026, relance l'entreprise."]);
  assert.deepEqual(ahead.en.map(([, text]) => text), ["If there's no reply by 09.12.2026, follow up.",
    "If there's no reply by 09.12.2026, follow up."]);
  assert.equal(card(INTERVIEW.ahead)[1], "Das Gespräch war am 03.12.2026. Kommt bis 10.12.2026 keine Antwort, fragen Sie nach.");
  assert.deepEqual(toDos(SENT.ahead), [], "not a to-do yet");
  assert.deepEqual(toDos(INTERVIEW.ahead), []);
  const dates = H.dates(L.mitSchritten([SENT.ahead], new Map(), new Map(), new Map(), TODAY), TODAY).map(d => d.text);
  assert.deepEqual(dates, ["Nachfragen bei Muster AG, falls keine Antwort da ist"], "it stays under Termine und Fristen");
});

test("on its date following up is due today, on the card and as a to-do on Heute", () => {
  const due = inAll(() => [card(SENT.today)[1], card(SENT.today, "stelle-du")[1], card(INTERVIEW.today)[1]]);
  assert.deepEqual(due.de, ["Nachfragen ist heute fällig, falls noch keine Antwort da ist.",
    "Nachfragen ist heute fällig, falls noch keine Antwort da ist.",
    "Das Gespräch war am 28.11.2026. Nachfragen ist heute fällig, falls noch keine Antwort da ist."]);
  assert.deepEqual(due.fr, ["La relance est due aujourd'hui, si aucune réponse n'est arrivée.",
    "La relance est due aujourd'hui, si aucune réponse n'est arrivée.",
    "L'entretien a eu lieu le 28.11.2026. La relance est due aujourd'hui, si aucune réponse n'est arrivée."]);
  assert.deepEqual(due.en, ["Following up is due today, if no reply has come yet.",
    "Following up is due today, if no reply has come yet.",
    "The interview was on 28.11.2026. Following up is due today, if no reply has come yet."]);
  assert.deepEqual(toDos(SENT.today), [["nachfragen", "Nachfragen bei Muster AG",
    "Nachfragen ist heute fällig, falls noch keine Antwort da ist."]]);
  assert.deepEqual(toDos(INTERVIEW.today), [["nachfragen", "Nachfragen bei Muster AG",
    "Nachfragen ist heute fällig, falls noch keine Antwort da ist."]]);
});

test("once its date has passed following up is due since then, never gone from Heute", () => {
  const due = inAll(() => [card(SENT.passed)[1], card(INTERVIEW.passed)[1]]);
  assert.deepEqual(due.de, ["Nachfragen ist seit 24.11.2026 fällig, falls noch keine Antwort da ist.",
    "Das Gespräch war am 20.11.2026. Nachfragen ist seit 27.11.2026 fällig, falls noch keine Antwort da ist."]);
  assert.deepEqual(due.fr, ["La relance est due depuis le 24.11.2026, si aucune réponse n'est arrivée.",
    "L'entretien a eu lieu le 20.11.2026. La relance est due depuis le 27.11.2026, si aucune réponse n'est arrivée."]);
  assert.deepEqual(due.en, ["Following up has been due since 24.11.2026, if no reply has come yet.",
    "The interview was on 20.11.2026. Following up has been due since 27.11.2026, if no reply has come yet."]);
  assert.equal(card(SENT.passed, "lehrstelle-du")[1], "Nachfragen ist seit 24.11.2026 fällig, falls noch keine Antwort da ist.");
  assert.equal(card(INTERVIEW.passed, "lehrstelle-du")[1],
    "Du warst am 20.11.2026 dort. Nachfragen ist seit 27.11.2026 fällig, falls noch keine Antwort da ist.");
  assert.deepEqual(toDos(SENT.passed), [["nachfragen", "Nachfragen bei Muster AG",
    "Nachfragen ist seit 24.11.2026 fällig, falls noch keine Antwort da ist."]]);
  assert.deepEqual(toDos(INTERVIEW.passed), [["nachfragen", "Nachfragen bei Muster AG",
    "Nachfragen ist seit 27.11.2026 fällig, falls noch keine Antwort da ist."]]);
});

test("from the follow-up day on the waiting card is titled to follow up, before it to wait (UI/UX ruling (3))", () => {
  const titles = b => inAll(() => [card(b)[0], card(b, "stelle-du")[0]]);
  for (const b of [SENT.today, SENT.passed, INTERVIEW.today, INTERVIEW.passed]) {
    assert.deepEqual(titles(b), { de: ["Nachfragen", "Nachfragen"], fr: ["Relancer l'entreprise", "Relancer l'entreprise"],
                                  en: ["Follow up", "Follow up"] });
  }
  for (const b of [SENT.ahead, INTERVIEW.ahead]) {
    assert.deepEqual(titles(b), { de: ["Antwort abwarten", "Antwort abwarten"], fr: ["Attendre la réponse", "Attendre la réponse"],
                                  en: ["Wait for the reply", "Wait for the reply"] });
  }
  assert.equal(card(INTERVIEW.passed, "lehrstelle-du")[0], "Nachfragen");
  // The texts under the title stay as they are.
  assert.equal(card(SENT.today)[1], "Nachfragen ist heute fällig, falls noch keine Antwort da ist.");
});

test("a follow-up due today is a to-do and leaves Termine und Fristen, one due later stays (UI/UX ruling (3))", () => {
  const due = { ...SENT.today, id: "due", firma: "Muster Bank AG" };
  const later = { ...SENT.ahead, id: "later", firma: "Beispiel Energie AG" };
  const rows = L.mitSchritten([due, later], new Map(),
    new Map([["due", "Schon im Job-Room eingetragen."], ["later", "Schon im Job-Room eingetragen."]]), new Map(), TODAY);
  assert.deepEqual(H.dates(rows, TODAY).map(entry => [entry.date, entry.text]),
    [["2026-12-09", "Nachfragen bei Beispiel Energie AG, falls keine Antwort da ist"]]);
  assert.deepEqual(L.stehtAn(rows, Infinity).map(item => [item.art, item.eintraege[0].bewerbung.id]), [["nachfragen", "due"]]);
  const interviewRows = L.mitSchritten([INTERVIEW.today], new Map(), new Map(), new Map(), TODAY);
  assert.deepEqual(H.dates(interviewRows, TODAY).map(entry => entry.text), [], "nor after an interview");
});

test("a due follow-up is a to-do with its own title in every language and counts in the badge", () => {
  const titles = inAll(() => toDos(SENT.passed).map(([, titel]) => titel));
  assert.deepEqual(titles, { de: ["Nachfragen bei Muster AG"], fr: ["Relancer Muster AG"], en: ["Follow up with Muster AG"] });
  const texts = inAll(() => toDos(SENT.today).map(([, , zusatz]) => zusatz));
  assert.deepEqual(texts.fr, ["La relance est due aujourd'hui, si aucune réponse n'est arrivée."]);
  assert.deepEqual(texts.en, ["Following up is due today, if no reply has come yet."]);
  // The badge of Heute and the line under its title count what stehtAn gives (sidebar.js, uebersicht.js).
  const rows = L.mitSchritten([SENT.passed, SENT.ahead, INTERVIEW.today].map((b, i) => ({ ...b, id: `x${i}` })),
    new Map(), new Map(["x0", "x1", "x2"].map(id => [id, "Schon im Job-Room eingetragen."])), new Map(), TODAY);
  assert.equal(L.stehtAn(rows, Infinity).length, 2, "the passed and the due one, not the one ahead");
  // With the Job-Room entry still open, following up is a to-do of its own beside it.
  assert.deepEqual(toDos(SENT.passed, true).map(([art]) => art).sort(), ["nachfragen", "rav"]);
  // The card on Heute words it as its text, under the existing button «Bewerbung öffnen».
  const page = fs.readFileSync(path.join(__dirname, "..", "seiten", "uebersicht.js"), "utf8");
  assert.match(page, /case "nachfragen": return schrittText\(schritt\)\.zusatz;/);
});
