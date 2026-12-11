// «↑ Zur Liste» at the top of the Stellen detail (#586; UI/UX ruling of 11.12.2026). It shows only while the detail sits
// under the list, hidden otherwise, and takes the person back to the chosen row without a hidden element ever getting
// the focus. treffer.js runs on the stand-in DOM of fake_dom.cjs in de, fr and en. Since #600 one @container rule of
// stil.css shows the line and marks the detail as stacked; the rule itself is read from the style sheets here, and
// stellen_stacked_layout.test.cjs measures it in a real Chrome. Invented hits only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { settle } = require("./fake_dom.cjs");
const { HITS, SELECTED, hit, page } = require("./stellen_page.cjs");
const { catalogFor } = require("./page_scripts.cjs");
const Texte = require("../seiten/texte.js");
const ZurListe = require("../seiten/treffer-zur-liste.js");

const LINK = "button[data-zur-liste]";
const LABELS = { de: "Zur Liste", fr: "Vers la liste", en: "Back to the list" };
// The detail under the list, as the @container rule of stil.css marks it
const UNDER = { narrow: true };
const SEITEN = path.join(__dirname, "..", "seiten");
const read = name => fs.readFileSync(path.join(SEITEN, name), "utf8");

const link = p => p.document.getElementById("detail").querySelector(LINK);
const inHidden = node => Boolean(node.closest("[hidden]"));

for (const [language, label] of Object.entries(LABELS)) {
  test(`${language}: stacked, the detail starts with «↑ ${label}», the arrow hidden from screen readers`, async () => {
    Texte.setzeSprache(language, language === "de" ? null : catalogFor(language));
    try {
      const p = await page(UNDER);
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

/** The blocks of a style sheet that start with `head`, with their nested rules. */
function blocks(css, head) {
  const found = [];
  for (let at = css.indexOf(head); at >= 0; at = css.indexOf(head, at + 1)) {
    let depth = 0;
    let end = css.indexOf("{", at);
    for (; end < css.length; end += 1) {
      if (css[end] === "{") depth += 1;
      if (css[end] === "}" && --depth === 0) break;
    }
    found.push(css.slice(at, end + 1));
  }
  return found;
}

const basis = (css, selector) => Number(new RegExp(`^${selector.replace(".", "\\.")} \\{ flex: 1 1 (\\d+)px;`, "m").exec(css)[1]);

test("#600: one breakpoint, the sum of the bases and the gap, at which the layout wraps", () => {
  const stil = read("stil.css");
  const stellen = read("stellen.css");
  const gap = Number(/--space-5: (\d+)px;/.exec(stil)[1]);
  assert.match(stil, /^\.search__layout \{ container-type: inline-size; display: flex; flex-wrap: wrap; gap: var\(--space-5\);/m);
  const sum = basis(stellen, ".search__column") + gap + basis(stil, ".search__detail");
  const rules = blocks(stil, "@container (width < ").filter(block => block.includes(".search__detail"));
  assert.equal(rules.length, 1, "one stacked rule for the detail");
  assert.equal(Number(/^@container \(width < (\d+)px\)/.exec(rules[0])[1]), sum, "at the width where it wraps");
  assert.match(rules[0], /\.search__detail \{ --search-stacked: 1; position: static; max-height: none; overflow-y: visible;/);
  assert.match(rules[0], /scroll-margin-top: var\(--space-4\)/, "#572's room for the focus ring");
  assert.match(rules[0], /\.search__to-list-line \{ display: block; \}/);
  for (const sheet of [stil, stellen]) {
    assert.ok(!blocks(sheet, "@media").some(block => /\.search__(detail|to-list)/.test(block)), "no window width decides it");
  }
});

test("#600: side by side the line is not displayed, so it leaves the tab order; no hidden attribute to keep in step", async () => {
  assert.match(read("stil.css"), /^\.search__to-list-line \{ display: none; \}/m);
  const p = await page();
  assert.ok(link(p), "the line is there");
  assert.equal(inHidden(link(p)), false, "the style sheet shows and hides it, nothing in the script");
});

test("#600: the script asks the same rule and measures nothing, so no resize or ResizeObserver", () => {
  const script = read("treffer.js");
  assert.doesNotMatch(script, /ResizeObserver|addEventListener\("resize"|max-width: 900px/);
  const detail = { id: "detail" };
  const computed = value => () => ({ getPropertyValue: name => (name === "--search-stacked" ? value : "") });
  assert.equal(ZurListe.stacked(detail, computed(" 1")), true);
  assert.equal(ZurListe.stacked(detail, computed("")), false);
});

test("a click focuses the chosen row and brings it into view", async () => {
  const p = await page(UNDER);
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
  const p = await page({ ...UNDER, hits: [...HITS, OPEN, FINISHED], hash: "#in-bewerbungen" });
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
  const p = await page(UNDER);
  p.rows()[1].click();
  await settle();
  p.selected().hidden = true;
  link(p).click();
  await settle();
  const focused = p.document.activeElement;
  assert.equal(inHidden(focused), false, "never a hidden element");
  assert.equal(focused, p.rows()[0], "the first row");
});
