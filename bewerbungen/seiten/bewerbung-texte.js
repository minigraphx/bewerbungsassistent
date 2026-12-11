"use strict";
// The words of the application page (#427, G10): what bewerbung.js says about one application, in the app language
// through Texte. No DOM; loaded before bewerbung.js and required in the tests. Data such as firm, job, file names and
// the AI's own words stay as they come; stored values (kinds of dispatch, states of a requirement) are looked up by
// their stored German name, and an unknown one shows as stored. Dates come formatted by the page.
(function (global) {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };
  const aus = (namen, wert) => (namen[wert] ? namen[wert]() : wert);

  const STEP_NAMES = {
    lebenslauf: () => Texte.t("Lebenslauf"), anschreiben: () => Texte.t("Anschreiben"), pruefen: () => Texte.t("Prüfen"),
    abschicken: () => Texte.t("Abschicken"), festhalten: () => Texte.t("Festhalten"),
  };
  const FORM_FILES = {
    lebenslauf: () => Texte.t("Lebenslauf"), anschreiben: () => Texte.t("Anschreiben"), zertifikate: () => Texte.t("Zertifikate"),
    unterlagen: () => Texte.t("Unterlagen (gemeinsames PDF)"), nachweise: () => Texte.t("Nachweise (gemeinsames PDF)"),
  };
  // A file kept with the dispatch, by the part it went out as (versand.py). German has always shown the stored part,
  // so each key is the line as German wrote it, and French and English name the part as form_copy.LABELS does.
  const SENT_FILES = {
    lebenslauf: datei => Texte.t("lebenslauf: {datei}", { datei }), anschreiben: datei => Texte.t("anschreiben: {datei}", { datei }),
    dossier: datei => Texte.t("dossier: {datei}", { datei }), zertifikate: datei => Texte.t("zertifikate: {datei}", { datei }),
    unterlagen: datei => Texte.t("unterlagen: {datei}", { datei }), nachweise: datei => Texte.t("nachweise: {datei}", { datei }),
  };
  // The kinds of dispatch as stored (register.JOBROOM_ART), capitalised at the start of a sentence.
  const KIND_SENTENCE = {
    "elektronisch": () => Texte.t("Elektronisch"), "schriftlich": () => Texte.t("Schriftlich"),
    "persönlich": () => Texte.t("Persönlich"), "telefonisch": () => Texte.t("Telefonisch"),
  };
  // The state of a requirement as the AI review stores it (ai/letter_review.py).
  const REQUIREMENT_STATES = {
    "abgedeckt": () => Texte.t("abgedeckt"), "fehlt": () => Texte.t("fehlt"), "überdehnt": () => Texte.t("überdehnt"),
  };

  // Job-Room has its labels in German and French; in another app language the German label is what goes in, so its
  // meaning stands beside it (#493).
  const JOBROOM_LANGUAGES = ["de", "fr"];
  const MEANING = "jobroom.bedeutung.";
  /** A text of the Job-Room panel as Job-Room shows it, and its meaning where Job-Room does not speak the app language. */
  const jobroomLabel = (set, t) => ({ text: t(set),
    gloss: JOBROOM_LANGUAGES.includes(texts().sprache()) ? "" : t(set.replace("jobroom.", MEANING)) });

  /** Each row of the panel: its field and its name; Job-Room asks for an interview apart from the result. */
  const jobroomFields = t => [["datum", Texte.t("Datum")], ["arbeitgeber", Texte.t("Arbeitgeber")], ["adresse", Texte.t("Adresse")],
    ["kontaktperson", Texte.t("Kontaktperson")], ["kontakt", Texte.t("Telefon / E-Mail")], ["stelle", Texte.t("Stelle")],
    ["pensum", Texte.t("Pensum")], ["art", Texte.t("Art")], ["ergebnis", Texte.t("Ergebnis")],
    ["vorstellungsgespraech", t("jobroom.gespraech")], ["rav_zuweisung", Texte.t("Zuweisung des RAV")]];

  // A value of the Job-Room details by its field and stored German value; the set says it as Job-Room does. Job-Room
  // has no result for an interview (register.jobroom_ergebnis gives one), so that result is still open there.
  const JOBROOM_VALUES = {
    art: { "elektronisch": "jobroom.art.elektronisch", "schriftlich": "jobroom.art.schriftlich",
           "persönlich": "jobroom.art.persoenlich", "telefonisch": "jobroom.art.telefonisch" },
    ergebnis: { "offen": "jobroom.ergebnis.offen", "Vorstellungsgespräch": "jobroom.ergebnis.offen",
                "Anstellung": "jobroom.ergebnis.anstellung", "Absage": "jobroom.ergebnis.absage" },
    pensum: { "Vollzeit": "jobroom.pensum.vollzeit", "Teilzeit": "jobroom.pensum.teilzeit" },
  };
  const JOBROOM_YES_NO = { true: "jobroom.ja", false: "jobroom.nein" };
  /** The value to copy into Job-Room and its meaning; one the page does not know shows as stored, without one. */
  function jobroomValue(key, wert, t) {
    const set = typeof wert === "boolean" ? JOBROOM_YES_NO[wert] : (JOBROOM_VALUES[key] || {})[wert];
    return set ? jobroomLabel(set, t) : { text: wert, gloss: "" };
  }

  function gradeWord(note) {
    return note >= 5.5 ? Texte.t("passt sehr gut") : note >= 4.5 ? Texte.t("passt gut") : note >= 4 ? Texte.t("passt knapp")
      : Texte.t("passt wenig");
  }

  /** A draft: one statement without evidence and more have sets of their own, for the verb in French and English. */
  function approvalText(c) {
    if (!c.offen) return c.t("bewerbung.freigeben");
    return c.offen === 1 ? c.t("bewerbung.freigeben-offen-eins") : c.t("bewerbung.freigeben-offen", { anzahl: c.offen });
  }

  // From the follow-up day on, the waiting card says to follow up (UI/UX ruling on #510).
  const waitingTitle = c => (c.faellig ? Texte.t("Nachfragen") : Texte.t("Antwort abwarten"));

  // Title and text of the card „Nächster Schritt“ by its kind; `c` holds the page's text sets (`t`), the firm, the
  // number of open statements and the dates as the page writes them. Kinds that other modules word are not here.
  const CARDS = {
    inserat: c => [Texte.t("Inseratstext einfügen"), c.t("bewerbung.inserat")],
    variante: () => [Texte.t("Lebenslauf-Variante wählen"),
      Texte.t("Es gibt mehrere Varianten des Lebenslaufs. «Variante vorschlagen» vergleicht sie mit dem Inserat.")],
    freigeben: c => [Texte.t("Anschreiben lesen und freigeben"), approvalText(c)],
    entwerfen: c => [c.t("bewerbung.ki-entwerfen"),
      Texte.t("Die KI entwirft das Anschreiben aus dem Inserat und den Angaben. Jede Aussage nennt ihren Beleg; was sich nicht belegen lässt, kommt nicht in den Brief.")],
    // drafts off in the settings (G134, #599): the card says so instead of «not set up»
    eigenes: c => [Texte.t("Anschreiben hinzufügen"), c.t({ aus: "bewerbung.eigenes-ki-aus", entwuerfe: "bewerbung.eigenes-entwuerfe-aus" }[c.entwuerfeAus]
      || "bewerbung.eigenes")],
    bestaetigen: () => [Texte.t("Unterlagen ansehen"),
      Texte.t("Die Prüfung meldet etwas am Satz der PDFs, mit Dokument und Seite. Erst nach «So lassen» öffnet sich ein Formular.")],
    formular: c => [Texte.t("Formular bei {firma} ausfüllen", { firma: c.firma }), c.t("bewerbung.formular")],
    versand: c => [Texte.t("Abschicken und festhalten"), c.t("bewerbung.versand")],
    jobroom: c => [Texte.t("Im Job-Room eintragen"), c.t("bewerbung.jobroom")],
    // c.nachfragen: what following up is, by date; c.faellig: whether it is due (BewerbungLogik.waitingCard, #510)
    warten: c => [waitingTitle(c), c.nachfragen || Texte.t("Die Antwort lässt sich unten eintragen, sobald sie kommt.")],
    // after «Noch keine Antwort» on Heute (#490), in the words of the step there
    antwort: c => [waitingTitle(c), c.nachfragen],
    // The title as the list and Heute word it (#491): without a date the step is to enter it.
    gespraech: c => [c.gespraech ? c.t("bewerbung.gespraech") : c.t("heute.gespraech.termin"), c.gespraech
      ? Texte.t("Termin am {datum}. Inserat und Anschreiben stehen auf dieser Seite.", { datum: c.gespraech })
      : Texte.t("Den Termin bei den Angaben eintragen, dann steht er hier und in der Übersicht.")],
    // A past interview without an answer (#490): the question of Heute, the company only in the apprenticeship title
    debrief: c => [c.t("heute.debrief.titel", { firma: c.firma }), c.t("heute.debrief.text", { datum: c.gespraech })],
    // c.abgeschlossen: the closed line (StandMenuLogik.closedLine, #486); a rejection and an offer keep their sentence
    abgeschlossen: c => [c.abgeschlossen, CLOSED_TEXTS[c.status] ? CLOSED_TEXTS[c.status](c) : ""],
  };
  const CLOSED_TEXTS = {
    Absage: c => c.t("bewerbung.absage"),
    Zusage: () => Texte.t("Die Unterlagen dieser Bewerbung bleiben gespeichert."),
  };

  function cvFact(b, daten) {
    if (b.variante) return Texte.t("Variante {name}", { name: b.variante });
    if (daten.eigener_lebenslauf) return Texte.t("eigenes PDF");
    return daten.varianten.length ? Texte.t("noch keine Variante") : Texte.t("ganzer Lebenslauf");
  }

  function approvalState(freigabe, am) {
    return freigabe.freigegeben ? Texte.t("Freigegeben am {datum}. Eine Änderung am Text hebt die Freigabe auf.", { datum: am })
      : Texte.t("Noch nicht freigegeben. Erst mit der Freigabe öffnet die Erweiterung das Formular.");
  }

  /** „1 von 2 Anforderungen belegt, 1 Aussage ohne Beleg“: a count of 1 has keys of its own for French and English. */
  function reviewCount(belegt, anzahl, offen) {
    const anforderungen = anzahl === 1 ? (belegt ? Texte.t("1 von 1 Anforderungen belegt") : Texte.t("0 von 1 Anforderungen belegt"))
      : belegt === 1 ? Texte.t("1 von {anzahl} Anforderungen belegt", { anzahl })
        : Texte.t("{belegt} von {anzahl} Anforderungen belegt", { belegt, anzahl });
    const aussagen = offen === 1 ? Texte.t("1 Aussage ohne Beleg") : Texte.t("{anzahl} Aussagen ohne Beleg", { anzahl: offen });
    return `${anforderungen}, ${aussagen}`;
  }

  const reviewFoot = am => Texte.t("Prüfung der KI vom {datum}. Eine Einschätzung, kein Urteil: Die KI kann sich irren.", { datum: am });
  const changedElsewhere = () => Texte.t("Diese Bewerbung wurde inzwischen auch anderswo geändert. Die Eingaben bleiben stehen, und gespeichert werden nur die geänderten Felder.");
  const requirementLine = r => Texte.t("{anforderung}: {stand}", { anforderung: r.requirement, stand: aus(REQUIREMENT_STATES, r.status) });

  function letterState(daten, b) {
    const freigabe = daten.anschreiben_freigabe || {};
    if (daten.eigenes_anschreiben) return Texte.t("Für diese Bewerbung gilt das hochgeladene PDF.");
    if (b.versand) return Texte.t("Das Anschreiben ist mit der Bewerbung versendet.");
    if (daten.anschreiben_text) return freigabe.freigegeben ? Texte.t("Freigegebener Entwurf:") : Texte.t("Entwurf, bitte lesen:");
    return daten.hat_anschreiben ? Texte.t("Ein Anschreiben ist vorhanden.") : Texte.t("Noch kein Anschreiben.");
  }

  function endingHint(ende) {
    if (!ende) return "";
    return ende.stand === "Verworfen" ? Texte.t("Nicht bewerben: Die Bewerbung bleibt mit dem Stand „Verworfen“ in der Liste.")
      : Texte.t("Die Bewerbung nicht weiterverfolgen: Sie bleibt mit dem Stand „Zurückgezogen“ in der Liste.");
  }

  function withoutVariant(d) {
    if (d.eigener_lebenslauf_da) return Texte.t("– eigener Lebenslauf –");
    return d.varianten.length ? Texte.t("– keine –") : Texte.t("– ganzer Lebenslauf –");
  }

  const ravState = am => (am ? Texte.t("Im Job-Room eingetragen am {datum}.", { datum: am }) : Texte.t("Noch nicht im Job-Room eingetragen."));
  const ravButton = eingetragen => (eingetragen ? Texte.t("Zurücksetzen") : Texte.t("Als eingetragen markieren"));

  /** The files a form got in another version, or "" when it got the current ones. */
  function formVersion(arten) {
    if (!arten.length) return "";
    return Texte.t("Das Formular im Browser hat eine andere Fassung bekommen: {dateien}. Ohne Häkchen wird die aktuelle festgehalten.",
      { dateien: arten.map(art => aus(FORM_FILES, art)).join(", ") });
  }

  /** „Elektronisch. Diese Fassung …“; a kind the page does not know, capitalised as stored. */
  function sentVersion(art) {
    const satz = KIND_SENTENCE[art] ? KIND_SENTENCE[art]() : `${art[0].toUpperCase()}${art.slice(1)}`;
    return Texte.t("{art}. Diese Fassung ist fest gespeichert und ändert sich nicht mehr.", { art: satz });
  }

  /** After recording: one remark from the server and more have sets of their own; the remarks come as the server words them. */
  function recorded(hinweise, t) {
    if (!hinweise.length) return Texte.t("Versand erfasst. Die verschickte Fassung bleibt gespeichert.");
    return t(hinweise.length === 1 ? "versand.erfasst-hinweis" : "versand.erfasst-hinweise", { hinweise: hinweise.join(" · ") });
  }

  /**
   * What the card «Stellentext» says about a missing ad text (G37, #527): a failed load is a warning line of its own,
   * worded by `reason` (PortalStatus.missingReason, a status as on Stellen); the grey hint then only says what to do,
   * else it gives the reason first. The page names its own field «below»; without a link only pasting is left.
   */
  function missingAd(fehlt, withLink, reason) {
    if (!fehlt) return { warning: "", hint: "" };
    const way = withLink ? Texte.t("Das Inserat öffnen und mit der Erweiterung speichern oder den Text unten einfügen.")
      : Texte.t("Den Text des Inserats unten einfügen.");
    const warning = fehlt.warnung ? reason(fehlt) : "";
    return { warning, hint: warning ? way : `${fehlt.grund} ${way}` };
  }

  const texte = {
    missingAd, jobroomFields, jobroomValue, gradeWord, cvFact, approvalState, reviewCount, reviewFoot, changedElsewhere, requirementLine, letterState, endingHint, withoutVariant,
    ravState, ravButton, formVersion, sentVersion, recorded,
    stepName: id => aus(STEP_NAMES, id),
    // A part the page does not know shows as stored.
    sentFile: (art, datei) => (SENT_FILES[art] ? SENT_FILES[art](datei) : `${art}: ${datei}`),
    card: (art, c) => CARDS[art](c),
  };
  if (typeof module !== "undefined") module.exports = texte;
  else global.BewerbungTexte = texte;
})(typeof window !== "undefined" ? window : globalThis);
