"use strict";
// The lines under Keywords the search takes for notes (#494), without DOM: the summary, a line cut for the list, the
// message after «In die Kernliste übernehmen». The reasons come worded
// by the server (search_plan.unsearched_lines); the lines are the person's own text and stay as written.
(global => {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };
  const MAX_ZEICHEN = 80;

  /** The summary of the closed block; one line or several, so every language gets its singular. */
  const titel = anzahl => (anzahl === 1 ? Texte.t("1 Zeile unter Keywords sucht die App nicht")
    : Texte.t("{anzahl} Zeilen unter Keywords sucht die App nicht", { anzahl }));

  /** The line as written, cut after 80 characters with «…» so a long note keeps the list readable. */
  function kurz(zeile) {
    const text = String(zeile || "");
    return text.length <= MAX_ZEICHEN ? text : `${text.slice(0, MAX_ZEICHEN).trimEnd()}…`;
  }

  const knopf = () => Texte.t("In die Kernliste übernehmen");

  /** What the status line says once the terms of a note are in the core list. */
  const fertig = anzahl => (anzahl === 1
    ? Texte.t("1 Begriff in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.")
    : Texte.t("{anzahl} Begriffe in die Kernliste übernommen. Die Zeile bleibt als Notiz stehen.", { anzahl }));

  const logik = { titel, kurz, knopf, fertig, MAX_ZEICHEN };
  if (typeof module !== "undefined") module.exports = logik;
  else global.NichtGesuchtLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
