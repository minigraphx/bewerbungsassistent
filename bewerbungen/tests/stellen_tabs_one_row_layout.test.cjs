// The tabs of Stellen stay on one row (#568, UI/UX review of #531): where they do not fit, the row scrolls sideways
// inside itself, a fade at the edge with more tabs says so, and the active tab is scrolled into view; the page never
// scrolls sideways, and the sort and help of #531 keep their place (stellen_tab_row_layout.test.cjs). The same row on
// Firmen. Laid out by a real browser with the words of de, fr and en and invented counts.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const WIDTHS = [1280, 760, 380];
const LANGUAGES = ["de", "fr", "en"];
const SUB_PIXEL = 0.5;
const FOCUS_RING_PX = 4; // outline 2px with offset 2px (stellen.css) stays inside the row
const COUNTS = { neu: "128", uebernommen: "14", archiviert: "37", verworfen: "256" };
const PAGES = [{ page: "treffer.html", active: ["neu", "verworfen"] }, { page: "firmen.html", active: ["firmen"] }];

const catalog = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
const word = (german, language) => (language === "de" ? german : catalog[german][language]);
const tabWords = (language) => ({ neu: word("Neu", language), "in-bewerbungen": word("In Bewerbungen", language),
  "nicht-jetzt": word("Nicht jetzt", language), verworfen: word("Passt nicht", language),
  firmen: language === "de" ? "Firmen" : catalog["texte:nav.firmen"][language].sie });

// Runs in the page: the words and counts as the page's scripts set them, the active tab as treffer.js sets it, then
// the row as tab-row.js keeps it.
const script = (language, active) => `
  ${fs.readFileSync(path.join(SEITEN, "tab-row.js"), "utf8")}
  const words = ${JSON.stringify(tabWords(language))};
  const counts = ${JSON.stringify(COUNTS)};
  const nav = document.getElementById("reiter");
  for (const tab of nav.querySelectorAll(".tabs__tab")) {
    const number = tab.querySelector(".num");
    if (number) number.textContent = counts[number.dataset.zahl] || "";
    tab.firstChild.textContent = words[tab.dataset.reiter] + (number ? " " : "");
    if (tab.dataset.reiter === ${JSON.stringify(active)}) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  }
  await document.fonts.ready;
  TabRow.watch(nav);
  TabRow.showActive(nav);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const box = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  report({
    pageWidth: document.documentElement.scrollWidth,
    scrollY: window.scrollY,
    visibleBottom: nav.getBoundingClientRect().top + nav.clientTop + nav.clientHeight,
    nav: box(nav), more: nav.dataset.more || "", overflows: nav.scrollWidth > nav.clientWidth + 1,
    tabs: [...nav.querySelectorAll(".tabs__tab")].map((tab) => ({ name: tab.dataset.reiter, current: tab.getAttribute("aria-current") === "page", ...box(tab) })),
  });`;

for (const { page, active: actives } of PAGES) {
  for (const language of LANGUAGES) {
    for (const width of WIDTHS) {
      for (const active of actives) {
        test(`${page} in ${language} at ${width} px, «${active}» active: the tabs keep one row, the active one in view`, { skip: SKIP }, () => {
          const found = measure(page, width, script(language, active));
          assert.ok(found.pageWidth <= width, `no page-wide horizontal scroll (${found.pageWidth} px)`);
          assert.equal(new Set(found.tabs.map((tab) => Math.round(tab.top))).size, 1, "every tab on one row");
          const current = found.tabs.find((tab) => tab.current);
          assert.ok(current.left >= found.nav.left + FOCUS_RING_PX - SUB_PIXEL && current.right <= found.nav.right - FOCUS_RING_PX + SUB_PIXEL,
            `«${active}» stands inside the row with room for its focus ring (${current.left}–${current.right} in ${found.nav.left}–${found.nav.right})`);
          assert.equal(found.scrollY, 0, "showing the active tab does not scroll the page");
          for (const tab of found.tabs) assert.ok(tab.bottom <= found.visibleBottom + SUB_PIXEL, `the underline of «${tab.name}» is not clipped (${tab.bottom} > ${found.visibleBottom})`);
          if (!found.overflows) return assert.equal(found.more, "", "no fade when every tab fits");
          if (active === "firmen") assert.equal(found.more, "start", "the last tab active: the row scrolled to its end, no fade over nothing");
          const hiddenStart = found.tabs.some((tab) => tab.left < found.nav.left - SUB_PIXEL);
          const hiddenEnd = found.tabs.some((tab) => tab.right > found.nav.right + SUB_PIXEL);
          assert.equal(found.more, hiddenStart && hiddenEnd ? "both" : hiddenStart ? "start" : hiddenEnd ? "end" : "",
            "the fade stands on the side with more tabs");
        });
      }
    }
  }
}

test("the edges of the row: a fade only where tabs lie beyond it", () => {
  const { more } = require("../seiten/tab-row.js");
  assert.equal(more(0, 400, 400), "");
  assert.equal(more(0, 300, 773), "end");
  assert.equal(more(473, 300, 773), "start");
  assert.equal(more(472.5, 300, 773), "start", "a sub-pixel rest is no tab");
  assert.equal(more(200, 300, 773), "both");
});

test("a scroll near an end goes to that end", () => {
  const { snapped } = require("../seiten/tab-row.js");
  assert.equal(snapped(450, 473), 473);
  assert.equal(snapped(200, 473), 200);
  assert.equal(snapped(20, 473), 0);
});

test("watching a row twice adds its listeners once", () => {
  const { watch } = require("../seiten/tab-row.js");
  const added = [];
  const nav = { dataset: {}, children: [], scrollLeft: 0, clientWidth: 300, scrollWidth: 300,
    addEventListener: (type) => added.push(type) };
  watch(nav);
  watch(nav);
  assert.deepEqual(added, ["scroll", "focusin"]);
});

test("the Stellen page and Firmen load tab-row.js and keep their row with it", () => {
  for (const page of ["treffer.html", "firmen.html"]) {
    assert.ok(fs.readFileSync(path.join(SEITEN, page), "utf8").includes('<script src="/tab-row.js"></script>'), page);
  }
  assert.match(fs.readFileSync(path.join(SEITEN, "treffer.js"), "utf8"), /TabRow\??\.showActive\(/, "treffer.js shows the active tab after a change");
});

// Runs in the page at 380 px with «Neu» active: focus moves by keyboard to a tab under the fade at the end.
const focusScript = (language, target) => `
  ${fs.readFileSync(path.join(SEITEN, "tab-row.js"), "utf8")}
  const words = ${JSON.stringify(tabWords(language))};
  const nav = document.getElementById("reiter");
  for (const tab of nav.querySelectorAll(".tabs__tab")) tab.firstChild.textContent = words[tab.dataset.reiter] + (tab.querySelector(".num") ? " " : "");
  await document.fonts.ready;
  TabRow.watch(nav);
  TabRow.showActive(nav);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const tab = nav.querySelector('[data-reiter="${target}"]');
  const before = { right: tab.getBoundingClientRect().right, navRight: nav.getBoundingClientRect().right };
  tab.focus();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const r = tab.getBoundingClientRect(); const n = nav.getBoundingClientRect();
  report({ before, focused: document.activeElement === tab, left: r.left, right: r.right, navLeft: n.left, navRight: n.right, more: nav.dataset.more || "" });`;

const FADE_PX = 24;
for (const language of LANGUAGES) {
  test(`treffer.html in ${language} at 380 px: a tab under the fade, focused, comes fully clear of it`, { skip: SKIP }, () => {
    const found = measure("treffer.html", 380, focusScript(language, "verworfen"));
    assert.ok(found.before.right > found.before.navRight - FADE_PX, "the tab started under the fade or beyond the row");
    assert.ok(found.focused, "the tab takes the focus");
    assert.ok(found.left >= found.navLeft + FADE_PX + FOCUS_RING_PX - SUB_PIXEL && found.right <= found.navRight - FADE_PX - FOCUS_RING_PX + SUB_PIXEL,
      `the focused tab and its ring stand clear of both fades (${found.left}–${found.right} in ${found.navLeft}–${found.navRight})`);
  });
}

test("treffer.html at 760 px: the fade follows when the language widens the row", { skip: SKIP }, () => {
  const found = measure("treffer.html", 760, `
    ${fs.readFileSync(path.join(SEITEN, "tab-row.js"), "utf8")}
    const nav = document.getElementById("reiter");
    const put = (words) => { for (const tab of nav.querySelectorAll(".tabs__tab")) tab.firstChild.textContent = words[tab.dataset.reiter] + (tab.querySelector(".num") ? " " : ""); };
    put(${JSON.stringify(tabWords("de"))});
    await document.fonts.ready;
    TabRow.watch(nav);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const before = nav.dataset.more || "";
    put(${JSON.stringify(tabWords("fr"))});
    for (const number of nav.querySelectorAll(".num")) number.textContent = "1288";
    await new Promise((resolve) => setTimeout(resolve, 100));
    report({ before, after: nav.dataset.more || "" });`);
  assert.equal(found.before, "", "German fits at 760 px");
  assert.equal(found.after, "end", "French with counts runs past the end, and the fade says so without a scroll");
});

for (const language of LANGUAGES) {
  test(`firmen.html in ${language} at 380 px: counts that arrive later keep Firmen in view, the row at its end`, { skip: SKIP }, () => {
    const found = measure("firmen.html", 380, `
      ${fs.readFileSync(path.join(SEITEN, "tab-row.js"), "utf8")}
      const words = ${JSON.stringify(tabWords(language))};
      const nav = document.getElementById("reiter");
      for (const tab of nav.querySelectorAll(".tabs__tab")) tab.firstChild.textContent = words[tab.dataset.reiter] + (tab.querySelector(".num") ? " " : "");
      await document.fonts.ready;
      TabRow.watch(nav);
      TabRow.showActive(nav);
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const number of nav.querySelectorAll(".num")) number.textContent = "1288";
      await new Promise((resolve) => setTimeout(resolve, 100));
      const tab = nav.querySelector('[data-reiter="firmen"]').getBoundingClientRect(); const n = nav.getBoundingClientRect();
      report({ left: tab.left, right: tab.right, navLeft: n.left, navRight: n.right, more: nav.dataset.more || "" });`);
    assert.ok(found.right <= found.navRight - FOCUS_RING_PX + SUB_PIXEL, `Firmen stays in view (${found.right} in ${found.navLeft}–${found.navRight})`);
    assert.equal(found.more, "start", "the row stays at its end");
  });
}
