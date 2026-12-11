"use strict";
// The lines of a page whose AI feature is switched off (G134, #599): a quiet line at the feature's spot under
// «Benutzerdefiniert», one line near the top under «Aus». Static hints, never role=status; the words come from
// ki-funktion-aus-logik.js. Each page asks `stand()` once and draws its spots from the same answer.
(() => {
  const L = window.KiFunktionAusLogik;
  let loaded = null;

  /** GET /api/ki/status once per page; null when it fails, which leaves every feature as it was. */
  function stand() {
    loaded ??= window.App.holen("/api/ki/status").catch(() => null);
    return loaded;
  }

  /** A page that already holds the status passes it on, so it is not asked twice. */
  function remember(state) {
    loaded = Promise.resolve(state);
  }

  function line({ text, link, href }, kind) {
    const { el } = window.App;
    // the plain space stays for screen readers and copying; .text-action sets the visible gap (#588)
    return el("p", { class: `field__hint ki-aus ki-aus--${kind}` }, text, " ",
      el("a", { href, class: "text-action" }, link));
  }

  /**
   * The spot of one feature: with the feature off under «Benutzerdefiniert» `slot` holds its line, otherwise it is
   * empty and hidden. Returns whether the feature is off at all (also under «Aus»), so the caller hides its buttons.
   */
  function spot(slot, state, key) {
    const shown = L.plan(state, [key]).spots.has(key);
    if (slot) {
      slot.replaceChildren(...(shown ? [line(L.spotLine(key), "spot")] : []));
      slot.hidden = !shown;
    }
    return L.allOff(state) || L.isOff(state, key);
  }

  /** The one line of a page under «Aus» naming `keys`; otherwise `slot` is empty and hidden. Returns whether it shows. */
  function page(slot, state, keys) {
    const shown = L.allOff(state);
    slot.replaceChildren(...(shown ? [line(L.pageLine(keys), "page")] : []));
    slot.hidden = !shown;
    return shown;
  }

  window.KiFunktionAus = { stand, remember, spot, page };
})();
