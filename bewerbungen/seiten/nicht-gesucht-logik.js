"use strict";
// The lines under Keywords the search takes for notes (#494), without DOM: the summary, a line cut for the list, the
// message after «In die Kernliste übernehmen», or after «Als Suchrichtungen übernehmen» or «In „{gruppe}“ übernehmen»
// where the terms go there (#543, `notizen_ziel` of /api/suche/liste). The reasons come worded
// by the server (search_plan.unsearched_lines); the lines are the person's own text and stay as written.
(global => {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };
  const MAX_ZEICHEN = 80;
  const MIN_SCHNITT = 40;  // a word boundary before this would cut away too much: cut hard at 80 instead

  /** The summary of the closed block; one line or several, so every language gets its singular. */
  const titel = anzahl => (anzahl === 1 ? Texte.t("1 Zeile unter Keywords sucht die App nicht")
    : Texte.t("{anzahl} Zeilen unter Keywords sucht die App nicht", { anzahl }));

  /**
   * The line as written; a longer one keeps the list readable, cut with «…» at its last word boundary within 80
   * characters, or at 80 when no space comes after character 40 (UI/UX ruling 6.12.2026).
   */
  function kurz(zeile) {
    const text = String(zeile || "");
    if (text.length <= MAX_ZEICHEN) return text;
    const grenze = text.slice(0, MAX_ZEICHEN + 1).lastIndexOf(" ");
    return `${text.slice(0, grenze >= MIN_SCHNITT ? grenze : MAX_ZEICHEN).trimEnd()}…`;
  }

  const KERNLISTE = { art: "kernliste" };
  const art = ziel => (ziel && ziel.art) || KERNLISTE.art;

  /** The button names where the terms go (#543): the core list, the search directions, or the person's own group. */
  function knopf(ziel = KERNLISTE) {
    if (art(ziel) === "suchrichtungen") return Texte.t("Als Suchrichtungen übernehmen");
    if (art(ziel) === "gruppe") return Texte.t("In „{gruppe}“ übernehmen", { gruppe: ziel.gruppe });
    return Texte.t("In die Kernliste übernehmen");
  }

  /** The accessible name of a button: the visible label first (WCAG 2.5.3), then the line as shown. */
  function knopfName(zeile, ziel = KERNLISTE) {
    const werte = { zeile: kurz(zeile) };
    if (art(ziel) === "suchrichtungen") return Texte.t("Als Suchrichtungen übernehmen: {zeile}", werte);
    if (art(ziel) === "gruppe") return Texte.t("In „{gruppe}“ übernehmen: {zeile}", { ...werte, gruppe: ziel.gruppe });
    return Texte.t("In die Kernliste übernehmen: {zeile}", werte);
  }

  /** The end of the reason when every term of the line is searched already. */
  const alleGesucht = () => Texte.t("schon alle gesucht");

  /** What the status line says once the terms of a note are adopted, naming the place the button named. */
  function fertig(anzahl, ziel = KERNLISTE) {
    const eins = anzahl === 1;
    if (art(ziel) === "suchrichtungen") {
      return eins ? Texte.t("1 Begriff als Suchrichtung übernommen. Die Zeile bleibt als Notiz stehen.")
        : Texte.t("{anzahl} Begriffe als Suchrichtungen übernommen. Die Zeile bleibt als Notiz stehen.", { anzahl });
    }
    if (art(ziel) === "gruppe") {
      const gruppe = ziel.gruppe;
      return eins ? Texte.t("1 Begriff in „{gruppe}“ übernommen. Die Zeile bleibt als Notiz stehen.", { gruppe })
        : Texte.t("{anzahl} Begriffe in „{gruppe}“ übernommen. Die Zeile bleibt als Notiz stehen.", { anzahl, gruppe });
    }
    return eins ? Texte.t("1 Begriff in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.")
      : Texte.t("{anzahl} Begriffe in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.", { anzahl });
  }

  const logik = { titel, kurz, knopf, knopfName, alleGesucht, fertig, MAX_ZEICHEN };
  if (typeof module !== "undefined") module.exports = logik;
  else global.NichtGesuchtLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
