// «↑ Zur Liste» at the top of the Stellen detail (#586; UI/UX ruling of 11.12.2026). It shows only while the detail sits
// under the list, hidden otherwise, and takes the person back to the chosen row without a hidden element ever getting
// the focus. treffer.js runs on the stand-in DOM of fake_dom.cjs in de, fr and en; a test sets where the detail
// stands. Invented hits only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { settle } = require("./fake_dom.cjs");
const { HITS, SELECTED, hit, page } = require("./stellen_page.cjs");
const { catalogFor } = require("./page_scripts.cjs");
const Texte = require("../seiten/texte.js");

const LINK = "button[data-zur-liste]";
const LABELS = { de: "Zur Liste", fr: "Vers la liste", en: "Back to the list" };
// The detail under the list: its top below the top of the list's column
const UNDER = { top: 640, bottom: 1400 };

const link = p => p.document.getElementById("detail").querySelector(LINK);
const inHidden = node => Boolean(node.closest("[hidden]"));

for (const [language, label] of Object.entries(LABELS)) {
  test(`${language}: stacked, the detail starts with «↑ ${label}», the arrow hidden from screen readers`, async () => {
    Texte.setzeSprache(language, language === "de" ? null : catalogFor(language));
    try {
      const p = await page({ detailRect: UNDER });
      const button = link(p);
      assert.ok(button, "the detail has the link");
      assert.equal(inHidden(button), false, "shown while the detail sits under the list");
      assert.equal(button.classList.contains("link"), true, "a button.link");
      const arrow = button.querySelectorAll("[aria-hidden]").find(node => node.textContent === "↑");
      assert.ok(arrow, "the arrow is aria-hidden");
      assert.equal(button.textContent.replace("↑", "").trim(), label);
      const order = p.document.getElementById("detail").children.filter(node => typeof node === "object");
      assert.ok(order[0].contains(button), "on its own line, first in the detail");
      assert.ok(order[1].classList.contains("search__detail-head") && order[1].contains(p.detailTitle()), "then the heading block");
    } finally {
      Texte.setzeSprache();
    }
  });
}

test("side by side, the link is hidden, so it leaves the tab order", async () => {
  const p = await page();
  assert.ok(link(p), "the line is there");
  assert.equal(inHidden(link(p)), true);
});

test("the check runs again on resize and after the detail shows another hit", async () => {
  const p = await page();
  assert.equal(inHidden(link(p)), true, "side by side at first");
  p.document.getElementById("detail").rect = UNDER;
  await p.resized();
  assert.equal(inHidden(link(p)), false, "stacked after a resize");
  p.document.getElementById("detail").rect = {};
  p.rows()[2].click();
  await settle();
  assert.equal(inHidden(link(p)), true, "side by side again for the next hit");
});

test("a click focuses the chosen row and brings it into view", async () => {
  const p = await page({ detailRect: UNDER });
  p.rows()[1].click();
  await settle();
  const scrolled = [];
  p.selected().scrollIntoView = options => scrolled.push(options);
  link(p).click();
  await settle();
  assert.equal(p.document.activeElement, p.selected(), "focus on the chosen row");
  assert.equal(p.selected().textContent.includes("Data Engineer"), true);
  // the page's objects come from its own realm, so they are compared by value
  assert.deepEqual(scrolled.map(options => ({ ...options })), [{ block: "nearest" }], "into view like #572's row");
});

const FINISHED = { ...hit("probe-d", "Controller", "Probe Handel AG"), zustand: "uebernommen", bewerbung_id: "b-probe-d", stand: "Absage" };
const OPEN = { ...hit("fiktiv-e", "Buchhalterin", "Fiktiv Treuhand GmbH"), zustand: "uebernommen", bewerbung_id: "b-fiktiv-e", stand: "Gemerkt" };

test("a chosen row in the collapsed part of the list: the list opens first, then the row gets the focus", async () => {
  const p = await page({ detailRect: UNDER, hits: [...HITS, OPEN, FINISHED], hash: "#in-bewerbungen" });
  p.document.getElementById("liste-fuss-knopf").click();  // «Anzeigen»: the finished one shows
  await settle();
  p.rows().find(row => row.textContent.includes("Controller")).click();
  await settle();
  // the finished part of the list is hidden again under the chosen row
  p.selected().hidden = true;
  link(p).click();
  await settle();
  const focused = p.document.activeElement;
  assert.equal(focused, p.selected(), "focus on the chosen row");
  assert.equal(focused.textContent.includes("Controller"), true);
  assert.equal(inHidden(focused), false, "never a hidden element");
});

test("a chosen row that is not shown and cannot be opened: focus falls back to the first row, never a hidden one", async () => {
  const p = await page({ detailRect: UNDER });
  p.rows()[1].click();
  await settle();
  p.selected().hidden = true;
  link(p).click();
  await settle();
  const focused = p.document.activeElement;
  assert.equal(inHidden(focused), false, "never a hidden element");
  assert.equal(focused, p.rows()[0], "the first row");
});
