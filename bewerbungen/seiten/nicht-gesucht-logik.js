"use strict";
// The lines under Keywords the search takes for notes (#494), without DOM: the summary, a line cut for the list, the
// message after «In die Kernliste übernehmen». The reasons come worded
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

  const knopf = () => Texte.t("In die Kernliste übernehmen");

  /** The accessible name of a button: the visible label first (WCAG 2.5.3), then the line as shown. */
  const knopfName = zeile => Texte.t("In die Kernliste übernehmen: {zeile}", { zeile: kurz(zeile) });

  /** The end of the reason when every term of the line is searched already. */
  const alleGesucht = () => Texte.t("schon alle gesucht");

  /** What the status line says once the terms of a note are in the core list. */
  const fertig = anzahl => (anzahl === 1
    ? Texte.t("1 Begriff in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.")
    : Texte.t("{anzahl} Begriffe in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.", { anzahl }));

  const logik = { titel, kurz, knopf, knopfName, alleGesucht, fertig, MAX_ZEICHEN };
  if (typeof module !== "undefined") module.exports = logik;
  else global.NichtGesuchtLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
