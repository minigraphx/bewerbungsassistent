"use strict";
// Heute (#260, A1): dates and deadlines, the stand by stage, the line under the title and the pass over saved jobs
// (G38). Rows come from UebersichtLogik.mitSchritten. No DOM, so it can be tested (tests/heute.test.cjs). Texts in the
// app language through Texte.t (#419, tests/today_languages.test.cjs).
(function (global) {
  const SAVED = ["Gemerkt", "Bewerben"];
  const APPLIED = ["Beworben", "Gespräch"];
  const CLOSED = ["Zusage", "Absage", "Verworfen", "Zurückgezogen"];
  const WEEK_DAYS = 7;
  const PREPARE_DAYS_AHEAD = 2;  // „rechtzeitig“ in A1: time to read the ad and the letter again
  // Loaded before this file on every page; required in the tests.
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  const overview = () => (typeof module !== "undefined" ? require("./uebersicht-logik.js") : global.UebersichtLogik);
  const portalStatus = () => (typeof module !== "undefined" ? require("./portal-status.js") : global.PortalStatus);

  const day = iso => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

  /** „Vier“ for the line under the title, up to twelve in words; one has its own sentence. */
  function numberWord(count) {
    const Texte = texts();
    const words = [Texte.t("Zwei"), Texte.t("Drei"), Texte.t("Vier"), Texte.t("Fünf"), Texte.t("Sechs"),
                   Texte.t("Sieben"), Texte.t("Acht"), Texte.t("Neun"), Texte.t("Zehn"), Texte.t("Elf"), Texte.t("Zwölf")];
    return words[count - 2] || String(count);
  }

  function addDays(iso, days) {
    const date = new Date(`${iso}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  /** An interview at a company and the reminder to prepare it, for an apprenticeship an invitation. */
  function interviewTexts(firma, apprenticeship) {
    const Texte = texts();
    return apprenticeship
      ? { date: Texte.t("Einladung bei {firma}", { firma }), prepare: Texte.t("Einladung bei {firma} vorbereiten", { firma }) }
      : { date: Texte.t("Gespräch bei {firma}", { firma }), prepare: Texte.t("Gespräch bei {firma} vorbereiten", { firma }) };
  }

  /** The reminder to prepare an interview (#268): two days ahead, today when that has passed, never on the day. */
  function preparation(date, today, text) {
    const day = addDays(date, -PREPARE_DAYS_AHEAD) > today ? addDays(date, -PREPARE_DAYS_AHEAD) : today;
    return day < date ? [{ date: day, text }] : [];
  }

  // An interview date counts once the application is sent, even if the stage still says Beworben; with one set,
  // following up no longer applies, until «Noch keine Antwort» after it (#490) brings it back with a date of its own.
  // The follow-up date comes with the step, also while the Job-Room entry is open.
  function datesOf({ bewerbung: b, schritt }, apprenticeship, today) {
    const Texte = texts();
    const found = [];
    if (SAVED.includes(b.status) && b.frist) {
      found.push({ date: b.frist, text: Texte.t("Frist für {stelle}", { stelle: [b.stelle, b.firma].filter(Boolean).join(", ") }) });
    }
    // A due follow-up is a to-do on Heute (#510), so it is not listed again here, on its day neither.
    const followUp = () => (schritt.faellig ? []
      : [{ date: schritt.zusatz, text: Texte.t("Nachfragen bei {firma}, falls keine Antwort da ist", { firma: b.firma }) }]);
    if (APPLIED.includes(b.status) && b.gespraech_am) {
      const { date, prepare } = interviewTexts(b.firma, apprenticeship);
      found.push(...preparation(b.gespraech_am, today, prepare), { date: b.gespraech_am, text: date });
      if (schritt.art === "warten" && schritt.interview) found.push(...followUp());
    } else if (b.status === "Beworben" && schritt.zusatz) {
      found.push(...followUp());
    }
    return found;
  }

  /** Termine und Fristen: deadlines, interviews with their preparation and follow-ups from today on, soonest first. */
  function dates(rows, today, { max = 5, apprenticeship = false } = {}) {
    return rows.flatMap(row => datesOf(row, apprenticeship, today))
      .filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, max)
      .map(entry => ({ ...entry, day: day(entry.date) }));
  }

  const withStatus = (rows, statuses) => rows.filter(row => statuses.includes(row.bewerbung.status));

  function closedHint(rows) {
    return CLOSED.map(status => [status, withStatus(rows, [status]).length])
      .filter(([, count]) => count > 0)
      .map(([status, count]) => overview().abgeschlossenTeil(status, count))
      .join(", ");
  }

  function deadlinesHint(count) {
    const Texte = texts();
    if (!count) return "";
    return count === 1 ? Texte.t("1 Frist in dieser Woche") : Texte.t("{anzahl} Fristen in dieser Woche", { anzahl: count });
  }

  function interviewsHint(count, apprenticeship) {
    const Texte = texts();
    if (!count) return "";
    if (apprenticeship) return count === 1 ? Texte.t("1 Einladung") : Texte.t("{anzahl} Einladungen", { anzahl: count });
    return count === 1 ? Texte.t("1 Gespräch") : Texte.t("{anzahl} Gespräche", { anzahl: count });
  }

  function hitsHint(hits) {
    const Texte = texts();
    return hits?.last ? Texte.t("aus der Suche vom {datum}", { datum: day(hits.last.slice(0, 10)) }) : Texte.t("noch keine Suche");
  }

  /** Ihr Stand: { neu, gemerkt, beworben, abgeschlossen }, each { count, hint }. `hits` is { count, last } or null. */
  function stand(rows, hits, today, { apprenticeship = false } = {}) {
    const saved = withStatus(rows, SAVED);
    const weekEnd = addDays(today, WEEK_DAYS - 1);
    const dueThisWeek = saved.filter(({ bewerbung: b }) => b.frist && b.frist >= today && b.frist <= weekEnd).length;
    return {
      neu: { count: hits ? hits.count : 0, hint: hitsHint(hits) },
      gemerkt: { count: saved.length, hint: deadlinesHint(dueThisWeek) },
      beworben: { count: withStatus(rows, APPLIED).length, hint: interviewsHint(withStatus(rows, ["Gespräch"]).length, apprenticeship) },
      abgeschlossen: { count: withStatus(rows, CLOSED).length, hint: closedHint(rows) },
    };
  }

  /** The line under the title as a key of texte.js with its values. */
  function waiting(count) {
    if (count <= 0) return { key: "heute.wartet.nichts", values: {} };
    if (count === 1) return { key: "heute.wartet.eins", values: {} };
    return { key: "heute.wartet.viele", values: { anzahl: numberWord(count) } };
  }

  /** „Montag, 23. November“ for the line under the title, in the app language; French says the first „1er“. */
  function todayLine(date) {
    const Texte = texts();
    const weekdays = [Texte.t("Sonntag"), Texte.t("Montag"), Texte.t("Dienstag"), Texte.t("Mittwoch"),
                      Texte.t("Donnerstag"), Texte.t("Freitag"), Texte.t("Samstag")];
    const words = { wochentag: weekdays[date.getDay()], tag: date.getDate(), monat: Texte.monthName(date.getMonth() + 1) };
    return date.getDate() === 1 ? Texte.t("{wochentag}, 1. {monat}", words) : Texte.t("{wochentag}, {tag}. {monat}", words);
  }

  // French writes «d'avril», «d'août», «d'octobre», so these months have phrases of their own (#491).
  const VOWEL_MONTHS = {
    4: (Texte, jahr) => Texte.t("vom April {jahr}", { jahr }),
    8: (Texte, jahr) => Texte.t("vom August {jahr}", { jahr }),
    10: (Texte, jahr) => Texte.t("vom Oktober {jahr}", { jahr }),
  };
  const REMINDER_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
  const FULL_DATE = /^(\d{2})\.(\d{2})\.(\d{4})$/;  // the deadline as rav.py writes it, „05.12.2026“

  /** „vom November 2026“ from `monat_iso`; without it the German name the server sends. */
  function reminderMonth(monatIso, monat) {
    const Texte = texts();
    const found = REMINDER_MONTH.exec(monatIso || "");
    if (!found) return Texte.t("vom {monat}", { monat });
    const [jahr, month] = [found[1], Number(found[2])];
    return VOWEL_MONTHS[month] ? VOWEL_MONTHS[month](Texte, jahr) : Texte.t("vom {monat} {jahr}", { monat: Texte.monthName(month), jahr });
  }

  /** The deadline sentence (#519): its tense follows `heute`; without a day or a full date it reads «Frist: …». */
  function deadlineSentence(frist, heute) {
    const Texte = texts();
    const found = FULL_DATE.exec(frist || "");
    const due = found ? `${found[3]}-${found[2]}-${found[1]}` : null;
    if (!due || !heute || heute < due) return Texte.t("Frist: {frist}.", { frist });
    return heute === due ? Texte.t("Frist: heute.") : Texte.t("Die Frist war am {frist}.", { frist });
  }

  /** The Job-Room reminder after „Fürs RAV:“ (#491, #519): what is not entered, a set of its own for one, then the
   * deadline in the tense of `heute`. */
  function ravText({ anzahl, monat_iso: monatIso, monat, frist, heute }, satz) {
    const values = { anzahl, monat: reminderMonth(monatIso, monat) };
    const open = texts().text(anzahl === 1 ? "heute.rav-eins" : "heute.rav", satz, values);
    return `${open} ${deadlineSentence(frist, heute)}`;
  }

  /** The reminder, or null while it is hidden (#519): without the RAV, with nothing open, or while a task Heute
   * draws, the card or a «Danach» row, is the Job-Room task already. */
  function ravNotice({ rav, erinnerung, offen, tasks, heute }, satz) {
    if (!rav || !erinnerung || !offen) return null;
    if ((tasks || []).some(task => task && task.art === "rav")) return null;
    const { monat_iso, monat, frist } = erinnerung;
    return ravText({ anzahl: offen, monat_iso, monat, frist, heute }, satz);
  }

  // The pass over saved jobs (G38): one after the other, the person decides, the app changes only the stage.

  /** Ids of the saved jobs not decided yet, in the order of the list (closest deadline first). */
  function passQueue(rows) {
    return withStatus(rows, ["Gemerkt"]).map(row => row.bewerbung.id);
  }

  function passProgress(index, total) {
    const Texte = texts();
    return Texte.t("{nummer} von {anzahl}", { nummer: index + 1, anzahl: total });
  }

  function passResult({ bewerben = 0, verworfen = 0, spaeter = 0 } = {}) {
    const Texte = texts();
    const discarded = verworfen === 1 ? Texte.t("1 verworfen") : Texte.t("{anzahl} verworfen", { anzahl: verworfen });
    const parts = [[bewerben, Texte.t("{anzahl} zum Bewerben", { anzahl: bewerben })], [verworfen, discarded],
                   [spaeter, Texte.t("{anzahl} für später", { anzahl: spaeter })]]
      .filter(([count]) => count > 0).map(([, text]) => text);
    return parts.length ? Texte.t("Durchgang fertig: {teile}.", { teile: parts.join(", ") }) : Texte.t("Durchgang fertig.");
  }

  const WEB_LINK = /^https?:\/\//i;

  /**
   * The ad the pass shows (G38): the text, or the lines saying it is missing, why and how to get it (G37), with the
   * link to the ad when it is a web address. `missing` is `text_fehlt` of /api/bewerbung; a portal's status reads as
   * on Stellen (portal-status.js, #507).
   */
  function passAd(job, text, missing) {
    if (!missing && (text || "").trim()) return { text: text.trim() };
    const Texte = texts();
    const lines = [Texte.t("Zu dieser Stelle fehlt der Inseratstext."), missing && portalStatus().missingReason(missing),
      missing && missing.weg].filter(Boolean);
    return { zeilen: lines, link: WEB_LINK.test(job.link || "") ? job.link : "" };
  }

  const logic = { dates, stand, waiting, todayLine, ravText, ravNotice, passQueue, passProgress, passResult, passAd };
  if (typeof module !== "undefined") module.exports = logic;
  else global.HeuteLogic = logic;
})(typeof window !== "undefined" ? window : globalThis);
