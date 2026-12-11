"use strict";
// Pages without a switched-off AI feature (G134, #599, UI/UX advance ruling 11.12.2026), without DOM so it can be
// tested: which features of a page are off in GET /api/ki/status, the quiet line at a feature's spot under
// «Benutzerdefiniert», the one line per page under «Aus», and where their link «In den Einstellungen ändern» leads.
(function (global) {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  const features = () => (typeof module !== "undefined" ? require("./ki-verwenden-logik.js") : global.KiVerwendenLogik);

  const SETTINGS = "/einstellungen";
  // The card «KI verwenden» (Aus) and each feature's box under «Erweitert» › «KI-Funktionen» (einstellungen-logik.js)
  const MODE_ANCHOR = "ki-verwenden";
  const featureAnchor = key => `ki-funktion-${key}`;

  /** Whether the AI is off for every feature («Aus»); a missing or older status says nothing is off. */
  const allOff = state => state?.ki_einstellungen?.modus === "aus";

  /** Whether one feature is off; only a stated false counts, so a status without `funktionen` changes nothing. */
  const isOff = (state, key) => state?.funktionen?.[key] === false;

  /** Why one feature is off: "aus" under «Aus», the feature's key when only it is off, otherwise null. */
  const offReason = (state, key) => (allOff(state) ? "aus" : isOff(state, key) ? key : null);

  /**
   * What a page shows for its features: under «Aus» one page line and nothing at the spots, otherwise a line at each
   * spot whose feature is off. `spots` is the set of features that are off and need their line.
   */
  function plan(state, keys) {
    if (allOff(state)) return { page: true, spots: new Set(), off: new Set(keys) };
    const off = new Set(keys.filter(key => isOff(state, key)));
    return { page: false, spots: off, off };
  }

  const linkText = () => {
    const Texte = texts();
    return Texte.t("In den Einstellungen ändern");
  };

  /** The quiet line at a feature's spot and its link to that feature's box. */
  function spotLine(key) {
    const Texte = texts();
    return {
      text: Texte.t("Die KI ist für «{funktion}» ausgeschaltet.", { funktion: features().name(key) }),
      link: linkText(),
      href: `${SETTINGS}#${featureAnchor(key)}`,
    };
  }

  /** The names joined as the app language joins a list: «A, B und C», «A, B et C», «A, B, and C». */
  function joined(names) {
    const language = texts().sprache();
    try {
      return new Intl.ListFormat(language, { style: "long", type: "conjunction" }).format(names);
    } catch {
      return names.join(", ");
    }
  }

  /** The one line of a page under «Aus», naming the page's features in their order. */
  function pageLine(keys) {
    const Texte = texts();
    const liste = joined(keys.map(key => features().name(key)));
    return {
      text: Texte.t("Die KI ist ausgeschaltet. Ohne sie nicht verfügbar: {liste}.", { liste }),
      link: linkText(),
      href: `${SETTINGS}#${MODE_ANCHOR}`,
    };
  }

  const logik = { MODE_ANCHOR, featureAnchor, allOff, isOff, offReason, plan, spotLine, pageLine, joined };
  if (typeof module !== "undefined") module.exports = logik;
  else global.KiFunktionAusLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
