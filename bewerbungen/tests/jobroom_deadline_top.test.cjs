// A Job-Room deadline due today or tomorrow takes the top card on Heute (#511, UI/UX ruling of 5.12.2026): with the
// ORP deadline today, «2 Bewerbungen im Job-Room eintragen» sat under «Danach» while an interview 4 days away had the
// card. An interview within the next 2 days still keeps it (#490); the rest of the order stays. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../seiten/uebersicht-logik.js");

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

test("a Job-Room deadline that has passed, or one of an application sent this month, keeps the rank of the RAV", () => {
  const december = job("rav-dec", "Beworben", { beworben_am: "2026-12-01" });
  const jobs = [interviewOn(plusDays(DEADLINE, 4)), december];
  assert.deepEqual(heute(jobs, DEADLINE), [["gespraech", ["interview"]], ["rav", ["rav-dec"]]]);
  assert.deepEqual(heute([interviewOn("2026-12-10"), toEnter("rav1")], "2026-12-06"), [["gespraech", ["interview"]], ["rav", ["rav1"]]]);
});
