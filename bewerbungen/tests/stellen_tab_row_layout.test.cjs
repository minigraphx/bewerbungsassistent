// The tab row of Stellen (#531, 0.4.0 design review S12), laid out by a real browser: when the tabs and the sort do
// not fit on one line, the sort moves to its own line as a whole, at least 24 px from the tabs, and nothing overlaps.
// The page is the app's own HTML and styles without its scripts; the words come from the catalog in de, fr and en,
// with invented counts on the tabs.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");

const SPRACHEN = path.join(__dirname, "..", "sprachen");
const WIDTHS = [1280, 1100, 760, 380];
const LANGUAGES = ["de", "fr", "en"];
// The criterion of #531: the sort keeps at least this distance from the tabs, beside them or below them
const MIN_DISTANCE_PX = 24;
const SUB_PIXEL = 0.5;
const COUNTS = { neu: "128", uebernommen: "14", archiviert: "37", verworfen: "256" };

const catalog = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));

/** A text in one language; a set of texte.js in its Sie form. */
function word(german, language, set = false) {
  if (language === "de" && !set) return german;
  const entry = set ? catalog[`texte:${german}`] : catalog[german];
  const value = set && language === "de" ? null : entry[language];
  return typeof value === "string" ? value : value?.sie;
}

const GERMAN_SETS = { "nav.firmen": "Firmen", "suche.notenhilfe-titel": "Wie lese ich die Note?" };
const wordsOf = (language) => ({
  tabs: { neu: word("Neu", language), "in-bewerbungen": word("In Bewerbungen", language),
    "nicht-jetzt": word("Nicht jetzt", language), verworfen: word("Passt nicht", language),
    firmen: language === "de" ? GERMAN_SETS["nav.firmen"] : word("nav.firmen", language, true) },
  order: word("Reihenfolge", language),
  options: ["Nach Note der KI", "Nach eigener Bewertung", "Nach Datum"].map((german) => word(german, language)),
  help: language === "de" ? GERMAN_SETS["suche.notenhilfe-titel"] : word("suche.notenhilfe-titel", language, true),
});

// Runs in the page: puts the words into the bar as the page's scripts and translation do, then measures it.
const script = (words) => `
  const words = ${JSON.stringify(words)};
  const counts = ${JSON.stringify(COUNTS)};
  for (const tab of document.querySelectorAll("#reiter .tabs__tab")) {
    const number = tab.querySelector(".num");
    if (number) number.textContent = counts[tab.dataset.zustand] || "";
    tab.firstChild.textContent = words.tabs[tab.dataset.reiter] + (number ? " " : "");
  }
  document.getElementById("sortierung-titel").textContent = words.order;
  [...document.getElementById("sortierung").options].forEach((option, index) => { option.textContent = words.options[index]; });
  document.querySelector(".search__help > summary").textContent = words.help;
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 50));
  const box = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  report({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    tabs: [...document.querySelectorAll("#reiter .tabs__tab")].map(box),
    label: box(document.getElementById("sortierung-titel")),
    select: box(document.getElementById("sortierung")),
    help: box(document.querySelector(".search__help > summary")),
  });`;

const overlap = (a, b) => a.left < b.right - SUB_PIXEL && b.left < a.right - SUB_PIXEL
  && a.top < b.bottom - SUB_PIXEL && b.top < a.bottom - SUB_PIXEL;
const sameLine = (a, b) => a.top < b.bottom && b.top < a.bottom;

for (const language of LANGUAGES) {
  for (const width of WIDTHS) {
    test(`in ${language} at ${width} px the sort stands apart from the tabs and nothing overlaps`, { skip: SKIP }, () => {
      const found = measure("treffer.html", width, script(wordsOf(language)));
      assert.ok(found.fonts, "DM Sans is loaded, as in the app");
      assert.ok(found.pageWidth <= width, `no horizontal scroll (${found.pageWidth} px)`);
      const parts = [...found.tabs.map((tab, index) => ({ name: `tab ${index + 1}`, box: tab })),
        { name: "the label of the sort", box: found.label }, { name: "the sort", box: found.select }, { name: "the help", box: found.help }];
      for (const [index, a] of parts.entries()) {
        for (const b of parts.slice(index + 1)) assert.ok(!overlap(a.box, b.box), `${a.name} and ${b.name} overlap`);
      }
      assert.ok(sameLine(found.label, found.select), "the label and the sort stay on one line");
      const besideTabs = found.tabs.filter((tab) => sameLine(tab, found.label) || sameLine(tab, found.select));
      if (besideTabs.length) {
        const lastTab = Math.max(...besideTabs.map((tab) => tab.right));
        const gap = found.label.left - lastTab;
        assert.ok(gap >= MIN_DISTANCE_PX - SUB_PIXEL, `beside the tabs the sort keeps ${MIN_DISTANCE_PX} px from them (${gap} px)`);
      } else {
        const below = Math.min(found.label.top, found.select.top) - Math.max(...found.tabs.map((tab) => tab.bottom));
        assert.ok(below >= MIN_DISTANCE_PX - SUB_PIXEL, `on its own line the sort keeps ${MIN_DISTANCE_PX} px below the tabs (${below} px)`);
      }
    });
  }
}
