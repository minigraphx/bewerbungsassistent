// The lists of Bewerbungen and Firmen fit their frame in every language (#544, UI/UX review of #515, C1; ruling of
// 9.12.2026, options A and C): headers wrap between words and sit on the bottom, and when the table does not fit its
// frame, or the frame is at most 760 px, the rows become cards with the headers as a visible row of sort buttons above
// them. At the default window width, at widths where the table was wider than its frame, and at 320 CSS px (WCAG
// 1.4.10 Reflow, 400 % zoom), no header or cell is cut off and the page never scrolls sideways. The switch keeps the
// focus on the same node. Laid out by a real browser (tests/list_page.cjs), invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure, measureWidths } = require("./list_page.cjs");
const { COLUMN_CAP_PX } = require("../seiten/table-cards.js");

const SUB_PIXEL = 0.5;
const CARDS = "table-wrap--cards";
// Window widths: the default; two whose frame (the window less the sidebar) lay between the 760 px card breakpoint and
// the table's width in fr before #544; 900 px, where wide cards lay their fields in columns (#575); and 1280 px at
// 400 % zoom
const WIDTHS = [1280, 1180, 1100, 900, 320];
const NARROWEST = 320;
// A window whose frame is about 880 px, between the 760 px card breakpoint and the table's width with these rows
const FRAME_880 = 1160;
const LANGUAGES = ["de", "fr", "en"];
// The labels of the header row above the cards (UI/UX review of the build, S2)
const SELECT_ALL = { de: "Alle auswählen", fr: "Tout sélectionner", en: "Select all" };
const SORT_BY = { de: "Sortieren nach", fr: "Trier par", en: "Sort by" };
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const LONG_NAME = "Beispielhafte Infrastrukturplanungsgesellschaftsverwaltungs AG";
const LONG_MAIL = "bewerbungen.infrastrukturplanung@beispielhafte-gesellschaft.example";

// Invented rows with every column filled, as a list in use has them: changed dates, a deadline, a long title
const APPLICATIONS = [
  { id: "planung", firma: "Beispiel Energie AG", stelle: "Projektleiter:in Netzplanung und Digitalisierung", ort: "Bern",
    status: "Beworben", passung: 4.5, beworben_am: "2026-11-28", eingetragen_am: "2026-11-27", frist: "2026-12-05",
    stand_geaendert_am: "2026-11-28" },
  { id: "planung-2", firma: "Beispiel Energie AG", stelle: "Netzplaner:in", ort: "Bern", status: "Bewerben", passung: 4.5,
    eingetragen_am: "2026-12-06", stand_geaendert_am: "2026-12-07" },
  { id: "daten", firma: "Fiktiv Versicherungsgesellschaft AG", stelle: "Data Analyst", ort: "Zürich", status: "Gemerkt",
    passung: 4, eingetragen_am: "2026-12-01" },
  { id: "gespraech", firma: "Muster Logistik GmbH", stelle: "Business Analyst", ort: "Olten", status: "Gespräch", passung: 5,
    beworben_am: "2026-11-10", gespraech_am: "2026-12-15", eingetragen_am: "2026-11-08", stand_geaendert_am: "2026-12-02" },
  { id: "absage", firma: "Muster Bank AG", stelle: "Business Analyst", ort: "Bern", status: "Absage", passung: 3.5,
    beworben_am: "2026-11-16", absage_am: "2026-11-22", eingetragen_am: "2026-11-11", rav_eingetragen_am: "2026-11-17",
    stand_geaendert_am: "2026-11-22" },
];
const company = (name, kununu, ort = "Bern") => ({ schluessel: name.toLowerCase().replace(/\W+/g, "-"), name, ort,
  treffer: [{ id: `jobs-ch-${name.length}` }], bewerbungen: [], kununu, suche: `https://www.kununu.com/ch/search?q=${encodeURIComponent(name)}` });
const found = (wert, bewertungen) => ({ zustand: "gefunden", wert, bewertungen, geprueft_am: "2026-11-05" });
const COMPANIES = [
  company("Beispiel Energie AG", found(3.8, 214)),
  company("Probe Handel AG", null),
  company("Fiktiv Versicherungsgesellschaft AG", found(4.6, 7)),
  company("Muster Logistik GmbH", { zustand: "nicht_gefunden" }, "Olten"),
];

// One more row with an unbreakable company name and an application entered by hand with an address as its title
const LONG_APPLICATION = { id: "von-hand", firma: LONG_NAME, stelle: LONG_MAIL, ort: "Bern", status: "Bewerben",
  eingetragen_am: "2026-12-08" };
const LONG_COMPANY = company(LONG_NAME, null, LONG_MAIL);

const bewerbungen = (applications) => ({ page: "bewerbungen.html", hash: "#alle", rows: applications.length,
  answers: { "/api/bewerbungen": { bewerbungen: applications, status: STAGES }, "/api/rav/auswahl": { sichtbar: false, bewerbungen: [] },
    "*": { bewerbungen: [] } } });
const firmen = (companies) => ({ page: "firmen.html", rows: companies.length,
  answers: { "/api/firmen": { firmen: companies, heute: "2026-12-09" }, "/api/suche/liste": { treffer: [] }, "*": {} } });
const PAGES = { Bewerbungen: bewerbungen(APPLICATIONS), Firmen: firmen(COMPANIES) };
const LONG_PAGES = { Bewerbungen: bewerbungen([...APPLICATIONS, LONG_APPLICATION]), Firmen: firmen([...COMPANIES, LONG_COMPANY]) };

// Every width of one list in one language comes from one browser start, measured once for all tests that ask (#544)
const measuredLists = new Map();
function layoutsOf(setup, language, widths) {
  const key = JSON.stringify([setup.answers, language, widths]);
  if (!measuredLists.has(key)) {
    measuredLists.set(key, measureWidths({ ...setup, language, widths, script: LAYOUT(setup.rows) }));
  }
  return measuredLists.get(key);
}
const layoutAt = (setup, language, width, widths) => layoutsOf(setup, language, widths)[widths.indexOf(width)];

// The page's list once drawn: `rows` rows, the fonts loaded. Waits are timers: animation frames do not reliably run
// in headless Chrome under a virtual time budget, a resize observer's callbacks do.
const drawn = (rows) => `
  const until = async (check) => { for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); };
  const pause = () => new Promise((r) => setTimeout(r, 50));
  await until(() => document.querySelectorAll("#tabelle tbody tr").length >= ${rows});
  await document.fonts.ready;
  await pause();
  const wrap = document.getElementById("tabelle");`;

// Every header and cell the person sees, against the table's frame and against its own box; in each header whether
// a word is split over two lines and where its label ends
const LAYOUT = (rows) => `
(async () => {${drawn(rows)}
  const frame = wrap.getBoundingClientRect();
  const shown = (node) => { const b = node.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
  const part = (node) => { const b = node.getBoundingClientRect();
    return { text: (node.textContent.trim() || node.getAttribute("data-label") || node.className).slice(0, 40),
      left: b.left, right: b.right, scroll: node.scrollWidth, client: node.clientWidth }; };
  const splitWords = (node) => {
    const split = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      for (const found of text.nodeValue.matchAll(/\\S+/g)) {
        const range = document.createRange();
        range.setStart(text, found.index);
        range.setEnd(text, found.index + found[0].length);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (lines.size > 1) split.push(found[0]);
      }
    }
    return split;
  };
  const sorts = [...wrap.querySelectorAll("thead .table__sort, thead input")];
  const box = wrap.querySelector("thead input");
  const label = (node) => node && { text: node.textContent.trim(), shown: shown(node), left: node.getBoundingClientRect().left,
    right: node.getBoundingClientRect().right };
  report({ fonts: document.fonts.check("16px 'DM Sans'"), viewport: innerWidth, pageWidth: document.documentElement.scrollWidth,
    frameLeft: frame.left, frameRight: frame.right, rows: wrap.querySelectorAll("tbody tr").length,
    layout: wrap.getAttribute("data-layout"), visibility: getComputedStyle(wrap).visibility, cards: wrap.classList.contains("${CARDS}"),
    headers: [...wrap.querySelectorAll("thead th")].filter(shown).map(part),
    labelBottoms: [...wrap.querySelectorAll("thead .table__sort")].filter(shown).map((b) => b.getBoundingClientRect().bottom),
    splitWords: [...wrap.querySelectorAll("thead .table__sort")].flatMap(splitWords),
    controls: sorts.map((node) => ({ ...part(node), shown: shown(node), clipped: getComputedStyle(node.closest("thead")).clip !== "auto" })),
    cells: [...wrap.querySelectorAll("tbody td")].filter(shown).map(part),
    grades: [...wrap.querySelectorAll("tbody .grade-meter")].filter(shown).map((meter) => {
      const value = meter.querySelector(".grade-meter__value").getBoundingClientRect();
      const bar = meter.querySelector(".grade-meter__bar").getBoundingClientRect();
      return { value: [value.top, value.bottom], bar: [bar.top, bar.bottom] };
    }),
    pickLabel: label(wrap.querySelector("thead .table__pick .table__head-label")),
    sortLabel: label(wrap.querySelector("thead .table__head-label--sort")),
    box: box && { right: box.getBoundingClientRect().right, name: (box.getAttribute("aria-labelledby") || "").split(" ")
      .map((id) => document.getElementById(id)?.textContent.trim()).join(" ") || box.getAttribute("aria-label") },
    firstSort: wrap.querySelector("thead .table__sort").getBoundingClientRect().left });
})();`;

// Headless Chrome under a virtual time budget delivers a resize observer's first observation but no later ones, so
// the test keeps the page's observers and calls them after a resize, as the browser does after layout
const RECORDED_OBSERVERS = `
window.observed = [];
window.ResizeObserver = class {
  constructor(callback) { this.callback = callback; window.observed.push(this); }
  observe(target) { this.target = target; }
  disconnect() {}
};
window.resized = () => { for (const o of window.observed) o.callback([{ target: o.target }], o); };`;

// The table squeezed below its width by the frame and widened again: the same node keeps the focus both ways
const FOCUS = (rows) => `
(async () => {${drawn(rows)}
  const sort = wrap.querySelector("thead .table__sort");
  sort.focus();
  const before = wrap.classList.contains("${CARDS}");
  wrap.style.maxWidth = "520px";
  resized();
  const squeezed = { cards: wrap.classList.contains("${CARDS}"), kept: document.activeElement === sort };
  const inRow = wrap.querySelector("tbody a, tbody button");
  inRow.focus();
  wrap.style.maxWidth = "";
  resized();
  report({ before, squeezed, widened: { cards: wrap.classList.contains("${CARDS}"), kept: document.activeElement === inRow } });
})();`;

// The first row ticked in card mode: the row shows it as one area
const TICKED = `
(async () => {${drawn(APPLICATIONS.length)}
  const box = wrap.querySelector("tbody input[type=checkbox]");
  box.click();
  await pause();
  const row = box.closest("tr");
  report({ cards: wrap.classList.contains("${CARDS}"), background: getComputedStyle(row).backgroundColor,
    plain: getComputedStyle(wrap.querySelector("tbody tr:not([data-selected])")).backgroundColor });
})();`;

// Without a ResizeObserver the script fails early: the list is still shown, never left hidden
const NO_OBSERVER = "window.ResizeObserver = undefined;";

function assertNotCut(measured, parts, what) {
  for (const item of parts) {
    assert.ok(item.left >= measured.frameLeft - SUB_PIXEL && item.right <= measured.frameRight + SUB_PIXEL,
      `${what} «${item.text}» lies inside the table's frame (${item.left}–${item.right}, frame ${measured.frameLeft}–${measured.frameRight})`);
    assert.ok(item.scroll <= item.client + 1, `${what} «${item.text}» shows all of its content (${item.scroll} > ${item.client} px)`);
  }
}

/** The list as measured by LAYOUT: drawn, shown, nothing cut off or overflowing, headers as the ruling wants them. */
function assertFits(measured, rows) {
  assert.ok(measured.fonts, "DM Sans is loaded, as in the app");
  assert.equal(measured.rows, rows, "every invented row is in the list");
  assert.ok(measured.pageWidth <= measured.viewport,
    `the page is no wider than the window (${measured.pageWidth} > ${measured.viewport} px)`);
  assert.ok(measured.cells.length > 0, "the list shows its cells");
  assertNotCut(measured, measured.headers, "the header");
  assertNotCut(measured, measured.cells, "the cell");
  assert.deepEqual(measured.splitWords, [], "a header label breaks only between words");
  assert.ok(measured.layout, "the script has decided the layout and marked the frame");
  assert.equal(measured.visibility, "visible", "the list is shown");
  if (measured.cards) {
    for (const control of measured.controls) {
      assert.ok(control.shown && !control.clipped, `«${control.text}» is shown above the cards, not clipped away while it takes the focus`);
    }
    assertNotCut(measured, measured.controls, "the control above the cards");
  } else {
    const bottoms = measured.labelBottoms;
    assert.ok(Math.max(...bottoms) - Math.min(...bottoms) <= 1, `the header labels end on one line at the bottom (${bottoms.join(", ")})`);
  }
}

/** The grade's number and its bars stand on one line in every row (S1). */
function assertGradesTogether(measured) {
  for (const { value, bar } of measured.grades) {
    assert.ok(bar[0] < value[1] && bar[1] > value[0], `the bars stand beside the number, not below it (${value} / ${bar})`);
  }
}

/** Above the cards the row says what its controls do; in a table the labels are not shown (S2). */
function assertHeaderLabels(measured, language) {
  if (measured.box) assert.equal(measured.box.name, SELECT_ALL[language], "the select-all box is named as its visible label says");
  if (!measured.cards) {
    assert.ok(!measured.pickLabel?.shown && !measured.sortLabel.shown, "a table shows no labels in its header row");
    return;
  }
  if (measured.box) {
    assert.equal(measured.pickLabel.text, SELECT_ALL[language]);
    assert.ok(measured.pickLabel.shown && measured.pickLabel.left >= measured.box.right, "«select all» shows right of the box");
  }
  assert.equal(measured.sortLabel.text, SORT_BY[language]);
  assert.ok(measured.sortLabel.shown && measured.sortLabel.right <= measured.firstSort, "«sort by» shows before the sort buttons");
}

for (const [name, setup] of Object.entries(PAGES)) {
  const layoutOf = (language, width) => layoutAt(setup, language, width, WIDTHS);

  for (const language of LANGUAGES) {
    for (const width of WIDTHS) {
      test(`${name}, ${language} at ${width} px: no header or cell is cut off and the page does not scroll sideways`, { skip: SKIP }, () => {
        const measured = layoutOf(language, width);
        assertFits(measured, setup.rows);
        assertGradesTogether(measured);
        assertHeaderLabels(measured, language);
      });
    }
  }

  for (const language of LANGUAGES) {
    for (const width of [1280, NARROWEST]) {
      test(`${name}, ${language} at ${width} px with an unbreakable name and an address: nothing overflows`, { skip: SKIP }, () => {
        const long = LONG_PAGES[name];
        const measured = layoutAt(long, language, width, [1280, NARROWEST]);
        assertFits(measured, long.rows);
        // one long word wraps inside its cell instead of turning every row into a card (review of the build, M1)
        if (width === 1280) assert.equal(measured.cards, false, "a table at 1280 px despite the long name and address");
      });
    }
  }
  test(`${name} at ${NARROWEST} px: the rows are cards in every language`, { skip: SKIP }, () => {
    for (const language of LANGUAGES) assert.ok(layoutOf(language, NARROWEST).cards, `cards in ${language}`);
  });

  test(`${name} at 1280 px: the rows stay a table in every language`, { skip: SKIP }, () => {
    for (const language of LANGUAGES) assert.equal(layoutOf(language, 1280).cards, false, `a table in ${language}`);
  });

  test(`${name}: the focus stays on the same node when the table becomes cards and back`, { skip: SKIP }, () => {
    const measured = measure({ ...setup, language: "fr", width: 1280, before: RECORDED_OBSERVERS, script: FOCUS(setup.rows) });
    assert.equal(measured.before, false, "a table at first");
    assert.deepEqual(measured.squeezed, { cards: true, kept: true }, "cards in the narrow frame, the sort button keeps the focus");
    assert.deepEqual(measured.widened, { cards: false, kept: true }, "a table again, the link or button in the row keeps the focus");
  });

  test(`${name}: the list is shown even when the layout script fails before it decides`, { skip: SKIP }, () => {
    const measured = measure({ ...setup, language: "de", width: 1280, before: NO_OBSERVER, script: LAYOUT(setup.rows) });
    assert.ok(measured.layout, "the frame is marked as decided");
    assert.equal(measured.visibility, "visible", "the list is not left hidden");
  });
}

test("Bewerbungen at a frame of about 880 px: a table while whole words fit, cards when one does not leave room",
  { skip: SKIP }, () => {
  // «Versicherungsgesellschaft» keeps its column wide enough that the table no longer fits; a shorter firm lets it fit
  const shortWords = APPLICATIONS.map((b) => (b.id === "daten" ? { ...b, firma: "Fiktiv Versicherung AG" } : b));
  for (const language of LANGUAGES) {
    const wide = layoutAt(PAGES.Bewerbungen, language, FRAME_880, [FRAME_880]);
    const fits = bewerbungen(shortWords);
    const narrow = layoutAt(fits, language, FRAME_880, [FRAME_880]);
    assert.equal(wide.cards, true, `cards in ${language}`);
    assert.equal(narrow.cards, false, `a table in ${language}`);
    assertFits(wide, APPLICATIONS.length);
    assertFits(narrow, fits.rows);
  }
});

// The title column with one word in it, measured as table-cards.js does, and whether the list is cards in a frame of
// each width: just under and over what the table needs with the word counted whole, and with it counted as the cap
const AROUND_THE_CAP = `
(async () => {${drawn(APPLICATIONS.length + 1)}
  wrap.classList.remove("${CARDS}");
  wrap.classList.add("table-wrap--measuring");
  const table = wrap.querySelector("table").getBoundingClientRect().width;
  const column = wrap.querySelector("thead th:nth-child(2)").getBoundingClientRect().width;
  wrap.classList.remove("table-wrap--measuring");
  const cardsAt = (width) => {
    wrap.style.width = width + "px";
    wrap.style.width = (2 * width - wrap.clientWidth) + "px";
    resized();
    return wrap.classList.contains("${CARDS}");
  };
  const capped = table - Math.max(0, column - ${COLUMN_CAP_PX});
  report({ column, whole: [cardsAt(table - 5), cardsAt(table + 5)], capped: [cardsAt(capped - 5), cardsAt(capped + 5)] });
})();`;
const WORD_UNDER_CAP = "Netzinfrastrukturplanungsleiterin";
const WORD_OVER_CAP = "Netzinfrastrukturplanungsleitungen";
const aroundTheCap = (word) => measure({ ...bewerbungen([...APPLICATIONS, { id: "wort", firma: "Muster AG", stelle: word, ort: "Bern",
  status: "Gemerkt", eingetragen_am: "2026-12-08" }]), language: "de", width: 1280, before: RECORDED_OBSERVERS, script: AROUND_THE_CAP });

test(`Bewerbungen: a word just under the ${COLUMN_CAP_PX} px cap counts whole, one just over it counts as the cap`, { skip: SKIP }, () => {
  const under = aroundTheCap(WORD_UNDER_CAP);
  assert.ok(under.column > COLUMN_CAP_PX - 15 && under.column < COLUMN_CAP_PX, `the column is just under the cap (${under.column} px)`);
  assert.deepEqual(under.whole, [true, false], "cards 5 px under the table's whole width, a table 5 px over it");
  const over = aroundTheCap(WORD_OVER_CAP);
  assert.ok(over.column > COLUMN_CAP_PX && over.column < COLUMN_CAP_PX + 15, `the column is just over the cap (${over.column} px)`);
  assert.deepEqual(over.capped, [true, false], "cards 5 px under the width with the column at the cap, a table 5 px over it");
  assert.equal(over.whole[0], false, "a table although the frame is narrower than the word kept whole would need");
});

// The cards as laid out now (#575): per card its height, the left edges of its labelled fields, the cells that are cut
// off or overlap (the «×» included), the labels that leave their value's cell, and whether its controls in Tab order
// also read in that order; then the same at the narrowest grid (a 560 px card) and with every card forced to one column
const CARD_COLUMNS = (rows) => `
(async () => {${drawn(rows)}
  const GRID_PX = 560;
  const labelled = (row) => [...row.children].filter((cell) => cell.getAttribute("data-label") && cell.getBoundingClientRect().height > 1);
  // a labelled field as its whole box, a cell without a label (pick, title, delete, actions) as its content, since the
  // full-width cells hold the corner of the «×»
  const area = (cell) => {
    if (cell.getAttribute("data-label")) return cell.getBoundingClientRect();
    const content = document.createRange();
    content.selectNodeContents(cell);
    return content.getBoundingClientRect();
  };
  const overlapping = (p, q) => p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5;
  const name = (cell) => cell.getAttribute("data-label") || cell.className || "title";
  // the label is shown as the cell's own first line, and the value lies inside the cell below it
  const holdsItsLabel = (cell) => {
    const box = cell.getBoundingClientRect();
    const value = document.createRange();
    value.selectNodeContents(cell);
    const shown = value.getBoundingClientRect();
    const label = getComputedStyle(cell, "::before");
    return label.display === "block" && label.content !== "none" && shown.top >= box.top + parseFloat(label.lineHeight) - 0.5
      && shown.bottom <= box.bottom + 0.5 && shown.left >= box.left - 0.5 && shown.right <= box.right + 0.5;
  };
  const card = (row) => {
    const boxes = [...row.children].map((cell) => [name(cell), area(cell)]).filter(([, b]) => b.width > 1 && b.height > 1);
    const controls = [...row.querySelectorAll("a[href], button, input, select")].filter((node) => !node.closest(".table__delete")
      && node.getBoundingClientRect().height > 1);
    const place = (node) => { const cell = node.closest("td").getBoundingClientRect(); const box = node.getBoundingClientRect();
      return [Math.round(cell.top), Math.round(box.top), box.left]; };
    const read = [...controls].sort((a, b) => { const p = place(a), q = place(b);
      return p[0] - q[0] || p[1] - q[1] || p[2] - q[2]; });
    return {
      height: row.getBoundingClientRect().height,
      lefts: [...new Set(labelled(row).map((cell) => Math.round(cell.getBoundingClientRect().left)))],
      overlaps: boxes.flatMap(([a, p], i) => boxes.slice(i + 1).filter(([, q]) => overlapping(p, q)).map(([b]) => a + " / " + b)),
      cut: labelled(row).filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map(name),
      loose: labelled(row).filter((cell) => !holdsItsLabel(cell)).map(name),
      readsInTabOrder: read.every((node, i) => node === controls[i]),
      tabOrder: controls.map((node) => node.tagName + ":" + (node.textContent.trim() || node.getAttribute("aria-label") || "")),
      notFull: [...row.children].filter((cell) => !cell.getAttribute("data-label") && !cell.classList.contains("table__delete")
        && cell.getBoundingClientRect().height > 1 && cell.getBoundingClientRect().width < inner(row) - 1).map(name),
    };
  };
  // the width a cell spanning the whole card has: the row less its own padding
  const inner = (row) => { const style = getComputedStyle(row);
    return row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight); };
  const cards = () => [...wrap.querySelectorAll("tbody tr")].map(card);
  const grid = cards();
  const frame = wrap.clientWidth;
  wrap.style.width = GRID_PX + "px";
  wrap.style.width = (2 * GRID_PX - wrap.clientWidth) + "px";
  const narrowest = cards();
  wrap.style.width = "";
  const single = document.createElement("style");
  single.textContent = ".table-wrap--cards .table tbody tr { display: block !important; }";
  document.head.append(single);
  const singleCards = cards();
  single.remove();
  // the delete question replaces the cells after the title with one cell spanning the row (colspan)
  let asked = null;
  const remove = wrap.querySelector("tbody .row-delete");
  if (remove) {
    remove.click();
    await pause();
    const question = wrap.querySelector("tbody td.row-ask");
    asked = question && { ...card(question.closest("tr")), spans: question.hasAttribute("colspan") };
  }
  report({ cards: wrap.classList.contains("${CARDS}"), frame, grid, narrowest, single: singleCards, asked });
})();`;
// Columns of labelled fields in a wide card (UI/UX ruling of 10.12.2026), and the share of its one-column height a card
// may keep in them (UI/UX review of #544, C1)
const GRID_COLUMNS = { Bewerbungen: 2, Firmen: 3 };
const MAX_SHARE = { Bewerbungen: 0.75, Firmen: 0.8 };
const GRID_PX = 560;
const CARD_WIDTHS = [900, NARROWEST];

/** Every card of `cards` with nothing cut off, nothing overlapping and each label in its value's cell. */
function assertCardsClean(cards, where) {
  cards.forEach((card, row) => {
    assert.deepEqual(card.overlaps, [], `${where}: no two cells of card ${row + 1} share any area, the «×» included`);
    assert.deepEqual(card.cut, [], `${where}: no field of card ${row + 1} is cut off`);
    assert.deepEqual(card.loose, [], `${where}: every label of card ${row + 1} stands in its value's cell`);
    assert.deepEqual(card.notFull, [], `${where}: the cells of card ${row + 1} without a label span the whole card`);
  });
}

/** The columns of labelled fields: `count` of them, at the same places in every card, with or without «×». */
function assertColumns(cards, count, where) {
  const lefts = [...new Set(cards.flatMap((card) => card.lefts))].sort((a, b) => a - b);
  assert.equal(lefts.length, count, `${where}: the fields stand in ${count} column(s) that line up across the cards (${lefts})`);
}

for (const [name, setup] of Object.entries(PAGES)) {
  for (const language of LANGUAGES) {
    test(`${name}, ${language}: wide cards lay their fields side by side and are clearly lower, narrow ones keep one column`,
      { skip: SKIP }, () => {
      const [wide, narrow] = measureWidths({ ...setup, language, widths: CARD_WIDTHS, script: CARD_COLUMNS(setup.rows) });
      assert.ok(wide.cards && wide.frame > GRID_PX, `cards in a frame wider than ${GRID_PX} px at 900 px (${wide.frame} px)`);
      for (const [where, cards] of [["at 900 px", wide.grid], [`in a ${GRID_PX} px card`, wide.narrowest]]) {
        assertColumns(cards, GRID_COLUMNS[name], where);
        assertCardsClean(cards, where);
      }
      wide.grid.forEach((card, row) => {
        const one = wide.single[row];
        assert.ok(card.height / one.height <= MAX_SHARE[name], `card ${row + 1} is at most ${MAX_SHARE[name]} of its one-column `
          + `height (${card.height} of ${one.height} px)`);
        assert.deepEqual(card.tabOrder, one.tabOrder, `card ${row + 1} has the same Tab order in the grid as in one column`);
        assert.ok(card.readsInTabOrder && one.readsInTabOrder, `the controls of card ${row + 1} read in their Tab order`);
      });
      if (name === "Bewerbungen") {
        assert.ok(wide.asked?.spans, "the delete question stands in one cell spanning the row");
        assertCardsClean([wide.asked], "with the delete question at 900 px");
      }
      assert.ok(narrow.cards && narrow.frame < GRID_PX, `cards in a frame narrower than ${GRID_PX} px at ${NARROWEST} px`);
      assertColumns(narrow.grid, 1, `at ${NARROWEST} px`);
      assertCardsClean(narrow.grid, `at ${NARROWEST} px`);
    });
  }
}

test("Bewerbungen: in a wide card a long title never runs under the «×»", { skip: SKIP }, () => {
  const long = LONG_PAGES.Bewerbungen;
  const [measured] = measureWidths({ ...long, language: "de", widths: [900], script: CARD_COLUMNS(long.rows) });
  for (const [where, cards] of [["at 900 px", measured.grid], [`in a ${GRID_PX} px card`, measured.narrowest]]) {
    assertColumns(cards, GRID_COLUMNS.Bewerbungen, where);
    assertCardsClean(cards, where);
  }
});

test("Bewerbungen: a ticked row shows as one tinted card", { skip: SKIP }, () => {
  const measured = measure({ ...PAGES.Bewerbungen, language: "de", width: NARROWEST, script: TICKED });
  assert.ok(measured.cards, "cards at 320 px");
  assert.notEqual(measured.background, measured.plain, `the ticked card has its own background (${measured.background})`);
});
