"use strict";
// The rules of the stage menu (#486, B1): which stages close an application, which one asks for a date, which ones
// need a second click, what a change sends and what the closed card and the Job-Room line say. No DOM, so the list
// rows (A2a) can share it with the application's page; tests in tests/stand_menu.test.cjs.
(function (global) {
  // Loaded before this file on the page; required in the tests. Texts in the app language through Texte.
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };

  // The same stages as the view «Abgeschlossen» (UebersichtLogik.ABGESCHLOSSEN).
  const CLOSED = Object.freeze(["Absage", "Zusage", "Verworfen", "Zurückgezogen"]);
  const DATED = "Gespräch";
  // The two-click questions the page asked before (App.bestaetigen), so the wording stays the same.
  const CONFIRM = {
    Verworfen: () => Texte.t("Wirklich verwerfen? Nochmals klicken"),
    "Zurückgezogen": () => Texte.t("Wirklich zurückziehen? Nochmals klicken"),
  };
  // As long as «Rückgängig» stays after entering in the Job-Room or answering after an interview (#490).
  const UNDO_MS = 8000;
  const MOVES = {
    ArrowDown: (index, count) => (index + 1) % count,
    ArrowUp: (index, count) => (index - 1 + count) % count,
    Home: () => 0,
    End: (index, count) => count - 1,
  };

  const isClosed = b => CLOSED.includes(b.status);
  const needsDate = stage => stage === DATED;
  /** The question of the second click, or "" for a stage saved with one. */
  const confirmQuestion = stage => (CONFIRM[stage] ? CONFIRM[stage]() : "");

  /**
   * What POST /api/bewerbung gets for a new stage: only the stage and what it needs, so nothing the person is still
   * typing elsewhere on the page goes with it. A rejection without its day gets today's, as before; the day of the
   * change itself (G135) is the register's to set.
   */
  function stageBody(b, stage, { date = "", today = "" } = {}) {
    const body = { id: b.id, status: stage };
    if (needsDate(stage)) return { ...body, gespraech_am: date };
    if (stage === "Absage" && !b.absage_am) return { ...body, absage_am: today };
    return body;
  }

  /** Where «Wieder aufnehmen» goes back to: an interview if there was one, sent if it was sent, else to apply. */
  function reopenStage(b) {
    if (b.gespraech_am) return "Gespräch";
    return b.beworben_am || b.versand ? "Beworben" : "Bewerben";
  }

  /** The day the application closed (ISO): the last change of stage, for an older rejection its own day; "" if none. */
  const closedDate = b => b.stand_geaendert_am || (b.status === "Absage" ? b.absage_am || "" : "");

  /** «Abgeschlossen: Zurückgezogen am 06.12.2026.»; `datum` as the page writes it, without one only the stage. */
  function closedLine(stand, datum) {
    return datum ? Texte.t("Abgeschlossen: {stand} am {datum}.", { stand, datum }) : Texte.t("Abgeschlossen: {stand}.", { stand });
  }

  /** The Job-Room line beside the pill shows once the application is sent, for a person who reports to an RAV. */
  const jobroomShown = (b, rav) => Boolean(rav && b.beworben_am);

  /** «Job-Room: eingetragen am 06.12.2026» or «Job-Room: noch nicht eingetragen»; `datum` as the page writes it. */
  function jobroomLine(datum) {
    return datum ? Texte.t("Job-Room: eingetragen am {datum}", { datum }) : Texte.t("Job-Room: noch nicht eingetragen");
  }

  /** The item a key moves to from `index` among `count`, or null for a key the menu leaves alone. */
  function nextIndex(index, key, count) {
    return MOVES[key] ? MOVES[key](index, count) : null;
  }

  const logik = { CLOSED, DATED, UNDO_MS, isClosed, needsDate, confirmQuestion, stageBody, reopenStage, closedDate, closedLine,
    jobroomShown, jobroomLine, nextIndex };
  if (typeof module !== "undefined") module.exports = logik;
  else global.StandMenuLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
