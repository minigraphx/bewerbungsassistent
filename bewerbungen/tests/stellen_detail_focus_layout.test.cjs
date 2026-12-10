// Where list and detail of Stellen stack (≤900 px), choosing a hit scrolls the page to the detail and focuses its heading
// (#572, WCAG 2.4.11): the scroll stops with room above the heading, so its whole focus ring is on screen, even when the
// page below is long enough to bring the detail to the very top. Laid out by a real browser with invented text.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");

const WIDTHS = [380, 900];
const SUB_PIXEL = 0.5;
// longer than the window, so nothing below stops the scroll short of the detail's top
const ROOM_BELOW_PX = 4000;

// Runs in the page: a detail as treffer.js draws it, then what the click on a row does at this width.
const script = `
  document.getElementById("ergebnisse").hidden = false;  // as treffer.js shows it once there are hits
  const detail = document.getElementById("detail");
  detail.append(el("div", { class: "search__detail-head" }, el("h2", { id: "detail-titel", tabindex: "-1" }, "Data Engineer Cloud"),
    el("p", {}, "Muster Logistik AG, Bern")));
  detail.after(el("div", { style: "height: ${ROOM_BELOW_PX}px" }));
  await document.fonts.ready;
  detail.scrollIntoView({ behavior: "auto", block: "start" });
  const title = document.getElementById("detail-titel");
  title.focus({ preventScroll: true });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const style = getComputedStyle(title);
  report({ scrollY: window.scrollY, top: title.getBoundingClientRect().top, focused: document.activeElement === title,
    ring: parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset), ringStyle: style.outlineStyle });`;

for (const width of WIDTHS) {
  test(`Stellen at ${width} px: after the scroll to the detail, the heading's whole focus ring is on screen`, { skip: SKIP }, () => {
    const found = measure("treffer.html", width, script);
    assert.ok(found.focused, "the heading has focus");
    assert.ok(found.scrollY > 0, "the page scrolled to the detail");
    assert.notEqual(found.ringStyle, "none", "the heading keeps the focus ring of the app");
    assert.ok(found.ring > 0, "the ring has a size");
    assert.ok(found.top - found.ring >= -SUB_PIXEL, `the ring's top edge is on screen (heading at ${found.top} px, ring ${found.ring} px)`);
  });
}
