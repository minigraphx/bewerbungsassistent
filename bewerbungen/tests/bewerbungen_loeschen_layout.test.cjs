// The «×» column and the question of #516 laid out by a real browser (UI/UX ruling 6.12.2026, M1 and M4):
// bewerbungen.html with its own styles, fonts and scripts and invented rows, in de, fr or en (tests/list_page.cjs).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure: measurePage } = require("./list_page.cjs");

const WIDE = 1280;
const NARROW = 560;  // below the 760 px container of the table, where each row is a card
const SUB_PIXEL = 0.5;

// Invented rows as in the screenshots of #516: a sent one, its unsent duplicate, a saved one, a rejected one
const REGISTER = [
  { id: "energie", firma: "Beispiel Energie AG", stelle: "Netzplaner:in", ort: "Bern", status: "Beworben", passung: 4.5,
    beworben_am: "2026-11-28", eingetragen_am: "2026-11-27", frist: "2026-12-05" },
  { id: "energie-2", firma: "Beispiel Energie AG", stelle: "Netzplaner:in", ort: "Bern", status: "Bewerben", passung: 4.5,
    eingetragen_am: "2026-12-06" },
  { id: "versicherung", firma: "Fiktiv Versicherung AG", stelle: "Data Analyst", ort: "Zürich", status: "Gemerkt", passung: 4,
    eingetragen_am: "2026-12-01" },
  { id: "bank", firma: "Muster Bank AG", stelle: "Business Analyst", ort: "Bern", status: "Absage", passung: 5,
    beworben_am: "2026-11-16", absage_am: "2026-11-22", eingetragen_am: "2026-11-11", rav_eingetragen_am: "2026-11-17" },
];
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];

// Runs last: the list at rest, then with the question in the duplicate's row, measured against the table's frame
const MEASURE = `
(async () => {
  const until = async (check) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); };
  await until(() => document.querySelector('[data-loeschen="energie-2"]'));
  await document.fonts.ready;
  const box = (node) => node.getBoundingClientRect();
  const frame = box(document.getElementById("tabelle"));
  const inside = (node) => ({ text: node.textContent || node.getAttribute("aria-label"), left: box(node).left, right: box(node).right });
  const rest = { crosses: [...document.querySelectorAll(".row-delete")].map(inside), table: box(document.querySelector("#tabelle table")).right };
  document.querySelector('[data-loeschen="energie-2"]').click();
  await until(() => document.querySelector(".row-ask__group"));
  const row = document.querySelector(".row-ask").closest("tr");
  const asking = { crosses: [...document.querySelectorAll(".row-delete")].map(inside),
    buttons: [...row.querySelectorAll(".row-ask__buttons button")].map(inside), table: box(document.querySelector("#tabelle table")).right,
    rowBackground: getComputedStyle(row).backgroundColor,
    cellBackgrounds: [...row.children].map((cell) => getComputedStyle(cell).backgroundColor) };
  report({ frameLeft: frame.left, frameRight: frame.right, pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"), rest, asking });
})();`;

const ANSWERS = { "/api/bewerbungen": { bewerbungen: REGISTER, status: STAGES },
  "/api/rav/auswahl": { sichtbar: false, bewerbungen: [] }, "*": { bewerbungen: [] } };
const measure = (language, width) => measurePage({ page: "bewerbungen.html", hash: "#alle", language, width, answers: ANSWERS,
  script: MEASURE });

function assertInside(measured, items, what) {
  for (const item of items) {
    assert.ok(item.right <= measured.frameRight + SUB_PIXEL && item.left >= measured.frameLeft - SUB_PIXEL,
      `${what} «${item.text}» lies inside the table's frame (${item.left}–${item.right}, frame ${measured.frameLeft}–${measured.frameRight})`);
  }
}

for (const language of ["de", "fr", "en"]) {
  test(`${language} at ${WIDE} px: the table, every «×» and both buttons of the question fit the frame (M1)`, { skip: SKIP }, () => {
    const measured = measure(language, WIDE);
    assert.ok(measured.fonts, "DM Sans is loaded, as in the app");
    assert.ok(measured.pageWidth <= WIDE, `no horizontal scroll of the page (${measured.pageWidth} px)`);
    assert.equal(measured.rest.crosses.length, 2, "a «×» in each of the two unsent rows");
    assert.ok(measured.rest.table <= measured.frameRight + SUB_PIXEL, `the table fits its frame (${measured.rest.table} > ${measured.frameRight})`);
    assertInside(measured, measured.rest.crosses, "the «×»");
    assert.equal(measured.asking.buttons.length, 2, "«Löschen» and «Behalten» in the question");
    assert.ok(measured.asking.table <= measured.frameRight + SUB_PIXEL, "the table still fits while the row asks");
    assertInside(measured, measured.asking.buttons, "the button");
    assertInside(measured, measured.asking.crosses, "the «×»");
  });
}

test(`at ${NARROW} px the card that asks is tinted as one area, on the row and not per cell (M4)`, { skip: SKIP }, () => {
  const { asking } = measure("de", NARROW);
  const clear = (color) => color === "rgba(0, 0, 0, 0)" || color === "transparent";
  assert.ok(!clear(asking.rowBackground), `the row carries the danger tint (${asking.rowBackground})`);
  assert.ok(asking.cellBackgrounds.every(clear), `no cell paints its own tint (${asking.cellBackgrounds.join(", ")})`);
});
