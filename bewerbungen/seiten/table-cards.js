"use strict";
// A list table becomes cards whenever it does not fit its frame (#544, UI/UX ruling 9.12.2026, option C): when the
// frame is at most 760 px, as before, and when it is narrower than the table needs, whatever the language or the data.
// The card styles live only under .table-wrap--cards (stil.css); the switch is a class, so the focused node stays.
// The width the table needs is its narrowest layout as a table with words kept whole, measured in table mode with the
// class removed for a moment, never painted; a column counts at most 240 px, so one long word (an address, a long
// company name) breaks inside its cell instead of turning every row into a card (review of the build, M1). Measured
// right after each draw (`update`), once the fonts have loaded, and when the frame's width changes (`watch`, a
// ResizeObserver on the frame, run after layout and before paint).
// Until the first decision the frame is hidden (no data-layout); `watch` marks it first, so a failure later never
// leaves the list hidden.
(root => {
  const CARDS = "table-wrap--cards";
  const MEASURING = "table-wrap--measuring";
  const DECIDED = "data-layout";
  const CARD_FRAME_PX = 760;  // up to this frame width the rows are cards, as before #544
  const ROUNDING_PX = 0.5;
  // A column needs at most this much: one wider holds a word too long to keep whole (an address, a long firm name),
  // which then breaks inside itself instead of turning every row into a card. 240 px is wider than any column of
  // dates, grade or status, and keeps the long words of jobs and firms whole («Versicherungsgesellschaft»: 186 px).
  const COLUMN_CAP_PX = 240;
  const needed = new WeakMap();  // frame → the width its table needs, from the last measurement
  const widths = new WeakMap();  // frame → the width it was last decided for

  /** Cards when the frame is at most 760 px or narrower than the table needs; a table when it is at least as wide. */
  const cards = (frameWidth, neededWidth) => frameWidth <= CARD_FRAME_PX || frameWidth + ROUNDING_PX < neededWidth;

  /** The width the frame's table needs as a table, measured with the card class off and put back before any paint. */
  function measure(frame) {
    const table = frame.querySelector("table");
    if (!table) return 0;
    const wasCards = frame.classList.contains(CARDS);
    frame.classList.remove(CARDS);
    frame.classList.add(MEASURING);
    const columns = Array.from(table.tHead?.rows[0]?.cells || [], cell => cell.getBoundingClientRect().width);
    const beyondCap = columns.reduce((sum, width) => sum + Math.max(0, width - COLUMN_CAP_PX), 0);
    const width = table.getBoundingClientRect().width - beyondCap;
    frame.classList.remove(MEASURING);
    frame.classList.toggle(CARDS, wasCards);
    return width;
  }

  function decide(frame) {
    const width = frame.clientWidth;
    widths.set(frame, width);
    const asCards = cards(width, needed.get(frame) || 0);
    frame.classList.toggle(CARDS, asCards);
    frame.setAttribute(DECIDED, asCards ? "cards" : "table");
  }

  /** After the rows are drawn or changed: measure again and decide. */
  function update(frame) {
    if (!frame) return;
    try {
      needed.set(frame, measure(frame));
      decide(frame);
    } finally {
      if (!frame.hasAttribute(DECIDED)) frame.setAttribute(DECIDED, "table");
    }
  }

  /** Decides now and whenever the frame's width changes; the frame is marked as decided before anything can fail. */
  function watch(frame) {
    if (!frame) return;
    frame.setAttribute(DECIDED, "table");
    update(frame);
    // the app's font may arrive after the first draw and make the text wider while the frame stays as wide
    root.document.fonts?.ready.then(() => update(frame));
    new root.ResizeObserver(() => {
      if (frame.clientWidth !== widths.get(frame)) decide(frame);
    }).observe(frame);
  }

  const api = { COLUMN_CAP_PX, cards, update, watch };
  if (typeof module !== "undefined") module.exports = api;
  else root.TableCards = api;
})(typeof window !== "undefined" ? window : globalThis);
