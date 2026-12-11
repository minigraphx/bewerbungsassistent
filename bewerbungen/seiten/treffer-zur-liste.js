"use strict";
// #586: «↑ Zur Liste» at the top of the Stellen detail (UI/UX ruling of 11.12.2026). It shows only while the detail sits
// under the list, so a keyboard user gets back to the chosen row without going back through the whole detail. Shown and
// hidden by the one stacked rule in stil.css (#600, display: none otherwise, so it leaves the tab order and the
// screen-reader tree); treffer.js puts it first in the detail.
(global => {
  const CHOSEN_ROW = 'button.hit[aria-current="true"]';
  // Set on the detail by the @container rule in stil.css while list and detail stack (#600)
  const STACKED_PROPERTY = "--search-stacked";

  /**
   * The line before the detail's heading.
   * @param {{ el: Function, label: string, onClick: () => void }} options
   * @returns {Element}
   */
  function line({ el, label, onClick }) {
    const button = el("button", { type: "button", class: "link search__to-list", "data-zur-liste": "" },
      el("span", { "aria-hidden": "true" }, "↑"), el("span", {}, label));
    button.addEventListener("click", onClick);
    return el("div", { class: "search__to-list-line" }, button);
  }

  /**
   * Whether the detail sits under the list, read from the same rule that styles it (#600), never measured.
   * @param {Element} detail
   * @param {(node: Element) => CSSStyleDeclaration} computed getComputedStyle of the page
   */
  const stacked = (detail, computed) => computed(detail).getPropertyValue(STACKED_PROPERTY).trim() === "1";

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

  const api = { line, stacked, target };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.TrefferZurListe = api;
})(typeof window !== "undefined" ? window : globalThis);
