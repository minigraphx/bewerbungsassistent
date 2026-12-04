"use strict";
// The code to connect the extension (#470, G137; docs/design/erweiterung-lokal.md, «Sichtbare Schritte» 16–18), without
// DOM so it can be tested: how the code is shown, read out and copied, what its box shows for the state the app
// names, and the words. The code itself only ever goes into textContent and, on a click, the clipboard.
(function (global) {
  // Built here, so no file holds the character raw
  const HYPHEN = String.fromCharCode(0x2011);
  const GROUP = 5;
  const NAMES = { chrome: "Chrome", edge: "Edge" };
  const FOLLOW_MS = 2000;
  const COPIED_MS = 2000;
  // As long as the app proves a code (code_pairing.CODE_SECONDS): until then a used one can still be used twice
  const CODE_MS = 10 * 60 * 1000;

  // Texts in the app language through Texte; texte.js is loaded before this file, required in the tests
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);

  /** «ACD4F-7KMXQ», the hyphen non-breaking: two groups of five. */
  function shown(code) {
    const plain = copyValue(code);
    return plain.slice(0, GROUP) + HYPHEN + plain.slice(GROUP);
  }

  /** What «Kopieren» puts into the clipboard: the characters alone, without the hyphen. */
  function copyValue(code) {
    return String(code || "").replace(/[^0-9A-Z]/g, "");
  }

  /** For screen readers, one character after the other: «A C D 4 F, 7 K M X Q». */
  function spoken(code) {
    const plain = copyValue(code);
    return [plain.slice(0, GROUP), plain.slice(GROUP)].map(group => group.split("").join(" ")).join(", ");
  }

  /**
   * What the box of the code `nummer` shows, from `codes` of /api/erweiterung/stand. A code another page replaced, or
   * one the app no longer knows, has run out for this box; without an answer the box keeps the code.
   */
  function view(codes, nummer) {
    if (!Array.isArray(codes)) return { kind: "code" };
    const found = codes.find(entry => entry && entry.nummer === nummer);
    const stand = found ? found.stand : "abgelaufen";
    if (stand === "offen") return { kind: "code" };
    if (stand === "verbunden") return { kind: "verbunden", browser: NAMES[found.browser] || "" };
    if (stand === "doppelt") return { kind: "doppelt" };
    return { kind: "abgelaufen" };
  }

  /** Every word of steps 16–18 in the app language and the page's set of texts (Sie or du). */
  function words(satz) {
    const Texte = texts();
    return {
      show: Texte.t("Code zum Verbinden anzeigen"),
      copy: Texte.t("Kopieren"),
      copied: Texte.t("Kopiert."),
      newCode: Texte.t("Neuer Code"),
      instruction: Texte.text("erweiterung.code-anleitung", satz),
      connected: browser => Texte.t("Die Erweiterung in {browser} ist verbunden.", { browser }),
      expired: Texte.t("Der Code ist abgelaufen."),
      twice: Texte.text("erweiterung.code-doppelt", satz),
      setupSame: Texte.text("erweiterung.code-im-popup", satz),
      setupOr: Texte.t("Oder mit einem Code verbinden:"),
    };
  }

  const logic = { HYPHEN, FOLLOW_MS, COPIED_MS, CODE_MS, copyValue, shown, spoken, view, words };
  if (typeof module !== "undefined") module.exports = logic;
  else global.VerbindungscodeLogik = logic;
})(typeof window !== "undefined" ? window : globalThis);
