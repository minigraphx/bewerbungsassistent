// The Job-Room notice on Heute after «Fürs RAV:» (#519, 0.4.0 design review M2): hidden while the top card or a
// «Danach» row is the Job-Room task already, so Heute has one Job-Room task; otherwise one sentence whose deadline
// follows the date: before it «Frist: …», on it «Frist: heute.», after it «Die Frist war am …». Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const H = require("../seiten/heute-logic.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const PAGES = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const SETS = ["stelle-sie", "stelle-du"];
// The November entries go to the ORP by 5 December (rav.DEADLINE_DAY)
const REMINDER = { ids: ["rav1", "rav2", "rav3"], monat: "November 2026", monat_iso: "2026-11", frist: "05.12.2026" };
const DAYS = { before: "2026-12-04", on: "2026-12-05", after: "2026-12-06" };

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

/** The notice as Heute draws it, or null when it is hidden. */
const notice = ({ anzahl = 3, heute = DAYS.before, tasks = [], rav = true, satz = "stelle-sie" } = {}) =>
  H.ravNotice({ rav, erinnerung: REMINDER, offen: anzahl, tasks, heute }, satz);

const START = {
  many: { de: "3 Bewerbungen vom November 2026 sind noch nicht im Job-Room eingetragen.",
    fr: "3 candidatures de novembre 2026 ne sont pas encore saisies dans Job-Room.",
    en: "3 applications from November 2026 are not yet entered in Job-Room." },
  one: { de: "1 Bewerbung vom November 2026 ist noch nicht im Job-Room eingetragen.",
    fr: "1 candidature de novembre 2026 n'est pas encore saisie dans Job-Room.",
    en: "1 application from November 2026 is not yet entered in Job-Room." },
};
const DEADLINE = {
  before: { de: "Frist: 05.12.2026.", fr: `Délai${NBSP}: 05.12.2026.`, en: "Deadline: 05.12.2026." },
  on: { de: "Frist: heute.", fr: `Délai${NBSP}: aujourd'hui.`, en: "Deadline: today." },
  after: { de: "Die Frist war am 05.12.2026.", fr: "Le délai était le 05.12.2026.", en: "The deadline was 05.12.2026." },
};

for (const [when, heute] of Object.entries(DAYS)) {
  for (const [count, anzahl] of [["many", 3], ["one", 1]]) {
    test(`${when} the deadline, ${count === "one" ? "one application" : "three"}: the sentence word for word in de, fr and en`, () => {
      for (const satz of SETS) {
        const said = inAll(() => notice({ anzahl, heute, satz }));
        for (const language of ["de", "fr", "en"]) {
          assert.equal(said[language], `${START[count][language]} ${DEADLINE[when][language]}`, `${language}, ${satz}`);
        }
      }
    });
  }
}

test("no text says «bis zum» or «jusqu'au» or «until», and a past date never reads as still to come", () => {
  for (const heute of Object.values(DAYS)) {
    const said = inAll(() => notice({ heute }));
    assert.doesNotMatch(said.de, /bis zum/);
    assert.doesNotMatch(said.fr, /jusqu'au/);
    assert.doesNotMatch(said.en, /until/);
  }
  assert.doesNotMatch(notice({ heute: DAYS.after }), /Frist: 05/, "after it, not «Frist: 05.12.2026.»");
});

test("hidden while the top card is the Job-Room task, before, on and after the deadline", () => {
  const jobs = REMINDER.ids.map(id => ({ id, firma: `Firma ${id}`, stelle: `Stelle ${id}`, status: "Beworben",
    eingetragen_am: "2026-11-20", beworben_am: "2026-11-26" }));
  for (const heute of Object.values(DAYS)) {
    const ravOpen = new Map(jobs.map(b => [b.id, null]));
    const tasks = L.stehtAn(L.mitSchritten(jobs, new Map(), ravOpen, new Map(), heute), 4);
    assert.equal(tasks[0].art, "rav", "the Job-Room task is the top card");
    assert.equal(notice({ heute, tasks }), null);
  }
});

test("hidden while a «Danach» row is the Job-Room task", () => {
  const tasks = [{ art: "gespraech" }, { art: "abschicken" }, { art: "rav" }];
  for (const heute of Object.values(DAYS)) assert.equal(notice({ heute, tasks }), null);
});

test("shown when no task on Heute is the Job-Room task", () => {
  const tasks = [{ art: "gespraech" }, { art: "abschicken" }, { art: "entscheiden" }, { art: "freigeben" }];
  for (const heute of Object.values(DAYS)) assert.match(notice({ heute, tasks }), /^3 Bewerbungen vom November 2026 /);
  assert.match(notice({ tasks: [] }), /^3 Bewerbungen/, "nor with nothing else to do");
});

test("hidden without the RAV or with nothing left to enter", () => {
  assert.equal(notice({ rav: false }), null);
  assert.equal(notice({ anzahl: 0 }), null);
  assert.equal(H.ravNotice({ rav: true, erinnerung: null, offen: 0, tasks: [], heute: DAYS.before }, "stelle-sie"), null);
});

test("Heute hands the notice the tasks it draws: the top card and the «Danach» rows", () => {
  const source = fs.readFileSync(path.join(PAGES, "uebersicht.js"), "utf8");
  assert.match(source, /H\.ravNotice\(\{ rav, erinnerung, offen: offen\.length, tasks: gezeigteAufgaben\(\), heute: heuteIso\(\) \}, satz\)/);
  assert.match(source, /const gezeigteAufgaben = \(\) => \(alle\.length \? L\.stehtAn\(zeilen, MAX_AUCH \+ 1\) : \[\]\);/);
  assert.match(source, /const an = gezeigteAufgaben\(\);/, "the same tasks the card and «Danach» show");
});

test("a redraw with the same text leaves the role=status line untouched, so it is not read out again", () => {
  const source = fs.readFileSync(path.join(PAGES, "uebersicht.js"), "utf8");
  assert.match(source, /if \(text !== null && \$\("rav-hinweis-text"\)\.textContent !== text\) \$\("rav-hinweis-text"\)\.textContent = text;/);
  assert.equal(source.split('$("rav-hinweis-text").textContent =').length - 1, 1, "written in that one place only");
});
