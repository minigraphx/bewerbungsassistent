"use strict";
// The overview after the design (MIN-369): what comes next for each application, the views by stage (#165),
// and what „Das steht an“ shows first. No DOM, so it can be tested (tests/uebersicht_logik.test.cjs).
// `grund` is why the app cannot open the form yet (/api/bewerben/auswahl, null = ready), `schritt` the step that
// reason leads to (unterlagen, link, freigeben, or none), `ravGrund` why it cannot
// be entered in the Job-Room (/api/rav/auswahl, null = can be entered, undefined = no RAV).
(function (global) {
  // The views by stage (#165). They go by the status only: a rejection still to enter in the Job-Room is finished,
  // and „Das steht an“ shows that entry anyway.
  const STAENDE = {
    gemerkt: ["Gemerkt", "Bewerben"],
    beworben: ["Beworben", "Gespräch"],
    abgeschlossen: ["Absage", "Zusage", "Verworfen", "Zurückgezogen"],
  };
  const ANSICHTEN = [...Object.keys(STAENDE), "alle"];
  const STANDARD_ANSICHT = "beworben";
  const FRUEHERE_ANSICHT = { laufend: "beworben" };  // stored before #165
  const NACHFRAGEN_NACH_TAGEN = 14;
  // The steps apply's reasons lead to, named by the server (apply.REASON_STEPS), since the reason comes in the app
  // language (#426); the step's own words come from schrittText.
  const GRUND_SCHRITTE = ["unterlagen", "link", "freigeben"];
  // Loaded before this file on every page; required in the tests. Texts in the app language through Texte.t (#417).
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // The order of what to do: an interview first, then sending, then what is missing, then the RAV, then deciding.
  // The question after a past interview (debrief, #490) comes before an interview, unless that one is close (rank).
  // A follow-up that is due (#510) comes after the RAV.
  const RANG = { debrief: -1, gespraech: 0, abschicken: 1, freigeben: 1, unterlagen: 2, link: 2, offen: 2, rav: 3, nachfragen: 4,
                 entscheiden: 5, warten: 6, fertig: 7 };
  const GRUPPE_AB = 2;  // from two of a kind, one line does them together

  function plusTage(iso, tage) {
    const tag = new Date(`${iso}T12:00:00Z`);
    tag.setUTCDate(tag.getUTCDate() + tage);
    return tag.toISOString().slice(0, 10);
  }

  // Job-Room passes a month's entries on to the RAV by this day of the next month (rav.DEADLINE_DAY).
  const JOBROOM_DEADLINE_DAY = 5;
  // Entering takes the top of Heute from the day before that deadline until a week after it (#511, UI/UX ruling of
  // 5.12.2026), then falls back to the rank of the RAV.
  const JOBROOM_URGENT_BEFORE_DAYS = 1;
  const JOBROOM_URGENT_AFTER_DAYS = 7;

  /** How a Job-Room deadline stands on `today` while it is urgent: "today", "tomorrow" or "passed"; else "". */
  function jobroomDue(bis, today) {
    if (!today || !bis) return "";
    if (bis === today) return "today";
    if (bis === plusTage(today, JOBROOM_URGENT_BEFORE_DAYS)) return "tomorrow";
    return bis < today && today <= plusTage(bis, JOBROOM_URGENT_AFTER_DAYS) ? "passed" : "";
  }
  /** The last day to enter an application sent on `iso` in Job-Room (ISO), as the reminder on Heute counts it. */
  function jobroomDeadline(iso) {
    const [jahr, monat] = iso.split("-").map(Number);
    const naechster = monat === 12 ? [jahr + 1, 1] : [jahr, monat + 1];
    return `${naechster[0]}-${String(naechster[1]).padStart(2, "0")}-${String(JOBROOM_DEADLINE_DAY).padStart(2, "0")}`;
  }

  function datum(iso) {
    if (!iso) return "";
    const [j, m, t] = iso.split("-");
    return `${t}.${m}.${j}`;
  }

  /** Today as an ISO date on this computer's calendar, not in UTC: late in the evening it is still today. */
  function todayIso(now = new Date()) {
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  }

  // After an interview (#490): asked how it went from the day after; «Noch keine Antwort» stores its day, and then the
  // reply is due a week after the interview. An interview this close keeps the top of Heute (soon).
  const ANSWER_AFTER_INTERVIEW_DAYS = 7;
  const INTERVIEW_SOON_DAYS = 2;
  const UNDO_MS = 8000;

  /** When to follow up after an interview: its date and a week. */
  const interviewFollowUp = date => plusTage(date, ANSWER_AFTER_INTERVIEW_DAYS);
  // From its date on, following up is due (#510): { faellig: "heute" } on the day, { faellig: "seit" } after it.
  // Without `today` it never is.
  const followUpDue = (date, today) => (today && date && date <= today ? { faellig: date === today ? "heute" : "seit" } : {});

  // Without `today` the date never passes, so a caller that does not know the day keeps the step of #268. A later
  // interview date than the stored «Noch keine Antwort» starts the question again.
  function interviewStep(b, today) {
    const date = b.gespraech_am;
    if (!today || !date || date >= today) {
      const soon = Boolean(today && date && date <= plusTage(today, INTERVIEW_SOON_DAYS));
      return soon ? { art: "gespraech", frist: date, soon } : { art: "gespraech", frist: date };
    }
    const waiting = b.gespraech_offen_am && b.gespraech_offen_am >= date;
    const zusatz = interviewFollowUp(date);
    return waiting ? { art: "warten", zusatz, interview: date, firma: b.firma, ...followUpDue(zusatz, today) }
      : { art: "debrief", interview: date, firma: b.firma };
  }

  /**
   * { art, frist?, zusatz?, grund?, interview?, firma?, soon? } — art is one of RANG; frist an ISO date that orders and
   * shows in the list; zusatz, for a sent application, the date to follow up from, also while the Job-Room entry is
   * still open (#269); interview the date of a past interview with its company. `today` is an ISO date (todayIso).
   */
  function naechsterSchritt(b, { grund, schritt, ravGrund, today } = {}) {
    switch (b.status) {
      case "Gemerkt":
        return { art: "entscheiden", frist: b.frist };
      case "Bewerben":
        if (grund === null) return { art: "abschicken", frist: b.frist };
        if (GRUND_SCHRITTE.includes(schritt)) return { art: schritt, frist: b.frist };
        return { art: "offen", frist: b.frist, grund: grund || "" };
      default:
        return afterSending(b, { ravOpen: ravGrund === null, today });
    }
  }

  /**
   * The next step once an application is sent (#491): the one source for the list, Heute, the sidebar and the page
   * of the application. An open Job-Room entry comes first (UI/UX ruling of 5.12.2026); a dispatch not recorded is
   * never a step. An interview date counts before the stage says Gespräch (#268), and after it the question (#490).
   */
  function afterSending(b, { ravOpen = false, today } = {}) {
    const nachfragen = b.beworben_am ? plusTage(b.beworben_am, NACHFRAGEN_NACH_TAGEN) : "";
    // With an interview date, following up after sending no longer applies (Termine und Fristen, heute-logic.js).
    const due = b.gespraech_am ? {} : followUpDue(nachfragen, today);
    if (ravOpen) {
      // bis: the Job-Room deadline, for Bis wann and wherever else the step shows its date
      const bis = b.beworben_am ? jobroomDeadline(b.beworben_am) : undefined;
      const entryDue = jobroomDue(bis, today);
      const urgent = entryDue ? { jobroomDue: entryDue } : {};
      return b.status === "Beworben" ? { art: "rav", zusatz: nachfragen, bis, ...due, ...urgent } : { art: "rav", bis, ...urgent };
    }
    if (b.status === "Gespräch" || (b.status === "Beworben" && b.gespraech_am)) return interviewStep(b, today);
    return b.status === "Beworben" ? { art: "warten", zusatz: nachfragen, ...due } : { art: "fertig" };
  }

  /**
   * The place of a step in the order: an interview within two days first, then, unless `urgent` is false, a Job-Room
   * entry whose deadline is urgent (#511), then the question after an interview.
   */
  const rank = (schritt, urgent = true) => (schritt.soon ? RANG.debrief - 2
    : urgent && schritt.jobroomDue ? RANG.debrief - 1 : RANG[schritt.art]);

  function vergleiche(a, b, urgent = true) {
    return rank(a.schritt, urgent) - rank(b.schritt, urgent)
      || (a.schritt.frist || "9999").localeCompare(b.schritt.frist || "9999")
      || (b.bewerbung.eingetragen_am || "").localeCompare(a.bewerbung.eingetragen_am || "");
  }

  /** Every application with its next step, in the order of the list: what to do first, the closest date first. */
  function mitSchritten(alle, gruende = new Map(), ravGruende = new Map(), grundSchritte = new Map(), today = "") {
    return alle.map(bewerbung => ({
      bewerbung,
      schritt: naechsterSchritt(bewerbung, { grund: gruende.get(bewerbung.id), schritt: grundSchritte.get(bewerbung.id),
                                            ravGrund: ravGruende.get(bewerbung.id), today }),
    })).sort(vergleiche);
  }

  /** The step each reason of /api/bewerben/auswahl leads to, by id, for mitSchritten. */
  const grundSchritte = rows => new Map(rows.filter(row => row.schritt).map(row => [row.id, row.schritt]));

  /** Gemerkt, Beworben, Abgeschlossen or Alle, with the search over company, position and note. */
  function gefiltert(zeilen, ansicht, suche) {
    const wort = (suche || "").trim().toLowerCase();
    const staende = STAENDE[ansicht];
    return zeilen.filter(({ bewerbung: b }) =>
      (ansicht === "alle" || (staende || []).includes(b.status))
      && (!wort || `${b.firma} ${b.stelle} ${b.notiz || ""}`.toLowerCase().includes(wort)));
  }

  /** How many applications each view shows without a search: { gemerkt, beworben, abgeschlossen, alle }. */
  function ansichtenZaehlen(zeilen) {
    return Object.fromEntries(ANSICHTEN.map(name => [name, gefiltert(zeilen, name, "").length]));
  }

  /** A view from the browser's storage: a known one, the former „Laufend“ as Beworben, else the default. */
  function gueltigeAnsicht(wert) {
    if (typeof wert !== "string") return STANDARD_ANSICHT;
    if (Object.hasOwn(FRUEHERE_ANSICHT, wert)) return FRUEHERE_ANSICHT[wert];
    return ANSICHTEN.includes(wert) ? wert : STANDARD_ANSICHT;
  }

  // Sorting by a column (MIN-404). A value of null means nothing to compare: it stays at the bottom in both directions.
  const VERLAUF = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Zusage", "Absage", "Zurückgezogen", "Verworfen"];
  const position = wert => (wert < 0 ? null : wert);
  const SPALTEN = {
    stelle: z => z.bewerbung.stelle || null,
    stand: z => position(VERLAUF.indexOf(z.bewerbung.status)),
    note: z => (typeof z.bewerbung.passung === "number" ? z.bewerbung.passung : null),
    schritt: z => rank(z.schritt, false) ?? null,
    frist: z => z.schritt.frist || null,
    erfasst: z => z.bewerbung.eingetragen_am || null,  // ISO, so the alphabet is the calendar (#168)
    geaendert: z => z.bewerbung.stand_geaendert_am || null,  // older entries have none (G135)
  };
  const ZUERST_ABSTEIGEND = ["note", "erfasst", "geaendert"];  // the best grade and the newest date first
  const GEGENTEIL = { auf: "ab", ab: "auf" };

  function vergleicheWerte(a, b) {
    return typeof a === "number" ? a - b : a.localeCompare(b, "de", { sensitivity: "base" });
  }

  /**
   * A copy of the rows by the chosen column; without one, or with equal values, the order of the app stays. An urgent
   * Job-Room deadline moves a row up only in the app's own order (#511): under a chosen column it keeps its place.
   */
  function sortiert(zeilen, sortierung) {
    const wert = sortierung && SPALTEN[sortierung.spalte];
    if (!wert) return zeilen;
    const zeichen = sortierung.richtung === "ab" ? -1 : 1;
    return [...zeilen].sort((a, b) => vergleiche(a, b, false)).sort((a, b) => {
      const [x, y] = [wert(a), wert(b)];
      if (x === null || y === null) return (x === null) - (y === null);
      return zeichen * vergleicheWerte(x, y);
    });
  }

  /** What a click on a column heading does: first direction, the other one, back to the order of the app. */
  function naechsteSortierung(aktuell, spalte) {
    const erste = ZUERST_ABSTEIGEND.includes(spalte) ? "ab" : "auf";
    if (aktuell?.spalte !== spalte) return { spalte, richtung: erste };
    return aktuell.richtung === erste ? { spalte, richtung: GEGENTEIL[erste] } : null;
  }

  /** A sorting from the browser's storage, if it is one this page knows. */
  function gueltigeSortierung(wert) {
    return wert && Object.hasOwn(SPALTEN, wert.spalte ?? "") && Object.hasOwn(GEGENTEIL, wert.richtung ?? "")
      ? { spalte: wert.spalte, richtung: wert.richtung } : null;
  }

  /** „Abgeschlossen: 1 Zusage, 5 Absagen, 1 zurückgezogen.“ — counts per status of what the view „Abgeschlossen“ shows. */
  function abgeschlossenZaehlen(zeilen) {
    const zahl = {};
    for (const { bewerbung: b } of gefiltert(zeilen, "abgeschlossen", "")) zahl[b.status] = (zahl[b.status] || 0) + 1;
    return zahl;
  }

  // The finished stages, one definition for the view „Abgeschlossen“ and the tab of Stellen (#373), with the words
  // of the line „Abgeschlossen: …“ for one and for more.
  const ABGESCHLOSSEN = STAENDE.abgeschlossen;
  // Per finished stage the count with its word, for one and for more, in the app language (#417).
  function zusage(anzahl) {
    const Texte = texts();
    return anzahl === 1 ? Texte.t("{anzahl} Zusage", { anzahl }) : Texte.t("{anzahl} Zusagen", { anzahl });
  }
  function absage(anzahl) {
    const Texte = texts();
    return anzahl === 1 ? Texte.t("{anzahl} Absage", { anzahl }) : Texte.t("{anzahl} Absagen", { anzahl });
  }
  /** The title of the row for new hits on Heute, one in the singular (#557). */
  function neueTrefferTitel(anzahl) {
    const Texte = texts();
    return anzahl === 1 ? Texte.t("1\u00a0neuen Treffer ansehen") : Texte.t("{anzahl}\u00a0neue Treffer ansehen", { anzahl });
  }
  // German says „1 verworfen“ and „3 verworfen“ alike; French agrees in number, so one gets its own text (#417).
  function verworfen(anzahl) {
    const Texte = texts();
    return anzahl === 1 ? Texte.t("1 verworfen") : Texte.t("{anzahl} verworfen", { anzahl });
  }
  function zurueckgezogen(anzahl) {
    const Texte = texts();
    return anzahl === 1 ? Texte.t("1 zurückgezogen") : Texte.t("{anzahl} zurückgezogen", { anzahl });
  }
  const ABGESCHLOSSEN_WORT = { Zusage: zusage, Absage: absage, Verworfen: verworfen, "Zurückgezogen": zurueckgezogen };

  /** „3 Absagen“: a count with the word of its stage, as the line „Abgeschlossen: …“ names it. */
  function abgeschlossenTeil(status, anzahl) {
    const wort = ABGESCHLOSSEN_WORT[status];
    return wort ? wort(anzahl) : `${anzahl} ${status}`;
  }

  /**
   * What „Das steht an“ shows: the first thing to do as the big card, the next few below. Two or more
   * applications that are ready to send (or to enter in the Job-Room, or saved to decide) become one item.
   * Items: { art, eintraege: [{bewerbung, schritt}] } — one entry, or several for a group.
   */
  function stehtAn(zeilen, hoechstens = 4) {
    const zuTun = zeilen.filter(z => !["warten", "fertig"].includes(z.schritt.art));
    const gruppen = [];
    const einzeln = [];
    for (const art of ["abschicken", "rav", "entscheiden"]) {  // saved jobs together are the pass of G38
      const gleiche = zuTun.filter(z => z.schritt.art === art);
      if (gleiche.length >= GRUPPE_AB) gruppen.push({ art, eintraege: gleiche });
    }
    const gruppiert = new Set(gruppen.map(g => g.art));
    for (const z of zuTun) if (!gruppiert.has(z.schritt.art)) einzeln.push({ art: z.schritt.art, eintraege: [z] });
    const alle = [...gruppen, ...einzeln, ...followUps(zeilen)].sort((a, b) => vergleiche(a.eintraege[0], b.eintraege[0]));
    return alle.slice(0, hoechstens);
  }

  /** Each due follow-up as a to-do of its own (#510), also beside an open Job-Room entry of the same application. */
  const followUps = zeilen => zeilen.filter(z => z.schritt.faellig).map(({ bewerbung, schritt }) => ({
    art: "nachfragen",
    eintraege: [{ bewerbung, schritt: { art: "nachfragen", zusatz: schritt.zusatz, faellig: schritt.faellig, firma: bewerbung.firma } }],
  }));

  /** Following up from its date on (#510): due today, or due since its date. */
  function dueText(date, today) {
    const Texte = texts();
    return today ? Texte.t("Nachfragen ist heute fällig, falls noch keine Antwort da ist.")
      : Texte.t("Nachfragen ist seit {datum} fällig, falls noch keine Antwort da ist.", { datum: datum(date) });
  }

  /** What waiting says about following up (#510): by when before its date, due from it on. `t` as for schrittText. */
  function followUpText(date, today, t) {
    if (!date) return "";
    const due = followUpDue(date, today).faellig;
    return due ? dueText(date, due === "heute") : t("bewerbung.warten", { datum: datum(date) });
  }

  /** The same after «Noch keine Antwort» (#490), behind the sentence that names the interview. */
  function interviewFollowUpText(interview, today, t) {
    const date = interviewFollowUp(interview);
    if (!followUpDue(date, today).faellig) return t("heute.antwort.text", { datum: datum(interview), nachfragen: datum(date) });
    return `${t("heute.antwort.war", { datum: datum(interview) })} ${followUpText(date, today, t)}`;
  }

  /**
   * What a step is called, in the list of Bewerbungen and on Heute: { titel, zusatz }. `anzahl` is how many a grouped
   * item stands for; `t(key, values)` gives the text of texte.js in the form of the person.
   */
  function schrittText(schritt, anzahl, t) {
    const Texte = texts();
    switch (schritt.art) {
      case "abschicken": return anzahl > 1
        ? { titel: Texte.t("{anzahl} Bewerbungen abschicken", { anzahl }), zusatz: Texte.t("Formulare sind bereit") }
        : { titel: Texte.t("Abschicken"), zusatz: Texte.t("Formular ist bereit") };
      case "freigeben": return { titel: Texte.t("Anschreiben lesen und freigeben"), zusatz: Texte.t("Entwurf ist fertig") };
      case "unterlagen": return { titel: Texte.t("Unterlagen erstellen"), zusatz: Texte.t("Lebenslauf-PDF fehlt") };
      case "link": return { titel: Texte.t("Link zum Formular eintragen"), zusatz: Texte.t("dann füllt die Erweiterung es aus") };
      case "offen": return { titel: schritt.grund || Texte.t("Bewerbung öffnen"), zusatz: "" };
      case "rav": return anzahl > 1
        ? { titel: Texte.t("{anzahl} Bewerbungen im Job-Room eintragen", { anzahl }), zusatz: Texte.t("fürs RAV") }
        : { titel: Texte.t("Im Job-Room eintragen"), zusatz: Texte.t("fürs RAV") };
      case "gespraech": return schritt.frist ? { titel: t("bewerbung.gespraech"), zusatz: interviewOn(schritt.frist, t) }
        : { titel: t("heute.gespraech.termin"), zusatz: "" };
      case "debrief": return { titel: t("heute.debrief.titel", { firma: schritt.firma || "" }), zusatz: interviewOn(schritt.interview, t) };
      case "entscheiden": return anzahl > 1
        ? { titel: Texte.t("Gemerkte Stellen in einem Durchgang bewerten"), zusatz: t("heute.durchgang.unter") }
        : { titel: Texte.t("Entscheiden"), zusatz: Texte.t("bewerben oder verwerfen") };
      case "nachfragen": return { titel: Texte.t("Nachfragen bei {firma}", { firma: schritt.firma || "" }),
                                  zusatz: dueText(schritt.zusatz, schritt.faellig === "heute") };
      case "warten": return { titel: Texte.t("Antwort abwarten"),
                              zusatz: schritt.zusatz ? Texte.t("nachfragen ab {datum}", { datum: datum(schritt.zusatz) }) : "" };
      default: return { titel: "", zusatz: "" };
    }
  }

  /** „Gespräch am 02.12.2026“, for an apprenticeship „Einladung am …“: an interview date, never a deadline (#490). */
  function interviewOn(iso, t) {
    return iso ? t("heute.gespraech.am", { datum: datum(iso) }) : "";
  }

  /** When a task in Danach is due, under its title: an interview by its date, a deadline as one, else the step's own
   *  words. `t` as for schrittText. */
  function whenText(schritt, t) {
    const Texte = texts();
    if (schritt.art === "gespraech" || schritt.art === "debrief") return interviewOn(schritt.frist || schritt.interview, t);
    if (schritt.frist) return Texte.t("Frist {datum}", { datum: datum(schritt.frist) });
    return schrittText(schritt, 1, t).zusatz;
  }

  // French sets a non-breaking space before a colon; the catalog keeps a plain one, so no raw NBSP sits in a file.
  const NBSP_BEFORE_COLON = [/ :/g, " :"];

  /** «Frist heute, 05.12.2026»: an urgent Job-Room deadline (#511), one text for Sie and du. */
  function jobroomDueText(schritt) {
    const Texte = texts();
    const values = { datum: datum(schritt.bis) };
    const text = { today: () => Texte.t("Frist heute, {datum}", values), tomorrow: () => Texte.t("Frist morgen, {datum}", values),
                   passed: () => Texte.t("Frist war am {datum}", values) }[schritt.jobroomDue];
    return text ? text().replace(...NBSP_BEFORE_COLON) : "";
  }

  /**
   * The meta line of a Job-Room to-do with an urgent deadline, as the parts of a «·» line (#511): the deadline before
   * the companies, the most pressing of a group. A single one names its job only under Danach (`withJob`), as the card
   * has it above the title. null without an urgent deadline.
   */
  function jobroomMeta(eintrag, withJob) {
    const urgent = eintrag?.art === "rav" ? eintrag.eintraege.filter(z => z.schritt.jobroomDue) : [];
    if (!urgent.length) return null;
    const first = [...urgent].sort((a, b) => a.schritt.bis.localeCompare(b.schritt.bis))[0];
    const { bewerbung: b } = eintrag.eintraege[0];
    const names = eintrag.eintraege.length > 1 ? eintrag.eintraege.map(z => z.bewerbung.firma).join(", ")
      : withJob ? [b.stelle, b.firma].filter(Boolean).join(", ") : "";
    return [jobroomDueText(first.schritt), names].filter(Boolean);
  }

  // The company stands in the title, so the texts under it say only when (UI/UX on #490).
  /** The text of the question card after an interview, in the set `satz`. */
  function debriefText(schritt, satz) {
    return texts().text("heute.debrief.text", satz, { datum: datum(schritt.interview) });
  }

  /** What waiting for the reply after an interview says, on the application and wherever its step shows. */
  function waitingText(schritt, satz) {
    return texts().text("heute.antwort.text", satz, { datum: datum(schritt.interview), nachfragen: datum(schritt.zusatz) });
  }

  // What the person answers to „Wie war das Gespräch?“, in the order of the UI/UX ruling (#490); an offer and a
  // rejection are named as their stages.
  const INTERVIEW_ANSWERS = ["waiting", "another", "Zusage", "Absage"];

  /** The answers to a past interview, each { answer, label } in the set `satz` and the app language. */
  function interviewAnswers(satz) {
    const Texte = texts();
    const keys = { waiting: "heute.debrief.keine-antwort", another: "heute.debrief.weiteres" };
    return INTERVIEW_ANSWERS.map(answer => ({
      answer, label: keys[answer] ? Texte.text(keys[answer], satz) : Texte.statusName(answer, satz),
    }));
  }

  /**
   * What an answer does to application `b`: { href } to enter another interview date, else { send, undo } as
   * { route, body } for App.senden. Rückgängig writes back the fields the answer changed, as they were.
   */
  function answerPlan(b, answer, today) {
    if (answer === "another") return { href: `/bewerbung?id=${encodeURIComponent(b.id)}#termin` };
    if (answer === "waiting") {
      return { send: { route: "/api/bewerbung", body: { id: b.id, gespraech_offen_am: today } },
               undo: { route: "/api/bewerbung", body: { id: b.id, gespraech_offen_am: b.gespraech_offen_am || "" } } };
    }
    return { send: { route: "/api/bewerbungen/stand", body: { ids: [b.id], status: answer } },
             undo: { route: "/api/bewerbung", body: { id: b.id, status: b.status, absage_am: b.absage_am || "" } } };
  }

  /** The confirmation line after an answer, in the set `satz`; it comes with «Rückgängig». */
  function answerNotice(b, answer, satz) {
    const Texte = texts();
    if (answer === "waiting") return Texte.text("heute.antwort.notiert", satz, { datum: datum(interviewFollowUp(b.gespraech_am)) });
    return stageDone(1, answer, Texte.statusName(answer, satz), "alle");
  }

  // Changing the stage of several applications at once (#170). A selection is a Set of ids; every change
  // returns a new one. Only the selected rows the view shows count, so a hidden row is never changed by surprise.
  // The views by name, as their tabs show them, in the app language (#417). Text sets, since in French a view is
  // plural („Mises de côté“) while the stage of the same German name is singular.
  function viewLabel(view) {
    const Texte = texts();
    return { gemerkt: Texte.text("uebersicht.ansicht-gemerkt"), beworben: Texte.text("uebersicht.ansicht-beworben"),
             abgeschlossen: Texte.text("uebersicht.ansicht-abgeschlossen") }[view];
  }
  const shownIds = rows => rows.map(z => z.bewerbung.id);
  function applications(count) {
    const Texte = texts();
    return count === 1 ? Texte.t("1 Bewerbung") : Texte.t("{anzahl} Bewerbungen", { anzahl: count });
  }

  function toggleOne(selected, id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  /** Select all in the view; when all of them are selected already, it takes them out again. */
  function toggleAll(selected, rows) {
    const ids = shownIds(rows);
    if (selectionState(selected, rows) === "all") return new Set([...selected].filter(id => !ids.includes(id)));
    return new Set([...selected, ...ids]);
  }

  /** "none", "some" or "all" of the rows the view shows: the state of the checkbox „Alle“. */
  function selectionState(selected, rows) {
    const taken = selectedIds(selected, rows).length;
    if (taken === 0) return "none";
    return taken === rows.length ? "all" : "some";
  }

  /** The ids a change applies to: selected and shown, in the order of the list. */
  function selectedIds(selected, rows) {
    return shownIds(rows).filter(id => selected.has(id));
  }

  /** Without the ids that are no longer in the register, e.g. after Claude changed it. */
  function keepKnown(selected, rows) {
    const known = new Set(shownIds(rows));
    return new Set([...selected].filter(id => known.has(id)));
  }

  /** The bar to change the stage shows only once a row is ticked (#222, UX finding 15), as in mail programs. */
  function showBulkBar(count) {
    return count > 0;
  }

  function selectionLabel(count) {
    const Texte = texts();
    if (count === 0) return Texte.t("Keine ausgewählt");
    return count === 1 ? Texte.t("1 ausgewählt") : Texte.t("{anzahl} ausgewählt", { anzahl: count });
  }

  function stageQuestion(count, stageName) {
    const Texte = texts();
    return Texte.t("{bewerbungen} auf „{stand}“ setzen?", { bewerbungen: applications(count), stand: stageName });
  }

  function viewOfStage(stage) {
    return Object.keys(STAENDE).find(view => STAENDE[view].includes(stage)) || "alle";
  }

  /** The status line after the change; it says where the rows went when they left the view. */
  function stageDone(count, stage, stageName, view) {
    const Texte = texts();
    const words = { bewerbungen: applications(count), stand: stageName };
    const target = viewOfStage(stage);
    if (view === "alle" || target === view || !viewLabel(target)) {
      return count === 1 ? Texte.t("1 Bewerbung auf „{stand}“ gesetzt.", words) : Texte.t("{bewerbungen} auf „{stand}“ gesetzt.", words);
    }
    const moved = { ...words, ansicht: viewLabel(target) };
    return count === 1
      ? Texte.t("{bewerbungen} auf „{stand}“ gesetzt. Sie steht jetzt unter „{ansicht}“.", moved)
      : Texte.t("{bewerbungen} auf „{stand}“ gesetzt. Sie stehen jetzt unter „{ansicht}“.", moved);
  }

  const logik = { neueTrefferTitel, ANSICHTEN, STANDARD_ANSICHT, NACHFRAGEN_NACH_TAGEN, ABGESCHLOSSEN, ABGESCHLOSSEN_WORT, datum, plusTage, naechsterSchritt, afterSending,
                  mitSchritten, grundSchritte, gefiltert, ansichtenZaehlen, gueltigeAnsicht, sortiert, naechsteSortierung, gueltigeSortierung,
                  abgeschlossenZaehlen, abgeschlossenTeil, stehtAn,
                  toggleOne, toggleAll, selectionState, selectedIds, keepKnown, showBulkBar, selectionLabel, stageQuestion, viewOfStage, viewLabel,
                  stageDone, schrittText, whenText, interviewAnswers, todayIso, debriefText, waitingText, answerPlan, answerNotice,
                  interviewFollowUp, followUpText, interviewFollowUpText, jobroomMeta, UNDO_MS };
  if (typeof module !== "undefined") module.exports = logik;
  else global.UebersichtLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
