"use strict";
// What a portal's answer means, for every page that shows it (#507, UI/UX 5.12.2026): the extension stores an HTTP
// status as «Antwort 500» (erweiterung/portals/common.js), older versions too, in German. Pages show it as a sentence
// in the app language that names the portal, chosen by the class of the code: on Stellen in a portal's problem line,
// on the application page, in the pass and on a hit where an ad text could not be loaded (text_fehlt). Other reasons
// of a portal's run come as codes (#520 `grund`, #547 `notizen`) and read as catalog sentences; text the extension
// still sends (older versions, the app's own messages) stays as it comes; in French the app sets «portal : reason».
// On Stellen a portal's line starts with the portal (#578, UI/UX 10.12.2026), so its sentences say «die Seite» instead
// and never name it again; only the sentences for a missing ad text name the portal. No DOM.
(function (global) {
  // Loaded before this file on every page; required in the tests.
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };
  const STATUS = /^Antwort (\d{3})(?:\s+([\s\S]*))?$/;
  const SENTENCE_END = /[.!?]$/;
  const FRENCH_COLON = " :";
  const TOO_MANY_REQUESTS = 429;
  const REFUSED = [401, 403];
  const NOT_FOUND = [404, 410];
  const SERVER_ERRORS = [500, 599];

  /** The sentence for a portal's status code, by its class. */
  function sentence(portal, code) {
    const values = { portal, code };
    if (code >= SERVER_ERRORS[0] && code <= SERVER_ERRORS[1]) return Texte.t("Die Seite von {portal} hat gerade ein Problem (Fehler {code}).", values);
    if (code === TOO_MANY_REQUESTS) return Texte.t("{portal} lässt gerade keine weiteren Anfragen zu (Fehler 429).", values);
    if (REFUSED.includes(code)) return Texte.t("{portal} hat die Anfrage abgelehnt (Fehler {code}).", values);
    if (NOT_FOUND.includes(code)) return Texte.t("{portal} hat die Seite nicht gefunden (Fehler {code}).", values);
    return Texte.t("{portal} hat mit Fehler {code} geantwortet.", values);
  }

  /** The sentence for a status code in a portal's line, which names the portal already (#578). */
  function siteSentence(code) {
    const values = { code };
    if (code >= SERVER_ERRORS[0] && code <= SERVER_ERRORS[1]) return Texte.t("Die Seite hat gerade ein Problem (Fehler {code}).", values);
    if (code === TOO_MANY_REQUESTS) return Texte.t("Die Seite lässt gerade keine weiteren Anfragen zu (Fehler 429).");
    if (REFUSED.includes(code)) return Texte.t("Die Seite hat die Anfrage abgelehnt (Fehler {code}).", values);
    if (NOT_FOUND.includes(code)) return Texte.t("Die Seite hat die Adresse nicht gefunden (Fehler {code}).", values);
    return Texte.t("Die Seite hat mit Fehler {code} geantwortet.", values);
  }

  /**
   * Why a portal's run ended early, from the extension's code (#520): one catalog sentence per code, the general one
   * for any other value, so no raw reason text of the extension reaches the page.
   */
  function reasonSentence(code) {
    if (code === "timeout") return Texte.t("Die Seite hat zu lange nicht geantwortet.");
    if (code === "seite-geaendert") return Texte.t("Die Seite hat sich verändert; die App konnte dort nicht fertig suchen.");
    return Texte.t("Die Suche hat nicht geklappt.");
  }

  /** Why a portal's run ended early after it returned `anzahl` hits (#578): «4 Treffer, dann …». */
  function stoppedAfter(code, anzahl) {
    const values = { anzahl };
    if (code === "timeout") {
      return counted(anzahl, () => Texte.t("1\u00a0Treffer, dann hat die Seite zu lange nicht geantwortet."),
        () => Texte.t("{anzahl}\u00a0Treffer, dann hat die Seite zu lange nicht geantwortet.", values));
    }
    if (code === "seite-geaendert") {
      return counted(anzahl, () => Texte.t("1\u00a0Treffer, dann hat sich die Seite verändert; die App konnte dort nicht fertig suchen."),
        () => Texte.t("{anzahl}\u00a0Treffer, dann hat sich die Seite verändert; die App konnte dort nicht fertig suchen.", values));
    }
    return counted(anzahl, () => Texte.t("1\u00a0Treffer, dann ging die Suche nicht weiter."),
      () => Texte.t("{anzahl}\u00a0Treffer, dann ging die Suche nicht weiter.", values));
  }

  // Notes of one search (#547): no ad and no site note, so `notes` words them last
  const QUERY_NOTES = ["abgebrochen", "rueckfall", "beruf-unbekannt", "ort-unbekannt", "aeltere-app", "unbekannt"];
  // Notes that count ads or searches left for later (#556), as run_notes.COUNTED: with these alone nothing failed
  const COUNTED_NOTES = ["spaeter", "ohne-text", "nicht-geladen", "seite-spaeter", "ausgelassen"];

  /** A counted note: one ad has its own catalog key, as «1 Tage» has (#547). */
  const counted = (anzahl, one, many) => (anzahl === 1 ? one() : many());

  /** The sentence of a note of a search, or undefined for a code that is none. */
  function queryNote(note, values) {
    switch (note.code) {
      case "abgebrochen": return Texte.t("Suche abgebrochen.");
      case "rueckfall": return Texte.t("Die gründliche Suche ging diesmal nicht. Gefunden wurden nur Inserate, die den Suchbegriff genau so enthalten.");
      case "beruf-unbekannt": return Texte.t("Den Beruf „{wert}“ kennt die Seite nicht unter diesem Namen.", values);
      case "ort-unbekannt": return Texte.t("Den Ort „{wert}“ kennt die Seite nicht.", values);
      case "aeltere-app": return Texte.t("Die Erweiterung ist neuer als die App und sucht darum diesmal nicht auf jobscout24. Nach dem nächsten Update der App geht es wieder.");
      default: return Texte.t("Eine Suche hat nicht geklappt.");
    }
  }

  /** The sentence of a note about the ads of a run. */
  function adNote(note, values) {
    switch (note.code) {
      case "spaeter": return counted(values.anzahl, () => Texte.t("1\u00a0weiteres neues Inserat kommt bei der nächsten Suche dran."),
        () => Texte.t("{anzahl}\u00a0weitere neue Inserate kommen bei der nächsten Suche dran.", values));
      case "ohne-text": return counted(values.anzahl, () => Texte.t("1\u00a0Inserat ohne lesbaren Text."),
        () => Texte.t("{anzahl}\u00a0Inserate ohne lesbaren Text.", values));
      case "nicht-geladen": return counted(values.anzahl, () => Texte.t("1\u00a0Inserat nicht geladen, es kommt bei der nächsten Suche wieder."),
        () => Texte.t("{anzahl}\u00a0Inserate nicht geladen, sie kommen bei der nächsten Suche wieder.", values));
      case "seite-spaeter": return counted(values.anzahl, () => Texte.t("1\u00a0Inserat kommt bei der nächsten Suche dran."),
        () => Texte.t("{anzahl}\u00a0Inserate kommen bei der nächsten Suche dran.", values));
      default: return siteNote(note, values);
    }
  }

  /** The sentence of a note about a portal or a further site as a whole. */
  function siteNote(note, values) {
    switch (note.code) {
      case "ausgesetzt": return Texte.t("Die Seite liefert gerade für jede Suche dieselben Stellen. Die App sucht dort darum vorerst nicht; die anderen Portale suchen normal weiter.");
      case "ausgelassen": return counted(values.anzahl, () => Texte.t("1\u00a0Suche ausgelassen (höchstens {hoechstens}).", values),
        () => Texte.t("{anzahl}\u00a0Suchen ausgelassen (höchstens {hoechstens}).", values));
      case "nichts-gefunden": return Texte.t("Hier wurden keine Stellen gefunden. Bitte im Browser die Seite mit den offenen Stellen öffnen und deren Adresse eintragen.");
      case "ohne-begriffe": return Texte.t("Im Suchprofil fehlen Suchbegriffe für diese Adresse.");
      case "zugriff-fehlt": return Texte.t("Zugriff fehlt. Eine Seite der Erweiterung fragt danach; nach dem Erlauben nochmals suchen.");
      case "anmeldung": return Texte.t("Die Seite verlangt eine Anmeldung. Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen.");
      case "pruefung": return Texte.t("Die Seite verlangt eine Prüfung (CAPTCHA). Das braucht einen eigenen Schritt: Seite selbst öffnen, danach nochmals suchen.");
      case "weiterleitung": return Texte.t("Die Seite leitet auf eine andere Seite weiter ({host}), zum Beispiel zu einer Anmeldung. Die Suche dort hört hier auf. Ist das die richtige Seite, bitte deren Adresse eintragen.", values);
      default: return undefined;
    }
  }

  /**
   * A portal's run notes (`notizen`, #547) as sentences in the app language, for its line: a status as its sentence,
   * any code the page does not know as a search that did not work.
   */
  function notes(notizen) {
    return (Array.isArray(notizen) ? notizen : []).map((note) => {
      const values = { ...note };
      if (note.code === "status" && Number.isInteger(note.status)) return siteSentence(note.status);
      const said = QUERY_NOTES.includes(note.code) ? undefined : adNote(note, values);
      return said === undefined ? queryNote(note, values) : said;
    });
  }

  /** The text as a sentence: a full stop unless it ends in one, or in «!» or «?». */
  const asSentence = text => (!text || SENTENCE_END.test(text) ? text : `${text}.`);

  // fr: a sentence after «portal : » starts in lower case unless its first word is a name (Job-Room, ORP; UI/UX on #547)
  const lowerFirst = text => (/^\p{Lu}[\p{Ll}'’]*(?=[\s,.;:!?]|$)/u.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

  /** A reason after its portal's name, «jobs.ch: …», in French «jobs.ch : …». */
  const prefixed = (portal, reason) => `${portal}${texts().sprache() === "fr" ? FRENCH_COLON : ":"} ${reason}`;

  /** A catalog sentence after its portal's name; in French in lower case. A text the extension or the app wrote
   * keeps its words (#507), so a German noun of an older run is never lowered. */
  const prefixedSentence = (portal, sentence) => prefixed(portal, texts().sprache() === "fr" ? lowerFirst(sentence) : sentence);

  /** Whether a portal's notes are only counted ones (#556): such a line is a note, never a failed search. */
  const onlyCounted = notizen => Array.isArray(notizen) && notizen.length > 0
    && notizen.every(note => COUNTED_NOTES.includes(note?.code));

  /** A catalog sentence after its portal's name, «ictjobs: 3 weitere neue Inserate …» (#556). */
  const named = (portal, line) => prefixedSentence(portal, line);

  // A part of a portal's line: a catalog sentence, or text the extension or the app wrote (`own`, kept as it came, #507)
  const catalogPart = text => ({ text, own: false });
  const ownPart = text => ({ text, own: true });

  /** One reason the portal gave: a status becomes its sentence, followed by what came after it; any other reason stays. */
  function reasonParts(text) {
    const found = STATUS.exec(text);
    if (!found) return [ownPart(asSentence(text))];
    return [catalogPart(siteSentence(Number(found[1]))), ownPart(asSentence(found[2] || ""))];
  }

  /**
   * A portal's problem text as the parts of its line, each ending as a sentence. The extension starts each reason with
   * «<portal>: », the key it stores the portal by, so the text splits at exactly that, and the line names the portal
   * once in front (#578); what stands before the first one stays as it is.
   */
  function problemParts(portal, text) {
    const [before, ...reasons] = String(text).trim().split(`${portal}: `);
    return [ownPart(asSentence(before.trim())), ...reasons.flatMap(part => reasonParts(part.trim()))].filter(part => part.text);
  }

  /**
   * A portal's line on Stellen (#578): «{name}: » + the first part + the rest, so the portal is named once. In French
   * only a catalog sentence right after the colon starts in lower case; every later sentence keeps its capital.
   */
  function line(name, parts) {
    const [first, ...rest] = parts.filter(part => part.text);
    if (!first) return "";
    const head = first.own ? prefixed(name, first.text) : prefixedSentence(name, first.text);
    return [head, ...rest.map(part => part.text)].join(" ");
  }

  /**
   * Why an ad text is missing (text_fehlt of the app): a portal's status (`status`, a number) as its sentence, then
   * the next try; any other reason as the app words it. Never the extension's own words (#527): the app keeps those
   * in its log. The app hands each job out again at its next start (routes_missing_ads.hand_out), and the extension
   * asks once per start (erweiterung/background.js fetchAdsAtStart), so the sentence says when.
   */
  function missingReason(missing) {
    if (!missing) return "";
    if (!Number.isInteger(missing.status)) return missing.grund;
    return `${sentence(missing.portal, missing.status)} ${Texte.t("Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.")}`;
  }

  const status = { sentence, siteSentence, reasonSentence, stoppedAfter, problemParts, notes, line, catalogPart, missingReason,
    asSentence, lowerFirst, onlyCounted, named };
  if (typeof module !== "undefined") module.exports = status;
  else global.PortalStatus = status;
})(typeof window !== "undefined" ? window : globalThis);
