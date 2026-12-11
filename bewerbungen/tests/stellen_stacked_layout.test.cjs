// Stellen in a real Chrome around the width where list and detail stack (#600, UI/UX on #586): the detail takes the
// stacked styles exactly when the layout wraps, by one rule. Stacked it is not sticky, has no scroll box of its own and
// keeps #572's scroll-margin, «↑ Zur Liste» shows, and choosing a row scrolls the detail's top into view with the focus
// on its heading. Side by side the detail is sticky with its own scroll box, the link is absent and the page stays.
// Invented hits only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");
const { inline, startPage } = require("./page_scripts.cjs");

const HEIGHT = 800;
const SUB_PIXEL = 1;
const SCROLL_MARGIN_PX = 16;  // --space-4, #572: room for the heading's focus ring
const hit = (id, stelle, firma) => ({ id, stelle, firma, ort: "Bern", pensum: "80–100 %", portal: "jobs.ch", zustand: "neu",
  gefunden_am: "2026-12-08", link: `https://www.jobs.ch/de/stellenangebote/detail/${id}/` });
const HITS = [hit("erfunden-a", "Datenanalystin", "Beispiel Versicherung AG"), hit("erfunden-b", "Data Engineer", "Muster Logistik AG"),
  hit("erfunden-c", "BI-Entwicklerin", "Exempel Bank AG"), hit("erfunden-d", "Controller", "Probe Handel AG"),
  hit("erfunden-e", "Buchhalterin", "Fiktiv Treuhand GmbH"), hit("erfunden-f", "Wirtschaftsinformatiker", "Beispiel Werke AG")];
const ANSWERS = {
  "/api/suche/liste": { treffer: HITS, art: "stelle", heute: "2026-12-10", portal_namen: {},
    einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" }, paket: 10, grenze: 30,
    portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {}, letzte_suche: null, region: null, sperrgrund: "",
    zeitraum: {} },
  "/api/firmen": { firmen: [], heute: "2026-12-10" },
};
const CHOSEN = "Controller";

const script = ({ toList = false, answers = ANSWERS } = {}) => `
  ${startPage("treffer.html", { language: "de", answers, extension: true, lessMotion: true })}
  try {
  for (let tries = 0; tries < 80 && !document.querySelector("#liste button.hit"); tries++) await wait(50);
  await document.fonts.ready;
  // room below the page, as a long assessment gives: the scroll to the detail is not cut short by the page's end
  document.body.append(el("div", { style: "height: ${HEIGHT * 2}px" }));
  await wait(200);
  const column = document.getElementById("liste-spalte");
  const detail = document.getElementById("detail");
  const link = () => detail.querySelector("button[data-zur-liste]");
  const shown = () => Boolean(link()) && !link().closest("[hidden]") && link().getClientRects().length > 0;
  const wrapped = detail.getBoundingClientRect().top > column.getBoundingClientRect().top + ${SUB_PIXEL};
  const style = getComputedStyle(detail);
  const look = { position: style.position, overflowY: style.overflowY, maxHeight: style.maxHeight,
    scrollMarginTop: style.scrollMarginTop, linkShown: shown() };
  const row = [...document.querySelectorAll("#liste button.hit")].find((b) => b.textContent.includes(${inline(CHOSEN)}));
  const before = window.scrollY;
  row.click();
  await wait(1200);  // the scroll to the detail where it is stacked
  const heading = document.getElementById("detail-titel");
  const chosen = { detailTop: detail.getBoundingClientRect().top, scrolled: window.scrollY - before,
    focusOnHeading: document.activeElement === heading, linkShown: shown() };
  let back = null;
  if (${toList} && shown()) {
    link().click();
    await wait(600);
    const r = document.activeElement.getBoundingClientRect();
    back = { onRow: document.activeElement.matches('button.hit[aria-current="true"]'),
      inView: r.top >= -${SUB_PIXEL} && r.bottom <= innerHeight + ${SUB_PIXEL} };
    // «Zur Liste» puts the person back on the row; choosing it again scrolls the detail's top into view once more
    document.activeElement.click();
    await wait(1200);
    back.detailTop = detail.getBoundingClientRect().top;
    back.focusOnHeading = document.activeElement === document.getElementById("detail-titel");
  }
  report({ wrapped, look, chosen, back, viewport: innerHeight,
    layoutWidth: document.querySelector(".search__layout").getBoundingClientRect().width });
  } catch (error) {
    report({ error: String(error && error.stack || error) });
  }`;

// The window widths around the wrap: the sidebar takes 248 px from 901 px up, so the layout wraps up to 1183 px
const STACKED_UP_TO = 1183;

for (const width of [900, 1000, 1183, 1184, 1280]) {
  const stacked = width <= STACKED_UP_TO;
  test(`Stellen at ${width} px: list and detail ${stacked ? "stack, and the detail is styled as stacked" : "sit side by side, the detail sticky with its own scroll box"}`, { skip: SKIP }, () => {
    const seen = measure("treffer.html", width, script(), { height: HEIGHT, budget: 15000 });
    assert.equal(seen.error, undefined);
    assert.equal(seen.wrapped, stacked, `the layout ${stacked ? "wraps" : "does not wrap"} at ${width} px`);
    if (stacked) {
      assert.deepEqual(seen.look, { position: "static", overflowY: "visible", maxHeight: "none",
        scrollMarginTop: `${SCROLL_MARGIN_PX}px`, linkShown: true }, "stacked: no sticky detail, no scroll box of its own");
      assert.ok(Math.abs(seen.chosen.detailTop - SCROLL_MARGIN_PX) <= SUB_PIXEL,
        `choosing a row scrolls the detail's top into view, ${SCROLL_MARGIN_PX} px below the window's top (${seen.chosen.detailTop})`);
      assert.equal(seen.chosen.focusOnHeading, true, "the focus goes along to the heading");
      assert.equal(seen.chosen.linkShown, true);
    } else {
      assert.equal(seen.look.position, "sticky");
      assert.equal(seen.look.overflowY, "auto");
      assert.notEqual(seen.look.maxHeight, "none");
      assert.equal(seen.look.linkShown, false, "no «Zur Liste» side by side");
      assert.equal(seen.chosen.scrolled, 0, "side by side choosing a row leaves the page where it is");
      assert.equal(seen.chosen.linkShown, false);
    }
  });
}

test("Stellen at 1000 px: «Zur Liste» goes back to the row, and choosing it again brings the detail's top into view", { skip: SKIP }, () => {
  const seen = measure("treffer.html", 1000, script({ toList: true }), { height: HEIGHT, budget: 20000 });
  assert.equal(seen.error, undefined);
  assert.ok(seen.back, "the link was there to click");
  assert.equal(seen.back.onRow, true);
  assert.equal(seen.back.inView, true);
  assert.ok(Math.abs(seen.back.detailTop - SCROLL_MARGIN_PX) <= SUB_PIXEL, `the detail's top in view (${seen.back.detailTop})`);
  assert.equal(seen.back.focusOnHeading, true);
});

// UI/UX on #600: a title without a break point must not widen the list column past its basis, or the layout would wrap
// at a width where the container query still says side by side. One invented compound word, far wider than 480 px.
const UNBREAKABLE = "Datenbankinfrastrukturentwicklungsverantwortlicherstellvertretungskoordinationsassistentin";
const LONG_TITLE = { ...ANSWERS, "/api/suche/liste": { ...ANSWERS["/api/suche/liste"],
  treffer: [hit("erfunden-lang", UNBREAKABLE, "Beispiel Verwaltung AG"), ...HITS] } };
// the column basis, the gap and the detail basis: 480 + 24 + 400 (stellen.css, stil.css)
const WRAP_BELOW_PX = 904;

for (const [width, layoutWidth] of [[STACKED_UP_TO + 1, WRAP_BELOW_PX], [STACKED_UP_TO, WRAP_BELOW_PX - 1]]) {
  const stacked = layoutWidth < WRAP_BELOW_PX;
  test(`Stellen with an unbreakable title, layout ${layoutWidth} px wide: ${stacked ? "stacked, with the stacked styles" : "side by side, with the side-by-side styles"}`, { skip: SKIP }, () => {
    const seen = measure("treffer.html", width, script({ answers: LONG_TITLE }), { height: HEIGHT, budget: 15000 });
    assert.equal(seen.error, undefined);
    assert.ok(Math.abs(seen.layoutWidth - layoutWidth) <= SUB_PIXEL, `the layout is ${layoutWidth} px wide (${seen.layoutWidth})`);
    assert.equal(seen.wrapped, stacked, `list and detail ${stacked ? "stack" : "sit side by side"}`);
    assert.equal(seen.look.position, stacked ? "static" : "sticky", "the container query matches the real wrap");
    assert.equal(seen.look.linkShown, stacked);
  });
}
