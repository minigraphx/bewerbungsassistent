// After a decision in the Stellen detail (#573, defect 5 of the #532 keyboard walk; UI/UX ruling of 10.12.2026): the
// detail shows the hit that followed the decided one, or the one before it when that was last, and focus goes to its
// heading, never to the body. One role=status line, first in the detail, says what happened: placed empty after focus
// moved, given its words on the next frame, without a fade, gone with the next render. «Merken» waits aria-disabled, so
// it keeps focus. treffer.js runs on the stand-in DOM of fake_dom.cjs, which drops focus from a disabled control as
// Chrome does. Elements are compared with === in assert.ok: a failing assert.equal would print the whole stand-in page.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { settle } = require("./fake_dom.cjs");
const { HITS, page } = require("./stellen_page.cjs");

const PAGE = fs.readFileSync(path.join(__dirname, "..", "seiten", "treffer.html"), "utf8");
const NAMES = ["Datenanalystin, Beispiel Versicherung AG", "Data Engineer, Muster Logistik AG", "BI-Entwicklerin, Exempel Bank AG"];
const TITLES = HITS.map(hit => hit.stelle);
// What each decision says about the hit, and at which level: ok for Merken, the neutral level for the others; since
// #588 each line ends with the text action «Rückgängig»
const LINES = {
  "Merken": { text: name => `Gemerkt: «${name}» steht jetzt unter Bewerbungen. Bewerbung öffnen Rückgängig`, stufe: "ok" },
  "Nicht jetzt": { text: name => `«${name}» steht jetzt unter «Nicht jetzt». Rückgängig`, stufe: "" },
  "Passt nicht": { text: name => `«${name}» steht jetzt unter «Passt nicht». Rückgängig`, stufe: "" },
};
const DECISIONS = Object.keys(LINES);

/** Choose row `index`, then press the detail's button `label` with the keyboard (focus on it, then the click). */
async function decide(shown, index, label) {
  shown.rows()[index].click();
  await settle();
  const button = shown.decisionButton(label);
  assert.ok(button, `the detail has «${label}»`);
  button.focus();
  button.click();
  await settle();
  return button;
}

const detail = shown => shown.document.getElementById("detail");
// #586: «↑ Zur Liste» may come first in the detail; the line of #573 stands directly above the heading block
const firstInDetail = shown => {
  const parts = detail(shown).children.filter(node => typeof node === "object");
  const head = parts.findIndex(node => node.classList.contains("search__detail-head"));
  return head > 0 ? parts[head - 1] : null;
};

for (const label of DECISIONS) {
  test(`after «${label}» the detail shows the hit that followed, and focus is on its heading`, async () => {
    const shown = await page();
    await decide(shown, 1, label);
    await shown.wordsCome();
    assert.equal(shown.detailTitle()?.textContent, TITLES[2], "the hit after the decided one, not the top of the list");
    assert.ok(shown.document.activeElement === shown.detailTitle(), "focus is on the heading of that hit");
  });
}

test("after a decision on the last hit of the list, the detail shows the hit before it", async () => {
  const shown = await page();
  await decide(shown, 2, "Nicht jetzt");
  await shown.wordsCome();
  assert.equal(shown.detailTitle()?.textContent, TITLES[1]);
  assert.ok(shown.document.activeElement === shown.detailTitle());
});

test("«Merken» keeps focus while it waits: aria-disabled, not disabled, then focus goes to the next heading", async () => {
  const shown = await page({ hold: true });
  const merken = await decide(shown, 1, "Merken");
  assert.ok(shown.document.activeElement === merken, "focus stays on «Merken» while the app saves");
  assert.equal(merken.getAttribute("aria-disabled"), "true", "it says it waits");
  assert.equal(merken.disabled, false, "disabled would drop focus to the body");
  merken.click();
  assert.equal(shown.sent.length, 1, "a second press while it waits sends nothing");
  await shown.release();
  await shown.wordsCome();
  assert.ok(shown.document.activeElement === shown.detailTitle(), "after the answer focus is on the next heading");
});

for (const label of DECISIONS) {
  test(`«${label}» puts one status line first in the detail: empty after focus moved, its words a moment later`, async () => {
    const shown = await page();
    await decide(shown, 1, label);
    const line = firstInDetail(shown);
    assert.equal(line?.getAttribute("role"), "status", "the first thing in the detail is a status line");
    assert.equal(line.textContent, "", "placed empty, so a screen reader hears the text that follows");
    assert.ok(shown.document.activeElement === shown.detailTitle(), "focus moved before the line has words");
    await shown.wordsCome();
    assert.ok(firstInDetail(shown) === line, "the line still stands above the heading");
    assert.equal(line.textContent, LINES[label].text(NAMES[1]));
    const said = shown.said.find(entry => entry.element === line);
    assert.equal(said?.stufe, LINES[label].stufe, "the level of the line");
    assert.equal(said.bleiben, true, "no timed fade");
    assert.equal(said.closable, false, "no ×: the next render takes the line away");
  });
}

test("the line of «Merken» links to the new application, and #status says nothing", async () => {
  const shown = await page();
  await decide(shown, 1, "Merken");
  await shown.wordsCome();
  const link = firstInDetail(shown).querySelector("a");
  assert.equal(link?.getAttribute("href"), "/bewerbung?id=b-muster-b");
  assert.equal(link.textContent, "Bewerbung öffnen");
  assert.deepEqual(shown.said.filter(entry => entry.element.id === "status").map(entry => entry.text), [], "the success stays out of #status");
});

test("«Zurückholen» under «Nicht jetzt» says the hit is back under «Neu»", async () => {
  const shown = await page({ hits: HITS.map(hit => ({ ...hit, zustand: "archiviert", entschieden_am: "2026-10-26" })) });
  shown.location.hash = "#nicht-jetzt";
  await shown.hashChanged();
  const order = shown.rows().map(row => row.querySelector(".hit__title").textContent);
  await decide(shown, 0, "Zurückholen");
  await shown.wordsCome();
  const name = NAMES[TITLES.indexOf(order[0])];
  assert.equal(firstInDetail(shown)?.textContent, `«${name}» steht wieder unter «Neu».`);
  assert.equal(shown.detailTitle()?.textContent, order[1], "the hit that followed");
  assert.ok(shown.document.activeElement === shown.detailTitle());
});

test("deciding the last hit of a tab puts the line above the empty state and focus on its title", async () => {
  const shown = await page({ hits: [HITS[0]] });
  await decide(shown, 0, "Passt nicht");
  const leer = shown.document.getElementById("leer");
  const titel = shown.document.getElementById("leer-titel");
  assert.equal(leer.hidden, false, "the tab shows its empty state");
  const siblings = leer.parentElement.children;
  const line = siblings[siblings.indexOf(leer) - 1];
  assert.equal(line?.getAttribute?.("role"), "status", "the line stands directly above #leer");
  assert.match(PAGE, /<strong id="leer-titel" tabindex="-1">/, "the title takes focus from the script only");
  assert.ok(shown.document.activeElement === titel, "focus is on the title of the empty state");
  await shown.wordsCome();
  assert.equal(line.textContent, LINES["Passt nicht"].text(NAMES[0]));
});

test("the line goes with the next render, and with another chosen hit", async () => {
  for (const next of ["render", "row"]) {
    const shown = await page();
    await decide(shown, 0, "Nicht jetzt");
    await shown.wordsCome();
    const line = firstInDetail(shown);
    assert.equal(line?.getAttribute("role"), "status");
    if (next === "render") await shown.hashChanged();
    else { shown.rows()[1].click(); await settle(); }
    assert.ok(!line.isConnected, `the line is gone after ${next}`);
    assert.notEqual(firstInDetail(shown)?.getAttribute("role"), "status", `no line left in the detail after ${next}`);
  }
});
