// «Stand der Portale» keeps a small gap between its items (#596, UI/UX on #592): at 380 px an item runs to two or more
// lines, and without a gap the next portal reads like a further line of the one before. The gap only adds room between
// items; where each line breaks stays the same. Laid out by a real browser with the page's own dot-line.js and the
// words of the catalog, in de, fr and en. Invented data only.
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
const GAP_PX = 4;  // --space-1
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
    portalRow(language, "job-room", word("zuletzt {wann}", language, { wann: "08.12.2026" })),
    portalRow(language, "jobs.ch", word("zuletzt {wann}", language, { wann: "09.12.2026" }))];
}

// Runs in the page: draws the rows with dot-line.js, then measures the room between items and the lines of each item,
// once as styled and once with the items' margins taken away, to see that the gap moves no line break.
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
  const lineTops = (item) => [...new Set([...item.querySelectorAll(".whole-part")]
    .flatMap((node) => [...node.getClientRects()].map((r) => Math.round(r.top - item.getBoundingClientRect().top))))];
  const items = [...list.children];
  const gaps = items.slice(1).map((item, i) => item.getBoundingClientRect().top - items[i].getBoundingClientRect().bottom);
  const lines = items.map(lineTops);
  const heights = items.map((item) => Math.round(item.getBoundingClientRect().height));
  for (const item of items) item.style.margin = "0";
  report({ gaps, lines, heights, plainLines: items.map(lineTops) });`;

for (const language of LANGUAGES) {
  test(`«Stand der Portale» in ${language} at ${WIDTH} px: ${GAP_PX} px between items, the same line breaks`,
    { skip: SKIP }, () => {
      const seen = measure(PAGE, WIDTH, script(language));
      assert.ok(seen.heights.some((height, i) => seen.lines[i].length > 1), "an item wraps, so the gap has something to part");
      for (const gap of seen.gaps) {
        assert.ok(Math.abs(gap - GAP_PX) <= ROUNDING_PX, `${GAP_PX} px between two items (${JSON.stringify(seen.gaps)})`);
      }
      assert.deepEqual(seen.lines, seen.plainLines, "each item breaks where it would without the gap");
    });
}
