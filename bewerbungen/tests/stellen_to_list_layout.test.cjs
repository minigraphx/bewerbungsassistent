// «↑ Zur Liste» on Stellen in a real Chrome with all the page's scripts (#586; UI/UX ruling of 11.12.2026): shown
// wherever the detail sits under the list (380 px, and about 1000 px with the sidebar), absent where they sit side by
// side (1280 px) and shown again once the list's room shrinks. After a row is chosen the link line is on screen, one
// Shift+Tab from the focused heading reaches it, and a click puts the focus back on the chosen row. Invented hits only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");
const { inline, startPage, word } = require("./page_scripts.cjs");

const HEIGHT = 800;
const SUB_PIXEL = 1;
const MIN_TARGET_PX = 24;
const ARROW_GAP_PX = 4;  // --space-1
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

const script = (language, { undo = false } = {}) => `
  ${startPage("treffer.html", { language, answers: ANSWERS, extension: true })}
  try {
  const pageFetch = window.fetch;
  window.fetch = async (input, init) => {
    const url = new URL(String(input), "http://app.invalid/");
    if (url.pathname !== "/api/suche/uebernehmen") return pageFetch(input, init);
    const one = ${inline(HITS)}.find((h) => h.id === url.searchParams.get("id"));
    const answer = { ...one, zustand: "uebernommen", bewerbung_id: "b-" + one.id, stand: "Gemerkt",
      ...(${undo} ? { rueckgaengig: "entscheid-1" } : {}) };
    return new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  for (let tries = 0; tries < 80 && !document.querySelector("#liste button.hit"); tries++) await wait(50);
  await document.fonts.ready;
  await wait(200);
  const line = () => document.querySelector("#detail .search__to-list-line");
  const link = () => document.querySelector("#detail button[data-zur-liste]");
  const shown = () => Boolean(link()) && !link().closest("[hidden]") && link().getClientRects().length > 0;
  const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  const shiftTab = (from) => [...document.querySelectorAll(TABBABLE)]
    .filter((node) => node.getClientRects().length > 0 && (node.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING))
    .at(-1) ?? null;
  const atStart = shown();
  const lineHidden = line() ? line().hidden : null;
  const row = [...document.querySelectorAll("#liste button.hit")].find((b) => b.textContent.includes(${inline(CHOSEN)}));
  row.click();
  await wait(1200);  // the smooth scroll to the detail where it is stacked
  const chosenShown = shown();
  const box = chosenShown ? link().getBoundingClientRect() : null;
  const heading = document.getElementById("detail-titel");
  const beforeHeading = chosenShown ? shiftTab(heading) === link() : null;
  const label = link() ? link().textContent.replace("↑", "").trim() : null;
  const arrowHidden = link() ? [...link().querySelectorAll('[aria-hidden="true"]')].some((n) => n.textContent === "↑") : null;
  let back = null;
  let look = null;
  if (chosenShown) {
    // the arrow keeps the token gap to its word, and the focus ring has room where the detail clips (901–1183 px)
    const [arrow, word] = [...link().children].map((n) => n.getBoundingClientRect());
    link().focus();
    const style = getComputedStyle(link());
    const reach = style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const clip = document.getElementById("detail");
    const own = link().getBoundingClientRect();
    const room = getComputedStyle(clip).overflowY === "visible" ? 1e6
      : own.left - (clip.getBoundingClientRect().left + clip.clientLeft);
    look = { arrowGap: word.left - arrow.right, reach, room };
  }
  if (chosenShown) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await wait(200);
    link().click();
    await wait(600);
    const focused = document.activeElement;
    const r = focused.getBoundingClientRect();
    back = { chosen: focused.matches('button.hit[aria-current="true"]') && focused.textContent.includes(${inline(CHOSEN)}),
      inView: r.top >= -${SUB_PIXEL} && r.bottom <= innerHeight + ${SUB_PIXEL} };
  }
  // «Merken» on the chosen hit: the #573 line comes with «Bewerbung öffnen» and «Rückgängig» (#588) above the next heading
  const merken = [...document.querySelectorAll("#detail .decision button")].find((b) => b.textContent === ${inline(word("Merken", language))});
  merken.focus();
  merken.click();
  await wait(600);
  const decisionLine = document.querySelector("#detail .search__decision-line");
  const nextHeading = document.getElementById("detail-titel");
  const backChain = [];  // what each Shift+Tab from the focused heading reaches, in order
  for (let from = nextHeading, step = 0; step < 4 && (from = shiftTab(from)); step++) {
    backChain.push({ text: from.textContent.replace("↑", "").trim(), inLine: Boolean(decisionLine) && decisionLine.contains(from),
      isLink: from === link() });
  }
  const decision = decisionLine && {
    gap: nextHeading.getBoundingClientRect().top - decisionLine.getBoundingClientRect().bottom,
    aboveHeading: decisionLine.nextElementSibling === document.querySelector("#detail .search__detail-head"),
    focusOnHeading: document.activeElement === nextHeading, backChain, linkShown: shown() };
  // less room for the list and detail, as a narrower window gives: they stack and the link comes
  document.querySelector("main").style.maxWidth = "640px";
  // this headless Chrome draws no frames, so no ResizeObserver callback comes; a resize event runs the same check
  window.dispatchEvent(new Event("resize"));
  await wait(400);
  const squeezed = shown();
  report({ atStart, chosenShown, label, arrowHidden, beforeHeading, back, look, decision, squeezed,
    box: box && { top: box.top, bottom: box.bottom, height: box.height }, viewport: innerHeight,
    lineHidden });
  } catch (error) {
    report({ error: String(error && error.stack || error) });  // the test names what broke, not «measured nothing»
  }`;

const STACKED = [380, 1000];
const SCROLLS_TO_DETAIL_PX = 900;  // treffer.js: STACKED media query
// #573's line after a decision: 16 px of the detail's gap and 12 px below the line
const LINE_GAP_PX = 16 + 12;

/**
 * After «Merken» the #573 line stands directly above the next heading, 28 px from it. Shift+Tab from the focused
 * heading goes through the line's actions, last first, and stacked then reaches «Zur Liste» (UI/UX ruling, option A):
 * with one action that is the second Shift+Tab. Side by side the link is never reached.
 */
function assertDecisionLine(decision, stacked, actions) {
  assert.ok(decision, "the decision line is there");
  assert.equal(decision.focusOnHeading, true, "focus on the next heading");
  assert.equal(decision.aboveHeading, true, "the line stands directly above the heading block");
  assert.ok(Math.abs(decision.gap - LINE_GAP_PX) <= SUB_PIXEL, `${LINE_GAP_PX} px from the heading, not ${decision.gap}`);
  assert.equal(decision.linkShown, stacked, stacked ? "«Zur Liste» stays while stacked" : "no «Zur Liste» side by side");
  const back = decision.backChain;
  assert.deepEqual(back.slice(0, actions.length).map(({ text, inLine }) => ({ text, inLine })),
    [...actions].reverse().map((text) => ({ text, inLine: true })), "Shift+Tab first reaches the line's actions");
  assert.equal(back[actions.length]?.isLink === true, stacked,
    stacked ? `Shift+Tab number ${actions.length + 1} reaches «Zur Liste»` : "side by side «Zur Liste» is not reached");
  assert.ok(!back.some((step) => step.isLink) || stacked, "a hidden link is never reached");
}

for (const width of [...STACKED, 1280]) {
  test(`Stellen at ${width} px: «↑ Zur Liste» ${STACKED.includes(width) ? "shows" : "is absent"} while list and detail ${STACKED.includes(width) ? "stack" : "sit side by side"}`, { skip: SKIP }, () => {
    const seen = measure("treffer.html", width, script("de"), { height: HEIGHT, budget: 15000 });
    assert.equal(seen.error, undefined);
    assert.equal(seen.label, "Zur Liste", "the detail has the line");
    assert.equal(seen.arrowHidden, true, "the arrow is hidden from screen readers");
    assertDecisionLine(seen.decision, STACKED.includes(width), ["Bewerbung öffnen"]);
    if (!STACKED.includes(width)) {
      assert.equal(seen.atStart, false, "absent side by side");
      assert.equal(seen.chosenShown, false, "absent for a chosen hit too");
      assert.equal(seen.lineHidden, true, "hidden with the hidden attribute");
      assert.equal(seen.squeezed, true, "it comes once the list's room shrinks and they stack");
      return;
    }
    assert.equal(seen.atStart, true, "shown from the first render");
    assert.equal(seen.chosenShown, true, "shown for the chosen hit");
    assert.ok(seen.box.height >= MIN_TARGET_PX - SUB_PIXEL, `a target of at least ${MIN_TARGET_PX} px (${seen.box.height})`);
    assert.ok(Math.abs(seen.look.arrowGap - ARROW_GAP_PX) <= SUB_PIXEL, `${ARROW_GAP_PX} px between arrow and word (${seen.look.arrowGap})`);
    assert.ok(seen.look.reach > 0 && seen.look.reach <= seen.look.room + SUB_PIXEL,
      `the focus ring is not clipped (${JSON.stringify(seen.look)})`);
    // only up to 900 px does choosing a row scroll to the detail; 901–1183 px is #600
    if (width <= SCROLLS_TO_DETAIL_PX) {
      assert.ok(seen.box.top >= -SUB_PIXEL && seen.box.bottom <= seen.viewport + SUB_PIXEL,
        `the line is on screen after choosing a row (${JSON.stringify(seen.box)})`);
    }
    assert.equal(seen.beforeHeading, true, "one Shift+Tab from the focused heading reaches it");
    assert.deepEqual(seen.back, { chosen: true, inView: true }, "a click focuses the chosen row, in view");
  });
}

for (const language of ["fr", "en"]) {
  test(`Stellen at 380 px in ${language}: the link reads «${word("Zur Liste", language)}», after a line with «Rückgängig» too`, { skip: SKIP }, () => {
    const seen = measure("treffer.html", 380, script(language, { undo: true }), { height: HEIGHT, budget: 15000 });
    assert.equal(seen.error, undefined);
    assert.equal(seen.label, word("Zur Liste", language));
    assert.equal(seen.chosenShown, true);
    assertDecisionLine(seen.decision, true, [word("Bewerbung öffnen", language), word("Rückgängig", language)]);
  });
}
