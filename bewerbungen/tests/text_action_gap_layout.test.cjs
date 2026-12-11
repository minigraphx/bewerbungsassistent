// A text action after the words of a line stands a visible gap of var(--space-3) away from them and from the action
// before it (#588, UI/UX build review of 11.12.2026): the #573 line on Stellen («Bewerbung öffnen», «Rückgängig») and
// the #516 line on Bewerbungen («Rückgängig»). The plain space stays in the DOM for screen readers and copying. Measured
// with the pages' own styles in a real Chrome at 380 and 1280 px; the lines are built as the scripts build them,
// with invented words.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");

const WIDTHS = [380, 1280];
const SPACE_3_PX = 12;
const SUB_PIXEL = 0.5;

// Builds the line in `parent`, waits for the fonts, then reports for each action the gap to what stands before it on
// its line, and whether both share that line
const script = (build) => `
  ${build}
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const words = (line.querySelector(".status__text") || line).firstChild;
  // the last visible character of the words: a trailing space has no box of its own
  const end = words.nodeValue.trimEnd().length;
  const range = document.createRange();
  range.setStart(words, end - 1);
  range.setEnd(words, end);
  const rects = (node) => [...(node.nodeType === 3 ? range.getClientRects() : node.getClientRects())];
  const actions = [...line.querySelectorAll("a, button")];
  const gaps = actions.map((action, at) => {
    const before = at === 0 ? rects(words).at(-1) : actions[at - 1].getClientRects()[0];
    const own = action.getClientRects()[0];
    return { name: action.textContent, gap: own.left - before.right, sameLine: Math.abs(own.top - before.top) < 4,
             spaceBefore: action.previousSibling?.nodeType === 3 && /\\s$/.test(action.previousSibling.nodeValue) };
  });
  report({ gaps, overflow: document.documentElement.scrollWidth > innerWidth });
`;

const STELLEN = `
  const detail = document.getElementById("detail");
  for (let node = detail; node; node = node.parentElement) node.hidden = false;  // as the script shows the results
  const line = el("p", { class: "status-line search__decision-line", role: "status", "data-level": "success" });
  const open = el("a", { href: "/bewerbung?id=erfunden", class: "text-action" }, "Bewerbung öffnen");
  const undo = el("button", { type: "button", class: "link text-action" }, "Rückgängig");
  line.append(el("span", { class: "status__text" }, "Gemerkt. ", open, " ", undo));
  detail.prepend(line);`;

const BEWERBUNGEN = `
  const body = document.getElementById("liste");
  const line = el("p", { role: "status", class: "row-gone__text", tabindex: "-1" }, "«Analyst, Erfunden AG» ist gelöscht.", " ",
    el("button", { type: "button", class: "link text-action" }, "Rückgängig"));
  body.append(el("tr", { class: "row-gone" }, el("td", { colspan: "9" }, line)));`;

const PAGES = [["treffer.html", STELLEN, ["Bewerbung öffnen", "Rückgängig"]], ["bewerbungen.html", BEWERBUNGEN, ["Rückgängig"]]];

// A label never splits over two lines (UI/UX build review, SHOULD): «Bewerbung öffnen» after the refusal of #588, with
// the sentence one short word longer each time, so in one of the lines the label meets the end of a line
const SPLIT = `
  const detail = document.getElementById("detail");
  for (let node = detail; node; node = node.parentElement) node.hidden = false;
  const lines = [];
  for (let more = 0; more < 16; more += 1) {
    const line = el("p", { class: "status-line search__decision-line", role: "status", "data-level": "warning" });
    line.append(el("span", { class: "status__text" },
      "Die Bewerbung hat sich inzwischen geändert und bleibt darum unter Bewerbungen." + " ab".repeat(more) + " ",
      el("a", { href: "/bewerbung?id=erfunden", class: "text-action" }, "Bewerbung öffnen")));
    detail.prepend(line);
    lines.push(line);
  }
  await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const lineHeight = parseFloat(getComputedStyle(lines[0]).lineHeight);
  report(lines.map((line) => {
    const boxes = [...line.querySelector(".text-action").getClientRects()];
    return { boxes: boxes.length, tops: new Set(boxes.map((box) => Math.round(box.top / lineHeight))).size };
  }));
`;

for (const width of WIDTHS) {
  test(`treffer.html at ${width} px: a text action's label never splits over two lines`, { skip: SKIP }, () => {
    const labels = measure("treffer.html", width, SPLIT);
    labels.forEach((label, more) => assert.equal(label.tops, 1, `«Bewerbung öffnen» on one line, ${more} words more`));
  });
}

for (const [page, build, names] of PAGES) {
  for (const width of WIDTHS) {
    test(`${page} at ${width} px: each text action stands at least var(--space-3) from what comes before it`, { skip: SKIP }, () => {
      const { gaps } = measure(page, width, script(build));
      assert.deepEqual(gaps.map((one) => one.name), names);
      for (const one of gaps) {
        assert.ok(one.sameLine, `«${one.name}» shares its line with what comes before it, so the gap is measured`);
        assert.ok(one.spaceBefore, `the plain space before «${one.name}» stays in the DOM`);
        assert.ok(one.gap >= SPACE_3_PX - SUB_PIXEL, `«${one.name}» stands ${one.gap.toFixed(1)} px away, at least ${SPACE_3_PX}`);
      }
    });
  }
}
