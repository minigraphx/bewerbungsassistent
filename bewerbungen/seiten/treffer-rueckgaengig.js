"use strict";
// #588, G152: the text action «Rückgängig» in the line after a decision on Stellen (#573). It lasts as long as the
// line, with no timer. While the route runs it stays in place with aria-disabled, so focus never drops to the body, and
// a second click does nothing. What the page does with the outcome is up to treffer.js.
(global => {
  const ROUTE = "/api/suche/entscheid/rueckgaengig";
  const CONFLICT = 409;

  /**
   * @param {{ token: string, label: string, el: Function, send: Function, on: {
   *   restored: (hit: object, removed: boolean) => void, changed: (button: Element) => void,
   *   tooLate: (message: string, button: Element) => void, failed: (message: string, button: Element) => void } }} options
   * @returns {Element} the button.link for the line
   */
  function button({ token, label, el, send, on }) {
    const knopf = el("button", { type: "button", class: "link text-action", "data-entscheid-rueckgaengig": "" }, label);
    knopf.addEventListener("click", async () => {
      if (knopf.getAttribute("aria-disabled") === "true") return;
      knopf.setAttribute("aria-disabled", "true");
      let answer;
      try {
        answer = await send(ROUTE, { token });
      } catch (error) {
        knopf.removeAttribute("aria-disabled");
        if (error.status === CONFLICT) on.tooLate(error.message, knopf);
        else on.failed(error.message, knopf);
        return;
      }
      if (answer.geaendert) on.changed(knopf);
      else on.restored(answer.treffer, answer.bewerbung_entfernt === true);
    });
    return knopf;
  }

  const api = { button, ROUTE };
  if (typeof module !== "undefined") module.exports = api;
  else global.TrefferRueckgaengig = api;
})(typeof window !== "undefined" ? window : globalThis);
