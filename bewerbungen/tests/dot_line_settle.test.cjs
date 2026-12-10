// The watcher of dot-line.js settles (#554): on Bewerbungen with 300 applications, laid out by a real browser
// (tests/list_page.cjs) as cards and as a table, it hides the «·» at each line end and then reads and writes nothing more while
// nothing on the page changes, so hiding a «·» never starts another rescan. Counted are the reads of the place of a
// «·» part and the changes of its class. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measureWidths } = require("./list_page.cjs");

const ROWS = 300;
// cards, the table squeezed, the table at its width
const WIDTHS = [380, 760, 1280];
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const REPOST = [{ datum: "2026-12-04", portal: "jobs.ch", link: "https://www.jobs.ch/de/stellenangebote/detail/erfunden-1/" }];
const APPLICATIONS = Array.from({ length: ROWS }, (_, index) => ({ id: `erfunden-${index}`,
  firma: `Fiktiv Versicherungsgesellschaft Nummer ${index} AG`, stelle: `Sachbearbeiter:in ${index}`, ort: "Rapperswil-Jona",
  status: "Bewerben", passung: 4.5, eingetragen_am: "2026-12-01", stand_geaendert_am: "2026-12-02", wieder_ausgeschrieben: REPOST }));

// Ahead of the page's scripts: every read of a part's place and every change of its class is counted
const COUNTERS = `
window.__dotLine = { reads: 0, writes: 0 };
const isPart = (node) => node instanceof Element && node.classList.contains("whole-part");
for (const name of ["getBoundingClientRect", "getClientRects"]) {
  const original = Element.prototype[name];
  Element.prototype[name] = function counted() { if (isPart(this)) window.__dotLine.reads++; return original.call(this); };
}
new MutationObserver((records) => { window.__dotLine.writes += records.filter((record) => isPart(record.target)).length; })
  .observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });`;

// Once the rows are drawn and the watcher had its first rescans: what it did, then what it does in a second of quiet
const QUIET = `
(async () => {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 300 && document.querySelectorAll(".whole-part").length < ${ROWS}; i++) await pause(10);
  await document.fonts.ready;
  await pause(500);
  const settled = { ...window.__dotLine };
  window.__dotLine.reads = 0;
  window.__dotLine.writes = 0;
  await pause(1000);
  const quiet = { ...window.__dotLine };
  report({ parts: document.querySelectorAll(".whole-part").length, settled, quiet,
    lineEnds: document.querySelectorAll(".whole-part--line-end").length });
})();`;

test(`Bewerbungen with ${ROWS} applications: the «·» watcher settles and stays still at ${WIDTHS.join(", ")} px`, { skip: SKIP }, () => {
  const layouts = measureWidths({ page: "bewerbungen.html", hash: "#alle", language: "de", widths: WIDTHS, before: COUNTERS,
    script: QUIET, answers: { "/api/bewerbungen": { bewerbungen: APPLICATIONS, status: STAGES },
      "/api/rav/auswahl": { sichtbar: false, bewerbungen: [] }, "*": { bewerbungen: [] } } });
  layouts.forEach((measured, index) => {
    const at = `at ${WIDTHS[index]} px`;
    assert.ok(measured.parts >= ROWS, `${at} all ${ROWS} rows are drawn (${measured.parts} parts)`);
    assert.ok(measured.settled.reads > 0, `${at} the watcher read where the parts are`);
    assert.deepEqual(measured.quiet, { reads: 0, writes: 0 }, `${at} nothing changes, so the watcher reads and writes nothing`);
  });
  assert.ok(layouts[0].lineEnds > 0, `at ${WIDTHS[0]} px the watcher hid the «·» at the line ends of the cards`);
});
