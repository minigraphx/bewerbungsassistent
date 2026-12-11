// After a decision in the Stellen detail (#573; UI/UX ruling of 10.12.2026), in a real Chrome with all the page's
// scripts: «Merken» keeps focus while it waits (a disabled button would drop it to the body), then focus goes to the
// heading of the hit that followed, or the one before when the decided hit was last, and to the title of the empty
// state after the tab's last hit. The status line stands above that heading or above the empty state, is placed empty
// after focus moved and gets its words after, and both are on screen; the focus ring is not clipped by the detail,
// which scrolls on its own in two columns. fetch answers with invented hits.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");
const { inline, startPage } = require("./page_scripts.cjs");

const WIDTHS = [1280, 380];
const HEIGHT = 800;
const SUB_PIXEL = 1;
// the detail's gap (--space-4) and 12 px more below the line (--space-3), so it does not read as part of the heading
const LINE_GAP_PX = 16 + 12;
const hit = (id, stelle, firma) => ({ id, stelle, firma, ort: "Bern", pensum: "80–100 %", portal: "jobs.ch", zustand: "neu",
  gefunden_am: "2026-12-08", link: `https://www.jobs.ch/de/stellenangebote/detail/${id}/` });
const HITS = [hit("erfunden-a", "Datenanalystin", "Beispiel Versicherung AG"), hit("erfunden-b", "Data Engineer", "Muster Logistik AG"),
  hit("erfunden-c", "BI-Entwicklerin", "Exempel Bank AG"), hit("erfunden-d", "Controller", "Probe Handel AG"),
  hit("erfunden-e", "Buchhalterin", "Fiktiv Treuhand GmbH")];
const ANSWERS = {
  "/api/suche/liste": { treffer: HITS, art: "stelle", heute: "2026-12-10", portal_namen: {},
    einstellungen: { auto_bewerten: false, zuschauen: false, beruf_sterne: {}, sortierung: "note" }, paket: 10, grenze: 30,
    portale: ["jobs.ch"], gesuchte_berufe: [], hinweise: [], hinweis_ziele: {}, letzte_suche: null, region: null, sperrgrund: "",
    zeitraum: {} },
  "/api/firmen": { firmen: [], heute: "2026-12-10" },
};
// Each step chooses a row by its title and presses a button of the detail; the list shrinks as hits leave «Neu»
const STEPS = [
  { row: "Data Engineer", button: "Merken", hold: true, next: "BI-Entwicklerin" },
  { row: "BI-Entwicklerin", button: "Nicht jetzt", next: "Controller" },
  { row: "Controller", button: "Passt nicht", next: "Buchhalterin" },
  { row: "Buchhalterin", button: "Passt nicht", next: "Datenanalystin" },
  { row: "Datenanalystin", button: "Nicht jetzt", next: null },
];

const script = `
  ${startPage("treffer.html", { language: "de", answers: ANSWERS, extension: true })}
  const stored = ${inline(HITS)};
  const pageFetch = window.fetch;
  let release = null;
  let holdNext = false;
  window.fetch = async (input, init) => {
    const url = new URL(String(input), "http://app.invalid/");
    if (!["/api/suche/verwerfen", "/api/suche/uebernehmen"].includes(url.pathname)) return pageFetch(input, init);
    if (holdNext) await new Promise((resolve) => { release = resolve; });
    const one = stored.find((h) => h.id === url.searchParams.get("id"));
    one.zustand = url.pathname === "/api/suche/uebernehmen" ? "uebernommen" : JSON.parse(init.body).nach;
    if (one.zustand === "uebernommen") Object.assign(one, { bewerbung_id: "b-" + one.id, stand: "Gemerkt" });
    return new Response(JSON.stringify(one), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  // when the line comes onto the page: its words then, and where focus was
  const placed = [];
  new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.classList?.contains("search__decision-line")) placed.push({ text: node.textContent, focus: document.activeElement.id });
    }
  }).observe(document.querySelector("main"), { childList: true, subtree: true });
  for (let tries = 0; tries < 80 && !document.querySelector("#liste button.hit"); tries++) await wait(50);
  // the focus ring's reach past the element and the room the nearest box that clips (the detail scrolls) leaves it
  const NOT_CLIPPED = 1e6;  // outside a box that clips; Infinity would not survive JSON
  const ringRoom = (node) => {
    const style = getComputedStyle(node);
    const reach = style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const clip = node.closest(".search__detail");
    if (!clip || getComputedStyle(clip).overflowY === "visible") return { reach, left: NOT_CLIPPED, right: NOT_CLIPPED };
    const outer = clip.getBoundingClientRect();
    const inner = { left: outer.left + clip.clientLeft, right: outer.left + clip.clientLeft + clip.clientWidth };
    const own = node.getBoundingClientRect();
    return { reach, left: own.left - inner.left, right: inner.right - own.right };
  };
  // what Shift+Tab reaches from the focus: the last control before it in document order that Tab stops at
  const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  const shiftTab = (from) => [...document.querySelectorAll(TABBABLE)]
    .filter((node) => node.getClientRects().length > 0 && (node.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING))
    .at(-1)?.textContent.trim() ?? null;
  const steps = ${inline(STEPS)};
  const results = [];
  for (const step of steps) {
    const row = [...document.querySelectorAll("#liste button.hit")].find((r) => r.querySelector(".hit__title").textContent === step.row);
    row.click();
    await wait(50);
    const button = [...document.querySelectorAll("#detail .decision button")].find((b) => b.textContent === step.button);
    button.focus();
    holdNext = Boolean(step.hold);
    placed.length = 0;
    button.click();
    await wait(50);
    const waiting = step.hold ? { focusOnButton: document.activeElement === button, ariaDisabled: button.getAttribute("aria-disabled"),
      disabled: button.disabled } : null;
    if (step.hold) { holdNext = false; release(); }
    await wait(300);
    const line = document.querySelector(".search__decision-line");
    const heading = document.getElementById("detail-titel");
    const leer = document.getElementById("leer");
    results.push({ waiting, placed: [...placed], focus: document.activeElement.id, heading: heading?.textContent ?? null,
      text: line ? said(line) : null, level: line ? line.dataset.level || "" : null,
      // #586: «↑ Zur Liste» may come first in the detail; the line stands directly above the heading block
      aboveHeading: Boolean(line) && line.nextElementSibling === document.querySelector("#detail .search__detail-head"),
      aboveLeer: Boolean(line) && line.nextElementSibling === leer && !leer.hidden, line: line ? box(line) : null,
      target: box(document.activeElement), viewport: innerHeight, ring: ringRoom(document.activeElement),
      lineButtons: line ? line.querySelectorAll("button").length : null, shiftTab: shiftTab(document.activeElement) });
  }
  report(results);`;

const WORDS = {
  "Merken": (name) => `Gemerkt: «${name}» steht jetzt unter Bewerbungen. Bewerbung öffnen`,
  "Nicht jetzt": (name) => `«${name}» steht jetzt unter «Nicht jetzt».`,
  "Passt nicht": (name) => `«${name}» steht jetzt unter «Passt nicht».`,
};
const nameOf = (title) => { const one = HITS.find((h) => h.stelle === title); return `${one.stelle}, ${one.firma}`; };

for (const width of WIDTHS) {
  test(`Stellen at ${width} px: after each decision focus and its line stand on the next hit or the empty state`, { skip: SKIP }, () => {
    const results = measure("treffer.html", width, script, { height: HEIGHT, budget: 15000 });
    assert.equal(results.length, STEPS.length);
    const [merken] = results;
    assert.ok(merken.waiting.focusOnButton, "«Merken» keeps focus while it waits");
    assert.equal(merken.waiting.ariaDisabled, "true");
    assert.equal(merken.waiting.disabled, false);
    STEPS.forEach((step, at) => {
      const seen = results[at];
      const where = `${step.button} on ${step.row}`;
      assert.equal(seen.heading, step.next, `${where}: the detail shows the hit that followed, or the one before`);
      assert.equal(seen.focus, step.next ? "detail-titel" : "leer-titel", `${where}: focus on the heading or the empty title`);
      assert.deepEqual(seen.placed, [{ text: "", focus: seen.focus }], `${where}: the line came empty, after focus moved`);
      assert.equal(seen.text, WORDS[step.button](nameOf(step.row)), `${where}: its words`);
      assert.equal(seen.level, step.button === "Merken" ? "success" : "", `${where}: its level`);
      assert.ok(step.next ? seen.aboveHeading : seen.aboveLeer, `${where}: above the heading or the empty state`);
      assert.ok(seen.line && seen.line.bottom <= seen.target.top + SUB_PIXEL, `${where}: the line stands above the focus`);
      if (step.next) {
        assert.ok(Math.abs(seen.target.top - seen.line.bottom - LINE_GAP_PX) <= SUB_PIXEL,
          `${where}: ${LINE_GAP_PX} px between the line and the heading, not ${seen.target.top - seen.line.bottom}`);
      }
      assert.equal(seen.lineButtons, 0, `${where}: the line has no close button; the next render takes it away`);
      if (step.button === "Merken") assert.equal(seen.shiftTab, "Bewerbung öffnen", `${where}: one Shift+Tab reaches the link`);
      assert.ok(seen.ring.reach > 0, `${where}: the focus shows the app's ring`);
      assert.ok(seen.ring.reach <= seen.ring.left + SUB_PIXEL && seen.ring.reach <= seen.ring.right + SUB_PIXEL,
        `${where}: the ring is not clipped at the sides (${JSON.stringify(seen.ring)})`);
      assert.ok(seen.line.top >= -SUB_PIXEL && seen.target.bottom <= seen.viewport + SUB_PIXEL, `${where}: both on screen`);
    });
  });
}
