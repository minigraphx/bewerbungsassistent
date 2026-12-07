// A Job-Room deadline due today or tomorrow takes the top card on Heute (#511, UI/UX ruling of 5.12.2026): with the
// ORP deadline today, «2 Bewerbungen im Job-Room eintragen» sat under «Danach» while an interview 4 days away had the
// card. An interview within the next 2 days still keeps it (#490); the rest of the order stays. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const H = require("../seiten/heute-logic.js");

// Sent late in November, so Job-Room passes them on to the ORP by 5 December (rav.DEADLINE_DAY), and following up is
// not due yet (#510).
const DEADLINE = "2026-12-05";
const DAY_BEFORE = "2026-12-04";
const THREE_DAYS_BEFORE = "2026-12-02";

const job = (id, status, fields = {}) => ({ id, firma: `Firma ${id}`, stelle: `Stelle ${id}`, status,
  eingetragen_am: "2026-10-20", ...fields });
const toEnter = id => job(id, "Beworben", { beworben_am: id === "rav1" ? "2026-11-24" : "2026-11-26" });
const interviewOn = gespraech_am => job("interview", "Gespräch", { beworben_am: "2026-11-02", rav_eingetragen_am: "2026-11-03",
  gespraech_am });

/** Heute's to-dos in order as [art, ids]; the first is the top card, the rest «Danach». */
function heute(jobs, today) {
  const ravOpen = new Map(jobs.map(b => [b.id, b.id.startsWith("rav") ? null : "Schon im Job-Room eingetragen."]));
  const ready = new Map(jobs.map(b => [b.id, null]));
  return L.stehtAn(L.mitSchritten(jobs, ready, ravOpen, new Map(), today), Infinity)
    .map(item => [item.art, item.eintraege.map(entry => entry.bewerbung.id)]);
}

const plusDays = (iso, days) => {
  const day = new Date(`${iso}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

test("with the Job-Room deadline today, entering takes the top card before an interview 4 days away", () => {
  const jobs = [interviewOn(plusDays(DEADLINE, 4)), toEnter("rav1"), toEnter("rav2")];
  assert.deepEqual(heute(jobs, DEADLINE), [["rav", ["rav1", "rav2"]], ["gespraech", ["interview"]]]);
});

test("with the Job-Room deadline tomorrow, entering takes the top card too", () => {
  const jobs = [interviewOn(plusDays(DAY_BEFORE, 4)), toEnter("rav1")];
  assert.deepEqual(heute(jobs, DAY_BEFORE), [["rav", ["rav1"]], ["gespraech", ["interview"]]]);
});

test("with the Job-Room deadline in 3 or 2 days, the order stays as it was: the interview first; from the day before, not", () => {
  const jobs = [interviewOn("2026-12-08"), toEnter("rav1")];
  assert.deepEqual(heute(jobs, THREE_DAYS_BEFORE), [["gespraech", ["interview"]], ["rav", ["rav1"]]]);
  assert.deepEqual(heute(jobs, plusDays(THREE_DAYS_BEFORE, 1)), [["gespraech", ["interview"]], ["rav", ["rav1"]]]);
  assert.deepEqual(heute(jobs, DAY_BEFORE), [["rav", ["rav1"]], ["gespraech", ["interview"]]]);
});

test("an interview tomorrow keeps the top card over a Job-Room deadline today (#490), which comes next", () => {
  const asked = job("asked", "Gespräch", { beworben_am: "2026-11-02", rav_eingetragen_am: "2026-11-03", gespraech_am: "2026-12-02" });
  const jobs = [toEnter("rav1"), asked, interviewOn(plusDays(DEADLINE, 1))];
  assert.deepEqual(heute(jobs, DEADLINE), [["gespraech", ["interview"]], ["rav", ["rav1"]], ["debrief", ["asked"]]]);
});

test("a deadline today goes before the question after an interview and before sending; a due follow-up stays after it (#510)",
  () => {
    const asked = job("asked", "Gespräch", { beworben_am: "2026-11-02", rav_eingetragen_am: "2026-11-03", gespraech_am: "2026-12-02" });
    const send = job("send", "Bewerben", { frist: "2026-12-06" });
    const followUp = job("follow", "Beworben", { beworben_am: "2026-11-10", rav_eingetragen_am: "2026-11-10" });
    assert.deepEqual(heute([followUp, send, asked, toEnter("rav1")], DEADLINE),
      [["rav", ["rav1"]], ["debrief", ["asked"]], ["abschicken", ["send"]], ["nachfragen", ["follow"]]]);
  });

test("an application sent this month keeps the rank of the RAV: its deadline is next month", () => {
  const december = job("rav-dec", "Beworben", { beworben_am: "2026-12-01" });
  const jobs = [interviewOn(plusDays(DEADLINE, 4)), december];
  assert.deepEqual(heute(jobs, DEADLINE), [["gespraech", ["interview"]], ["rav", ["rav-dec"]]]);
});

// (a) UI/UX on the #511 screenshots: a passed deadline ranks like «today» for 7 days after it, then as before.
test("a Job-Room deadline that passed up to 7 days ago keeps the top card; from the 8th day it has its normal rank", () => {
  // The first two to-dos; following up on rav1 is due by then too and comes after them (#510).
  const firstTwo = today => heute([interviewOn(plusDays(today, 4)), toEnter("rav1")], today).slice(0, 2);
  assert.deepEqual(firstTwo("2026-12-08"), [["rav", ["rav1"]], ["gespraech", ["interview"]]]);
  assert.deepEqual(firstTwo("2026-12-12"), [["rav", ["rav1"]], ["gespraech", ["interview"]]]);
  assert.deepEqual(firstTwo("2026-12-13"), [["gespraech", ["interview"]], ["rav", ["rav1"]]]);
});

// (b) Only the list's own order moves an urgent entry up; a column the person chose keeps the order it had.
test("the Bewerbungen list moves an urgent Job-Room entry up only without a column sort", () => {
  const rated = job("rated", "Gemerkt", { passung: 5 });
  const rows = L.mitSchritten([toEnter("rav1"), rated, interviewOn("2026-12-09")], new Map(), new Map([["rav1", null]]),
    new Map(), DEADLINE);
  const ids = sorting => L.sortiert(rows, sorting).map(row => row.bewerbung.id);
  assert.deepEqual(ids(null), ["rav1", "interview", "rated"]);
  assert.deepEqual(ids({ spalte: "note", richtung: "ab" }), ["rated", "interview", "rav1"]);
  assert.deepEqual(ids({ spalte: "schritt", richtung: "auf" }), ["interview", "rav1", "rated"]);
  assert.deepEqual(ids(L.gueltigeSortierung({ spalte: "note", richtung: "auf" })), ["rated", "interview", "rav1"]);
});

// (c) The meta line names the deadline before the companies, on the card and under Danach; one text for Sie and du.
const DUE = {
  today: { de: "Frist heute, 05.12.2026", fr: "Délai : aujourd'hui, 05.12.2026", en: "Due today, 05.12.2026" },
  tomorrow: { de: "Frist morgen, 05.12.2026", fr: "Délai : demain, 05.12.2026", en: "Due tomorrow, 05.12.2026" },
  passed: { de: "Frist war am 05.12.2026", fr: "Délai dépassé depuis le 05.12.2026", en: "Was due on 05.12.2026" },
};
const CATALOG = path.join(__dirname, "..", "sprachen");

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) sets[key.slice("texte:".length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

function inLanguage(language, check) {
  if (language !== "de") texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

/** The first to-do of Heute on `today` and its meta line as parts, on the card and under Danach. */
function meta(jobs, today) {
  const [first] = L.stehtAn(L.mitSchritten(jobs, new Map(), new Map(jobs.map(b => [b.id, null])), new Map(), today));
  return { card: L.jobroomMeta(first, false), danach: L.jobroomMeta(first, true) };
}

test("the Job-Room card and its row under Danach name the deadline before the companies, in de, fr and en", () => {
  const two = [toEnter("rav1"), toEnter("rav2")];
  for (const language of ["de", "fr", "en"]) {
    const [today, tomorrow, passed] = inLanguage(language, () => [meta(two, DEADLINE), meta([toEnter("rav1")], DAY_BEFORE),
      meta([toEnter("rav1")], "2026-12-08")]);
    assert.deepEqual(today, { card: [DUE.today[language], "Firma rav1, Firma rav2"], danach: [DUE.today[language], "Firma rav1, Firma rav2"] });
    assert.deepEqual(tomorrow, { card: [DUE.tomorrow[language]], danach: [DUE.tomorrow[language], "Stelle rav1, Firma rav1"] });
    assert.deepEqual(passed.danach, [DUE.passed[language], "Stelle rav1, Firma rav1"]);
  }
  assert.equal(meta([toEnter("rav1")], THREE_DAYS_BEFORE).card, null, "no deadline line while it is not urgent");
});

test("Heute shows that meta line on the card and under Danach", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "seiten", "uebersicht.js"), "utf8");
  assert.match(page, /L\.jobroomMeta\(eintrag, false\)/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "seiten", "danach-rows.js"), "utf8"), /L\.jobroomMeta\(eintrag, true\)/,
    "Danach builds its rows in danach-rows.js (#526)");
});

// (d) The deadline is a to-do, so «Termine und Fristen» does not list it again (#510); the RAV box keeps it.
test("Termine und Fristen does not list the Job-Room deadline", () => {
  for (const today of [DAY_BEFORE, DEADLINE]) {
    const rows = L.mitSchritten([toEnter("rav1"), toEnter("rav2")], new Map(), new Map([["rav1", null], ["rav2", null]]),
      new Map(), today);
    assert.deepEqual(L.stehtAn(rows).map(item => item.art), ["rav"], "entering is the to-do");
    assert.deepEqual(H.dates(rows, today, { max: Infinity }).filter(entry => entry.date === DEADLINE), []);
  }
});
