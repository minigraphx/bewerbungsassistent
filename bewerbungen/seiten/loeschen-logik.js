"use strict";
// Deleting an application that was not sent (#516, G148): the rule and the words, without DOM, for the list
// (bewerbungen-loeschen.js) and an application's page (bewerbung-loeschen.js). The rule for sent is the server's
// (entry_removal.py); tests/sent_cases.json keeps both alike.
(function (global) {
  const SENT_STAGES = ["Beworben", "Gespräch", "Absage", "Zusage"];
  const ROUTE = "/api/bewerbung/loeschen";
  const UNDO_ROUTE = "/api/bewerbung/loeschen/rueckgaengig";
  const UNDO_MS = 8000;  // as long as «Rückgängig» of a change of stage
  // A deletion from an application's page waits here for the list, which shows its line with «Rückgängig»
  const PENDING = "bewerbungen.geloescht";

  /** Sent: a date of applying, a recorded dispatch, an entry in the Job-Room, or a stage that comes after sending. */
  function isSent(b) {
    return Boolean(b.beworben_am || b.versand || b.rav_eingetragen_am) || SENT_STAGES.includes(b.status);
  }

  // Texte is looked up at each call, so the words follow the language the page loaded
  const parts = b => ({ stelle: b.stelle || global.Texte.t("ohne Titel"), firma: b.firma || "" });

  const words = {
    button: () => global.Texte.t("Bewerbung löschen"),
    buttonName: b => global.Texte.t("Bewerbung löschen: {stelle}, {firma}", parts(b)),
    hint: () => global.Texte.t("Nur solange sie nicht verschickt ist, etwa bei einem doppelten Eintrag."),
    question: () => global.Texte.t("Wirklich löschen?"),
    consequence: () => global.Texte.t("Sie verschwindet aus der Liste und den Zahlen und bleibt unter Entwürfe."),
    remove: () => global.Texte.t("Löschen"),
    keep: () => global.Texte.t("Behalten"),
    undo: () => global.Texte.t("Rückgängig"),
    deleted: b => global.Texte.t("Gelöscht: {stelle}, {firma}.", parts(b)),
    restored: b => global.Texte.t("Wiederhergestellt: {stelle}, {firma}.", parts(b)),
    tooLate: () => global.Texte.t("Rückgängig geht nicht mehr. Die Bewerbung liegt unter Entwürfe."),
  };

  /**
   * Why a sent application has no delete button: it counts as a job search effort (not for an apprenticeship), and,
   * while «Zurückziehen» is offered, that this is how it ends.
   */
  function reason(satz, withdrawOffered) {
    const withdraw = withdrawOffered ? global.Texte.text("loeschen.zurueckziehen", satz) : "";
    return [global.Texte.text("loeschen.grund", satz), withdraw].filter(Boolean).join(" ");
  }

  /** A deletion the page left for the list, once; null without one or without storage. `storage()` gives the tab's. */
  function takePending(storage) {
    try {
      const tab = storage();
      const raw = tab?.getItem(PENDING);
      tab?.removeItem(PENDING);
      const pending = raw ? JSON.parse(raw) : null;
      return pending && typeof pending.token === "string" && pending.bewerbung?.id ? pending : null;
    } catch {
      return null;  // without storage the list simply shows no line
    }
  }

  function leavePending(storage, answer) {
    try {
      storage()?.setItem(PENDING, JSON.stringify({ token: answer.token, bewerbung: answer.bewerbung }));
    } catch { /* without storage the list shows no line; the drafts keep the application */ }
  }

  const logik = { SENT_STAGES, ROUTE, UNDO_ROUTE, UNDO_MS, PENDING, isSent, words, reason, takePending, leavePending };
  if (typeof module !== "undefined") module.exports = logik;
  else global.LoeschenLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
