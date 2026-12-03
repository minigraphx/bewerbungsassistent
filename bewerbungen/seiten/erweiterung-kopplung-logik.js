"use strict";
// What setup and Einstellungen show about the extension's pairings (#408, G128; docs/design/erweiterung-lokal.md,
// «Sichtbare Schritte», steps 2, 4–6), without DOM so it can be tested. The browser's name comes from the pairing,
// from the app's request list or from the User-Agent, never from what a page put in.
(function (global) {
  const NAMES = { chrome: "Chrome", edge: "Edge" };
  const OPENABLE = ["chrome", "edge"];
  // Step 2 speaks only this long after the extension's first request; no counter shows it.
  const SETUP_WAIT_MS = 15000;

  /** "Chrome" or "Edge"; null for anything the extension does not run in. */
  function browserName(value) {
    return Object.prototype.hasOwnProperty.call(NAMES, value) ? NAMES[value] : null;
  }

  function swissDate(iso) {
    const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return found ? `${found[3]}.${found[2]}.${found[1]}` : "";
  }

  // Texts in the app language through Texte.t; texte.js is loaded before this file, required in the tests
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);

  /** The parts of one row, „Chrome · verbunden seit 23.11.2026“, for DotLine; null for a browser it does not know. */
  function pairingParts(pairing) {
    const name = browserName(pairing && pairing.browser);
    if (!name) return null;
    const Texte = texts();
    return [name, Texte.t("verbunden seit {datum}", { datum: swissDate(pairing.seit) })];
  }

  /** Chrome and Edge where this computer has them (/api/app/browser) and no pairing comes from them. */
  function browsersToOpen(found, pairings) {
    const here = new Set((found || []).filter(entry => entry && entry.gefunden).map(entry => entry.wert));
    const paired = new Set((pairings || []).map(entry => entry.browser));
    return OPENABLE.filter(browser => here.has(browser) && !paired.has(browser));
  }

  /**
   * Setup step 2. `here` is the extension of this browser as the sidebar settled it, `asking` the browsers whose
   * unpaired extension asked the app lately, `page` this page's browser, `since` the first sign of an extension.
   */
  function setupStep({ here, asking, page, since, now }) {
    if (here === "connected") return { kind: "connected" };
    if (since === null || since === undefined || now - since < SETUP_WAIT_MS) return { kind: "wait" };
    if (here === "unpaired") return { kind: "same" };
    const known = (asking || []).filter(browser => browserName(browser));
    const other = known.find(browser => browser !== page);
    if (other) return { kind: "other", browser: other };
    return known.length ? { kind: "same" } : { kind: "wait" };
  }

  const logic = { SETUP_WAIT_MS, browserName, browsersToOpen, pairingParts, setupStep, swissDate };
  if (typeof module !== "undefined") module.exports = logic;
  else global.ErweiterungKopplungLogik = logic;
})(typeof window !== "undefined" ? window : globalThis);
