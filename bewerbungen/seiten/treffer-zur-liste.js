"use strict";
// #586: «↑ Zur Liste» at the top of the Stellen detail (UI/UX ruling of 11.12.2026). It shows only while the detail sits
// under the list, so a keyboard user gets back to the chosen row without going back through the whole detail. Hidden
// with the hidden attribute otherwise, so it leaves the tab order and the screen-reader tree. treffer.js places it.
(global => {
  const CHOSEN_ROW = 'button.hit[aria-current="true"]';
  // Sub-pixel rounding: side by side, the two tops may differ by a fraction
  const SAME_TOP_PX = 1;

  /**
   * The line before the detail's heading, hidden until `place` measured it.
   * @param {{ el: Function, label: string, onClick: () => void }} options
   * @returns {Element}
   */
  function line({ el, label, onClick }) {
    const button = el("button", { type: "button", class: "link search__to-list", "data-zur-liste": "" },
      el("span", { "aria-hidden": "true" }, "↑"), el("span", {}, label));
    button.addEventListener("click", onClick);
    const row = el("div", { class: "search__to-list-line" }, button);
    row.hidden = true;
    return row;
  }

  /** Stacked: the detail's top is below the top of the list's column (top against top, not the list's bottom). */
  const stacked = (column, detail) => detail.getBoundingClientRect().top > column.getBoundingClientRect().top + SAME_TOP_PX;

  /** Shows the line while the detail sits under the list; a detail that is not on the page has none to show. */
  function place(row, column, detail) {
    if (!row || !column) return;
    row.hidden = detail.hidden || !stacked(column, detail);
  }

  const reachable = node => Boolean(node) && node.isConnected !== false && !node.closest("[hidden]");

  /**
   * The row to go back to: the chosen one if the person can reach it; otherwise `open()` may show it (the collapsed
   * part of the list) and says whether it did; failing that the first reachable row. Never a hidden element.
   * @param {Element} list
   * @param {() => boolean} open
   * @returns {Element | null}
   */
  function target(list, open) {
    const chosen = list.querySelector(CHOSEN_ROW);
    if (reachable(chosen)) return chosen;
    if (open()) {
      const shown = list.querySelector(CHOSEN_ROW);
      if (reachable(shown)) return shown;
    }
    return [...list.querySelectorAll("button.hit")].find(reachable) || null;
  }

  const api = { line, stacked, place, target };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.TrefferZurListe = api;
})(typeof window !== "undefined" ? window : globalThis);
