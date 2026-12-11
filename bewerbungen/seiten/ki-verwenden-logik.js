"use strict";
// «KI verwenden» under Einstellungen (G134, #598, UI/UX ruling 11.12.2026), without DOM so it can be tested: the nine
// features in the order of the work, their names, what each choice sends to POST /api/ki/einstellungen and the one
// status line after it. The server (ai_settings.py) decides what «Benutzerdefiniert» starts from; the page only says it.
(function (global) {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);

  const ON = "an";
  const OFF = "aus";
  const CUSTOM = "benutzerdefiniert";
  const MODES = Object.freeze([ON, OFF, CUSTOM]);
  // The keys of ai_settings.FEATURES in the order of the work: from the first details to the questions afterwards
  const FEATURES = Object.freeze(["vorbefuellen", "suche", "bewerten", "entwuerfe", "anschreiben_pruefen", "lebenslauf",
    "formulare", "weitere_seiten", "fragen"]);
  // Reading other sites needs an own API key (routes_sites.py); without one its box is a line of text
  const OWN_KEY_ONLY = "weitere_seiten";
  // The anchor of the card «KI-Funktionen» under «Erweitert»; its heading takes the focus
  const FEATURES_ANCHOR = "ki-funktionen";

  /** The name of a feature in the app language, as the card «KI-Funktionen» and the status lines show it. */
  function name(key) {
    const Texte = texts();
    return {
      vorbefuellen: Texte.t("Angaben vorbefüllen"), suche: Texte.t("Suche verbessern"), bewerten: Texte.t("Stellen bewerten"),
      entwuerfe: Texte.t("Entwürfe für Anschreiben und Dossier"), anschreiben_pruefen: Texte.t("Anschreiben prüfen"),
      lebenslauf: Texte.t("Vorschläge für den Lebenslauf"), formulare: Texte.t("Formulare ausfüllen"),
      weitere_seiten: Texte.t("Weitere Seiten"), fragen: Texte.t("Fragen an die KI"),
    }[key];
  }

  const modeOf = state => (MODES.includes(state?.ki_einstellungen?.modus) ? state.ki_einstellungen.modus : OFF);
  const isOn = (state, key) => state?.funktionen?.[key] === true;
  // The features this person can use: without an own key «Weitere Seiten» has no box, so it is in no count either
  // (UI/UX, 11.12.2026: the count says what the person sees)
  const usable = ownKey => FEATURES.filter(key => key !== OWN_KEY_ONLY || ownKey);
  const counted = (state, ownKey) => {
    const keys = usable(ownKey);
    return { anzahl: keys.filter(key => isOn(state, key)).length, gesamt: keys.length };
  };

  /** What the two cards show for a state of GET /api/ki/status or of the answer after saving. */
  function view(state, { ownKey = false, consent = false } = {}) {
    const mode = modeOf(state);
    const { anzahl, gesamt } = counted(state, ownKey);
    return {
      mode,
      boxes: FEATURES.map(key => ({ key, checked: isOn(state, key), box: key !== OWN_KEY_ONLY || ownKey })),
      count: anzahl,
      total: gesamt,
      consentNeeded: mode !== OFF && !consent,
      consentKept: mode === OFF && consent,
    };
  }

  /** The body that chooses a mode; «Benutzerdefiniert» without a list brings back the saved set (ai_settings._chosen). */
  const modeBody = mode => ({ modus: mode });

  /** The body after a box changed: «Benutzerdefiniert» with what is on now, the one feature turned. */
  function toggleBody(state, key, on) {
    const off = FEATURES.filter(other => (other === key ? !on : !isOn(state, other)));
    return { modus: CUSTOM, ausgeschaltet: off };
  }

  /** «{anzahl} von {gesamt} Funktionen an.» of the usable features, with its own text for none and one so French and
   *  English agree. */
  function countLine(state, { ownKey = false } = {}) {
    const Texte = texts();
    const werte = counted(state, ownKey);
    if (werte.anzahl === 0) return Texte.t("0 von {gesamt} Funktionen an.", werte);
    if (werte.anzahl === 1) return Texte.t("1 von {gesamt} Funktionen an.", werte);
    return Texte.t("{anzahl} von {gesamt} Funktionen an.", werte);
  }

  /** The status line after a mode was saved. */
  function modeLine(state, { ownKey = false } = {}) {
    const Texte = texts();
    const mode = modeOf(state);
    if (mode === ON) return Texte.t("KI an: alle Funktionen.");
    if (mode === OFF) return Texte.t("KI aus: Es geht nichts mehr an die KI.");
    const werte = counted(state, ownKey);
    if (werte.anzahl === 0) return Texte.t("Benutzerdefiniert: 0 von {gesamt} Funktionen an.", werte);
    if (werte.anzahl === 1) return Texte.t("Benutzerdefiniert: 1 von {gesamt} Funktionen an.", werte);
    return Texte.t("Benutzerdefiniert: {anzahl} von {gesamt} Funktionen an.", werte);
  }

  /** The status line after a box was saved; `switched` when the box moved the choice from «An» or «Aus». */
  function toggleLine(key, on, switched) {
    const Texte = texts();
    const werte = { funktion: name(key) };
    if (switched) {
      return on ? Texte.t("Benutzerdefiniert: «{funktion}» ist an.", werte) : Texte.t("Benutzerdefiniert: «{funktion}» ist aus.", werte);
    }
    return on ? Texte.t("«{funktion}» ist an.", werte) : Texte.t("«{funktion}» ist aus.", werte);
  }

  const logik = { ON, OFF, CUSTOM, MODES, FEATURES, OWN_KEY_ONLY, FEATURES_ANCHOR, name, view, modeBody, toggleBody,
                  countLine, modeLine, toggleLine };
  if (typeof module !== "undefined") module.exports = logik;
  else global.KiVerwendenLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
