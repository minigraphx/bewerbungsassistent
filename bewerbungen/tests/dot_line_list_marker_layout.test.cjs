// A list whose items are «·» lines keeps each bullet on the first line of its item when the first part wraps (#592,
// from the UI/UX review of #577). A whole part is an inline-block; aligned on its baseline, which is its last line, it
// pulled the line, and the bullet with it, down to its last line, so a wrapped item read like two. Laid out by a real
// browser: «Stand der Portale» on Suche einstellen › Erweitert › Zeitfenster, built by the page's own dot-line.js with
// the words of the catalog, at 380 px in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const PAGE = "suche-einstellen.html";
const WIDTH = 380;
const LANGUAGES = ["de", "fr", "en"];
const ROUNDING_PX = 1;

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
const catalog = JSON.parse(fs.readFileSync(path.join(SPRACHEN, "suche.json"), "utf8"));

/** A text of suche.json in one language, its {names} filled in. */
function word(german, language, values = {}) {
  const text = language === "de" ? german : catalog[german][language];
  assert.ok(text, `suche.json has «${german}» in ${language}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

/** The parts of a row of «Stand der Portale», as SucheAnzeige.portalStand gives them. */
function portalRow(language, portal, state) {
  return [word("{portal}: {stand}", language, { portal, stand: state }),
    word("nächste Suche ab {datum}", language, { datum: "11.12.2026" })];
}

function rows(language) {
  return [portalRow(language, "jobscout24.ch", word("Problem bei der letzten Suche", language)),
    portalRow(language, "job-room", word("zuletzt {wann}", language, { wann: "08.12.2026" }))];
}

// Runs in the page: draws the rows with dot-line.js, then for each item where its first line box puts the bullet (an
// empty probe at the start of the item sits on that line's baseline, as the outside marker does) and where the first
// line of its first part is.
const script = (language) => `
  ${read("dot-line.js")}
  document.documentElement.lang = ${JSON.stringify(language)};
  document.getElementById("erweitert").open = true;
  document.getElementById("zeitfenster").hidden = false;
  const part = document.getElementById("zeitfenster-portale-teil");
  part.hidden = false;
  part.open = true;
  const list = document.getElementById("zeitfenster-portale");
  list.replaceChildren(...${JSON.stringify(rows(language))}.map((row) => el("li", {}, window.DotLine.render(row, el))));
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 300));
  report([...list.children].map((item) => {
    const probe = el("span", { style: "display:inline-block;width:0;height:0" });
    item.prepend(probe);
    const bullet = probe.getBoundingClientRect().bottom;
    probe.remove();
    const first = item.querySelector(".whole-part");
    const range = document.createRange();
    range.selectNodeContents(first.firstChild);
    const lines = [...range.getClientRects()];
    return { text: first.textContent, bullet, lines: lines.length, top: lines[0].top, bottom: lines[0].bottom,
      style: getComputedStyle(item).listStyleType };
  }));`;

for (const language of LANGUAGES) {
  test(`«Stand der Portale» in ${language} at ${WIDTH} px: a bullet stays on the first line of a wrapped part`,
    { skip: SKIP }, () => {
      const items = measure(PAGE, WIDTH, script(language));
      assert.equal(items.length, 2);
      assert.ok(items.every((item) => item.style === "disc"), "the list shows bullets");
      assert.ok(items[0].lines > 1, `«${items[0].text}» wraps at ${WIDTH} px, so the check has something to see`);
      for (const item of items) {
        assert.ok(item.bullet > item.top && item.bullet <= item.bottom + ROUNDING_PX,
          `the bullet of «${item.text}» sits on its first line (baseline ${item.bullet}, first line ${item.top}–${item.bottom})`);
      }
    });
}
