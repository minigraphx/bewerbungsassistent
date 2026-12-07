// A portal stored as job-room is named Job-Room wherever Stellen, Bewerbungen and Heute show it (#524, verify of
// 7.12.2026): the other portals and the same ad in the detail of a hit, the repost notice of an application and the
// progress of a run. The names come from the app (search_plan.PORTAL_NAMES, `portal_namen` of the answers); a
// portal the app gives no name keeps its key. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const W = require("../seiten/wieder-logik.js");
const L = require("../seiten/suchlauf-logik.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NAMES = { "job-room": "Job-Room" };
const KEY = /job-room/;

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

const ad = (portal, number, datum = "2026-11-20") => ({ portal, link: `https://www.example.ch/stellen/${number}`, datum });
const fromJobs = { id: "jobs-ch-n1", portal: "jobs.ch", weitere: [ad("job-room", 2), ad("jobscout24", 3)] };
const fromJobRoom = { id: "job-room-n4", portal: "job-room", weitere: [ad("job-room", 5)] };
const fromJobRoomTwice = { ...fromJobRoom, weitere: [ad("job-room", 5), ad("job-room", 6, "2026-11-21")] };
const reposted = count => ({ id: "muster-ag-planer", status: "Beworben",
  wieder_ausgeschrieben: Array.from({ length: count }, (_, i) => ({ ...ad("job-room", 10 + i), datum: `2026-11-${10 + i}` })) });

test("the other portals of a hit name Job-Room, not its key, in de, fr and en (#524)", () => {
  const shown = inAll(() => W.otherPortals(fromJobs, NAMES).map(w => w.text));
  assert.deepEqual(shown, {
    de: ["Auch auf Job-Room", "Auch auf jobscout24"],
    fr: ["Aussi sur Job-Room", "Aussi sur jobscout24"],
    en: ["Also on Job-Room", "Also on jobscout24"],
  });
});

test("the same ad on its own portal names Job-Room, once and several times (#524)", () => {
  const once = inAll(() => W.sameAds(fromJobRoom, NAMES).summary);
  const twice = inAll(() => W.sameAds(fromJobRoomTwice, NAMES).summary);
  for (const language of ["de", "fr", "en"]) {
    assert.match(once[language], /Job-Room$/, `${language}: once`);
    assert.match(twice[language], /Job-Room$/, `${language}: twice`);
    assert.doesNotMatch(once[language] + twice[language], KEY, `${language}: no key`);
  }
  assert.equal(once.de, "Dasselbe Inserat einmal mehr auf Job-Room");
  assert.equal(twice.de, "Dasselbe Inserat 2-mal mehr auf Job-Room");
});

test("an application advertised again on job-room says Job-Room, once, several times and at the limit (#524)", () => {
  for (const count of [1, 3, 20]) {
    const shown = inAll(() => W.applicationNotice(reposted(count), NAMES).text);
    for (const language of ["de", "fr", "en"]) {
      assert.match(shown[language], /Job-Room/, `${language}, ${count}: the name`);
      assert.doesNotMatch(shown[language], KEY, `${language}, ${count}: no key`);
    }
  }
});

test("the progress of a run names Job-Room in each of its phases (#524)", () => {
  const steps = [{ phase: "suche", portal: "job-room", stichwort: "Datenanalyst", seite: 1 },
    { phase: "suche", portal: "job-room", stichwort: "Datenanalyst", ort: "Bern", seite: 2, nummer: 1, abfragen: 3 },
    { phase: "pause", portal: "job-room", etappe: 2, etappen: 3, sekunden: 40 },
    { phase: "texte", portal: "job-room", fertig: 0, von: 4 }];
  for (const step of steps) {
    const shown = inAll(() => L.laufZeile(step, NAMES)[0]);
    for (const language of ["de", "fr", "en"]) {
      assert.match(shown[language], /^Job-Room/, `${language}, ${step.phase}`);
    }
  }
});

test("a portal the app gives no name keeps its key, and without names nothing changes", () => {
  assert.deepEqual(W.otherPortals(fromJobs).map(w => w.text), ["Auch auf job-room", "Auch auf jobscout24"]);
  assert.equal(W.sameAds(fromJobRoom).summary, "Dasselbe Inserat einmal mehr auf job-room");
  assert.equal(W.portalName("jobs.ch", NAMES), "jobs.ch");
  assert.equal(W.portalName("job-room", NAMES), "Job-Room");
  assert.equal(W.portalName("constructor", NAMES), "constructor", "only the app's own names count");
  assert.deepEqual(L.laufZeile({ phase: "texte", portal: "jobs.ch", fertig: 0, von: 1 }, NAMES), ["jobs.ch: lese Inserat 1 von 1 …"]);
});

test("Stellen hands its names to the progress line and to the same ad of a hit (#524)", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "seiten", "treffer.js"), "utf8");
  assert.match(page, /SuchlaufLogik\.laufZeile\(lauf\.schritt \|\| \{\}, suchStand\.namen\)/);
  assert.match(page, /W\.otherPortals\(treffer, suchStand\.namen\)/);
  assert.match(page, /wieder\.gleicheInserate\(treffer, suchStand\.namen\)/);
  const detail = fs.readFileSync(path.join(__dirname, "..", "seiten", "treffer-wieder.js"), "utf8");
  assert.match(detail, /W\.sameAds\(treffer, namen\)/);
});
