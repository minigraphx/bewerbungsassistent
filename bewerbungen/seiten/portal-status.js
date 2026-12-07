"use strict";
// What a portal's answer means, for every page that shows it (#507, UI/UX 5.12.2026): the extension stores an HTTP
// status as «Antwort 500» (erweiterung/portals/common.js), older versions too, in German. Pages show it as a sentence
// in the app language that names the portal, chosen by the class of the code: on Stellen in a portal's problem line,
// on the application page, in the pass and on a hit where an ad text could not be loaded (text_fehlt). Other reasons
// of a portal's run are the extension's own words and stay as they come; in French the app sets «portal : reason» itself. No DOM.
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

  /**
   * Why a portal's run ended early, from the extension's code (#520): one catalog sentence per code, the general one
   * for any other value, so no raw reason text of the extension reaches the page.
   */
  function reasonSentence(portal, code) {
    const values = { portal };
    if (code === "timeout") return Texte.t("Die Seite von {portal} hat zu lange nicht geantwortet.", values);
    if (code === "seite-geaendert") return Texte.t("Die Seite von {portal} hat sich verändert; die App konnte dort nicht fertig suchen.", values);
    return Texte.t("Die Suche auf {portal} hat nicht geklappt.", values);
  }

  /** The text as a sentence: a full stop unless it ends in one, or in «!» or «?». */
  const asSentence = text => (!text || SENTENCE_END.test(text) ? text : `${text}.`);

  /** A reason after its portal's name, «jobs.ch: …», in French «jobs.ch : …». */
  const prefixed = (portal, reason) => `${portal}${texts().sprache() === "fr" ? FRENCH_COLON : ":"} ${reason}`;

  /** One reason the portal gave: a status becomes its sentence, followed by what came after it; any other reason stays. */
  function reason(portal, text) {
    const found = STATUS.exec(text);
    if (!found) return asSentence(prefixed(portal, text));
    return [sentence(portal, Number(found[1])), asSentence(found[2] || "")].filter(Boolean).join(" ");
  }

  /**
   * A portal's problem as the page shows it, ending as a sentence. The extension starts each reason with
   * «<portal>: », the key it stores the portal by, so the text splits at exactly that; what stands before the first
   * one stays as it is. The sentences name the portal by `name`, as the app names it (search_plan.PORTAL_NAMES).
   */
  function problem(portal, text, name = portal) {
    const head = `${portal}: `;
    const [before, ...reasons] = String(text).trim().split(head);
    return [asSentence(before.trim()), ...reasons.map(part => reason(name, part.trim()))].filter(Boolean).join(" ");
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

  const status = { sentence, reasonSentence, problem, missingReason, asSentence };
  if (typeof module !== "undefined") module.exports = status;
  else global.PortalStatus = status;
})(typeof window !== "undefined" ? window : globalThis);
