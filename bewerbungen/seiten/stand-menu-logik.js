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
  // As long as «Rückgängig» stays after a change of stage or entering in the Job-Room (#486, #490).
  const UNDO_MS = 8000;
  // px between the pill and its menu or popover: var(--space-1) in stand-menu.css
  const PANEL_GAP = 4;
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

  // One sentence per closed stage, the stage word in sentence case (UI/UX ruling 6.12.2026): [with its day, without]
  const CLOSED_LINES = {
    Absage: [datum => Texte.t("Abgeschlossen: Absage am {datum}.", { datum }), () => Texte.t("Abgeschlossen: Absage.")],
    Zusage: [datum => Texte.t("Abgeschlossen: Zusage am {datum}.", { datum }), () => Texte.t("Abgeschlossen: Zusage.")],
    Verworfen: [datum => Texte.t("Abgeschlossen: verworfen am {datum}.", { datum }), () => Texte.t("Abgeschlossen: verworfen.")],
    "Zurückgezogen": [datum => Texte.t("Abgeschlossen: zurückgezogen am {datum}.", { datum }),
      () => Texte.t("Abgeschlossen: zurückgezogen.")],
  };

  /** «Abgeschlossen: zurückgezogen am 06.12.2026.» for a stored closed `stage`; `datum` as the page writes it, or "". */
  function closedLine(stage, datum) {
    const [dated, undated] = CLOSED_LINES[stage] || CLOSED_LINES["Zurückgezogen"];
    return datum ? dated(datum) : undated();
  }

  // What a change of stage may touch, and so what «Rückgängig» beside the pill puts back (register.STAGE_FIELDS)
  const STAGE_FIELDS = Object.freeze(["status", "gespraech_am", "absage_am", "gespraech_offen_am", "stand_geaendert_am"]);
  const UNDO_ROUTE = "/api/bewerbung/stand/rueckgaengig";

  /** The fields of a change of stage, an empty one as "", as the route compares them. */
  const stageSnapshot = b => Object.fromEntries(STAGE_FIELDS.map(field => [field, b[field] || ""]));
  const stageChanged = (before, after) => STAGE_FIELDS.some(field => (before[field] || "") !== (after[field] || ""));
  /** What the route gets: the fields to put back and those it must still find, so a later change is never undone. */
  const undoBody = (before, after) => ({ id: before.id, vorher: stageSnapshot(before), nachher: stageSnapshot(after) });

  /** The Job-Room line beside the pill shows once the application is sent, for a person who reports to an RAV. */
  const jobroomShown = (b, rav) => Boolean(rav && b.beworben_am);

  /** «Job-Room: eingetragen am 06.12.2026» or «Job-Room: noch nicht eingetragen»; `datum` as the page writes it. */
  function jobroomLine(datum) {
    return datum ? Texte.t("Job-Room: eingetragen am {datum}", { datum }) : Texte.t("Job-Room: noch nicht eingetragen");
  }

  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

  /**
   * The Job-Room line beside the pill and under Festhalten, one wording for both (UI/UX ruling 7.12.2026, #523):
   * `stored` is rav_eingetragen_am, `datum` the page's way of writing a day. A stored value that is no day still
   * counts as entered, without the day.
   */
  function jobroomState(stored, datum) {
    if (!stored) return jobroomLine("");
    return ISO_DAY.test(String(stored)) ? jobroomLine(datum(String(stored))) : Texte.t("Job-Room: eingetragen");
  }

  /** The item a key moves to from `index` among `count`, or null for a key the menu leaves alone. */
  function nextIndex(index, key, count) {
    return MOVES[key] ? MOVES[key](index, count) : null;
  }

  /**
   * Where the menu or the date popover opens (UI/UX ruling 6.12.2026): «above» the pill when the room below it is
   * smaller than `height` and the room above is larger, else «below». `pill` is its rect in the window; the gap is
   * the one stand-menu.css keeps on either side. Without a known window height it stays below.
   */
  function placement(pill, height, viewportHeight) {
    if (!viewportHeight) return "below";
    const below = viewportHeight - pill.bottom - PANEL_GAP;
    const above = pill.top - PANEL_GAP;
    return height > below && above > below ? "above" : "below";
  }

  const logik = { CLOSED, DATED, UNDO_MS, UNDO_ROUTE, STAGE_FIELDS, isClosed, needsDate, confirmQuestion, stageBody, reopenStage,
    closedDate, closedLine, stageSnapshot, stageChanged, undoBody, jobroomShown, jobroomLine, jobroomState, nextIndex,
    placement };
  if (typeof module !== "undefined") module.exports = logik;
  else global.StandMenuLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
