// The next step of a sent application (#491, UI/UX ruling of 5.12.2026): one source for the Bewerbungen list, Heute,
// the sidebar badge and the application page, so they never differ. The Job-Room entry comes first while it is open;
// a dispatch that is not recorded is never a step, and the page only offers to record it.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const logik = require("../seiten/bewerbung-logik.js");
const BT = require("../seiten/bewerbung-texte.js");

const SENT = "2026-11-25";
const sie = (key, values) => texte.text(key, "stelle-sie", values);
const job = (fields = {}) => ({ id: "a", firma: "Muster AG", stelle: "Sachbearbeiterin", status: "Beworben", eingetragen_am: "2026-11-20",
                                beworben_am: SENT, ...fields });
const ravOpen = b => !b.rav_eingetragen_am;  // what /api/rav/auswahl says when the person reports to an RAV

/** The list, Heute and the sidebar: one row as mitSchritten makes it, with the reasons the server gives. */
function row(b) {
  const ravReasons = new Map([[b.id, ravOpen(b) ? null : "Schon im Job-Room eingetragen."]]);
  return L.mitSchritten([b], new Map(), ravReasons, new Map())[0];
}
const listTitle = b => L.schrittText(row(b).schritt, 1, sie).titel;
const toDo = b => L.stehtAn([row(b)], Infinity).map(item => item.art);

/** The application page: its next-step card for the same application. */
const page = b => logik.naechster({ bewerbung: b, stellentext: "", pdfs: {}, varianten: [], hat_anschreiben: false }, { rav: true });
const pageTitle = b => BT.card(page(b).art, { t: sie, firma: b.firma, gespraech: logik.datum(b.gespraech_am), nachfragen: "09.12.2026" })[0];

test("sent, no dispatch recorded and the Job-Room open: list, Heute and page say «Im Job-Room eintragen» (#491)", () => {
  const b = job();
  assert.equal(listTitle(b), "Im Job-Room eintragen");
  assert.deepEqual(toDo(b), ["rav"]);
  assert.equal(page(b).art, "jobroom");
  assert.equal(pageTitle(b), "Im Job-Room eintragen");
});

test("the Job-Room step carries its deadline, the 5th of the next month, and the list shows it under Bis wann (#491)", () => {
  const BL = require("../seiten/bewerbungen-logic.js");
  assert.equal(L.afterSending(job(), { ravOpen: true }).bis, "2026-12-05");
  assert.equal(L.afterSending(job({ beworben_am: "2026-12-31" }), { ravOpen: true }).bis, "2027-01-05", "over the turn of the year");
  assert.equal(row(job()).schritt.bis, "2026-12-05", "the step of the list and Heute is the same");
  assert.equal(BL.dueText(row(job())), "bis 05.12.2026");
  assert.equal(BL.dueText(row(job({ status: "Gespräch", gespraech_am: "2026-12-11" }))), "bis 05.12.2026");
  assert.equal(L.afterSending(job({ rav_eingetragen_am: "2026-11-26" }), { ravOpen: false }).bis, undefined);
});

test("after the Job-Room entry all say «Antwort abwarten»; recording the dispatch is no to-do (#491)", () => {
  const b = job({ rav_eingetragen_am: "2026-11-26" });
  assert.equal(listTitle(b), "Antwort abwarten");
  assert.deepEqual(toDo(b), [], "nothing on Heute and nothing in the badge");
  assert.equal(pageTitle(b), "Antwort abwarten");
});

test("an interview with the Job-Room still open: the Job-Room first, in the list as on the page (#491)", () => {
  const b = job({ status: "Gespräch", gespraech_am: "2026-12-11" });
  assert.equal(listTitle(b), "Im Job-Room eintragen");
  assert.equal(pageTitle(b), "Im Job-Room eintragen");
  const entered = { ...b, rav_eingetragen_am: "2026-11-26" };
  assert.equal(listTitle(entered), "Gespräch vorbereiten");
  assert.equal(pageTitle(entered), "Gespräch vorbereiten");
});

test("list and page come from one function and say the same for every sent application (#491)", () => {
  for (const status of ["Beworben", "Gespräch"]) {
    for (const rav_eingetragen_am of ["", "2026-11-26"]) {
      for (const versand of [undefined, { datum: SENT, art: "elektronisch" }]) {
        for (const gespraech_am of ["", "2026-12-11"]) {
          const b = job({ status, rav_eingetragen_am, versand, gespraech_am });
          assert.equal(pageTitle(b), listTitle(b), JSON.stringify({ status, rav_eingetragen_am, versand, gespraech_am }));
        }
      }
    }
  }
  const source = fs.readFileSync(path.join(__dirname, "..", "seiten", "bewerbung-logik.js"), "utf8");
  assert.match(source, /overview\(\)\.afterSending\(/);
});

test("the page offers to record the dispatch only while Beworben or Gespräch has none (#491)", () => {
  assert.equal(logik.offersDispatch(job()), true);
  assert.equal(logik.offersDispatch(job({ status: "Gespräch" })), true);
  assert.equal(logik.offersDispatch(job({ versand: { datum: SENT, art: "elektronisch" } })), false);
  assert.equal(logik.offersDispatch(job({ status: "Absage" })), false);
  assert.equal(logik.offersDispatch(job({ status: "Bewerben", beworben_am: "" })), false);
  const html = fs.readFileSync(path.join(__dirname, "..", "seiten", "bewerbung.html"), "utf8");
  const card = html.slice(html.indexOf('<section id="naechster"'), html.indexOf("</section>", html.indexOf('<section id="naechster"')));
  assert.match(card, /<div class="next-step__optional" id="naechster-versand" hidden>\s*<a class="link" href="#versand-titel">Versand erfassen<\/a>\s*<p class="next-step__caption">Freiwillig: legt die verschickte Fassung bei der Bewerbung ab\.<\/p>\s*<\/div>/);
  const script = fs.readFileSync(path.join(__dirname, "..", "seiten", "bewerbung.js"), "utf8");
  assert.match(script, /\$\("naechster-versand"\)\.hidden = !L\.offersDispatch\(bewerbung\);/);
});

test("the old step «Versand festhalten» is gone, with its card text (#491)", () => {
  assert.notEqual(page(job({ rav_eingetragen_am: "2026-11-26" })).art, "nachtragen");
  assert.throws(() => BT.card("nachtragen", { t: sie, beworben: "25.11.2026" }));
  const catalog = fs.readdirSync(path.join(__dirname, "..", "sprachen"))
    .map(name => fs.readFileSync(path.join(__dirname, "..", "sprachen", name), "utf8")).join("\n");
  assert.doesNotMatch(catalog, /aber der Versand ist noch nicht festgehalten/);
});
