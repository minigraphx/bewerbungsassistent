"use strict";
// Status messages, the same on every page (#215). Warnings and errors get a close button and stay until it is used
// or a newer message replaces them: an error must not vanish before it was read. Other messages fade after about
// eight seconds, but not while the pointer or the focus is on them. A message with an action stays until the action
// is used or the message is closed. An input error, about the person's own input in a field, also goes once that
// input changes or the action worked (G97, deviating from #215 there). Only DOM methods a small fake can offer
// (tests/meldungen.test.cjs, tests/input_errors.test.cjs).
(function (global) {
  const AUSBLENDEN_MS = 8000;
  /** The name of the close button in the language of the page (#416); texte.js comes first on every page. */
  function schliessenText() {
    const Texte = typeof module !== "undefined" ? require("./texte.js") : global.Texte;
    return Texte.t("Meldung schliessen");
  }
  const STUFEN = { ok: "success", success: "success", hinweis: "warning", warning: "warning", fehler: "danger", danger: "danger" };
  const ALTE_KLASSEN = { success: "ok", warning: "hinweis", danger: "fehler" };  // the look of `.status` and `.befunde` lines
  const BLEIBEN = new Set(["warning", "danger"]);
  // A box or a radio may send only `change`; both bubble, so an element around the fields watches them all.
  const EINGABE_EREIGNISSE = ["input", "change"];
  const BAD_REQUEST = 400;
  const zustaende = new WeakMap();

  function zustand(element) {
    if (!zustaende.has(element)) {
      const z = { timer: null, zeiger: false, fokus: false, faellig: false, eingabe: null };
      zustaende.set(element, z);
      const vielleichtWeg = () => { if (z.faellig && !z.zeiger && !z.fokus) leere(element); };
      element.addEventListener("mouseenter", () => { z.zeiger = true; });
      element.addEventListener("mouseleave", () => { z.zeiger = false; vielleichtWeg(); });
      element.addEventListener("focusin", () => { z.fokus = true; });
      element.addEventListener("focusout", event => {
        z.fokus = Boolean(event.relatedTarget && element.contains(event.relatedTarget));
        vielleichtWeg();
      });
    }
    return zustaende.get(element);
  }

  function setzeStufe(element, level) {
    if (level) element.dataset.level = level;
    else delete element.dataset.level;
    if (!element.classList.contains("status")) return;
    Object.values(ALTE_KLASSEN).forEach(klasse => element.classList.remove(klasse));
    if (ALTE_KLASSEN[level]) element.classList.add(ALTE_KLASSEN[level]);
  }

  function knopf(element, text, beiKlick, label) {
    const button = element.ownerDocument.createElement("button");
    button.setAttribute("type", "button");
    button.className = label ? "status__close" : "btn btn--sm status__action";
    if (label) button.setAttribute("aria-label", label);
    button.append(text);
    button.addEventListener("click", beiKlick);
    return button;
  }

  function stopWatching(z) {
    if (z.eingabe) z.eingabe.stop();
    z.eingabe = null;
  }

  /** Remove the message, its level, any waiting fade and any watch of a field. */
  function leere(element) {
    const z = zustand(element);
    stopWatching(z);
    clearTimeout(z.timer);
    // Removing the children removes whatever held the focus, and no browser reliably tells the line.
    Object.assign(z, { timer: null, faellig: false, fokus: false });
    element.replaceChildren();
    setzeStufe(element, "");
    element.classList.remove("status--closable");
  }

  function ausblendenSpaeter(element, z) {
    z.timer = setTimeout(() => {
      z.timer = null;
      z.faellig = true;
      if (!z.zeiger && !z.fokus) leere(element);
    }, AUSBLENDEN_MS);
  }

  /**
   * Show `inhalt` (text, node or a list of both) in `element`. `stufe`: ok/success, hinweis/warning, fehler/danger
   * or empty. `aktion`: {text, ausfuehren} for a button that does something and then clears the message; `aktionen`
   * a list of them (#438). `input`: the field or fields the message is about, or an element around them; the message
   * then is an input error. `zurueck`: the button the message is about; closing it with × puts the focus back there,
   * since the × itself goes away and the focus would drop to the page (#570). `schliessbar: false`: a staying line
   * without ×, for a line the next render takes away anyway (#573), as `listenZeile` has it.
   */
  function zeige(element, inhalt, stufe = "",
    { aktion = null, aktionen = [], input = null, bleiben = false, zurueck = null, schliessbar = true } = {}) {
    leere(element);
    const teile = (Array.isArray(inhalt) ? inhalt : [inhalt]).filter(t => t !== null && t !== undefined && t !== "");
    if (!teile.length) return;
    const level = STUFEN[stufe] || "";
    const text = element.ownerDocument.createElement("span");
    text.className = "status__text";
    text.append(...teile.map(t => (typeof t === "object" ? t : String(t))));
    element.append(text);
    setzeStufe(element, level);
    const knoepfe = [aktion, ...aktionen].filter(Boolean);
    // `bleiben`: a line that must not fade, as the copy line of the Job-Room panel, whose rows would jump (#570)
    const bleibt = bleiben || BLEIBEN.has(level) || knoepfe.length > 0;
    knoepfe.forEach(a => element.append(knopf(element, a.text, () => { leere(element); a.ausfuehren(); })));
    if (bleibt && schliessbar) {
      element.classList.add("status--closable");
      element.append(knopf(element, "×", () => { leere(element); zurueck?.focus(); }, schliessenText()));
    } else if (!bleibt) {
      ausblendenSpaeter(element, zustand(element));
    }
    if (input) clearOnInput(element, input);
  }

  /**
   * An input error (G97): the first input or change in `fields` (a field, a list of them, or an element around
   * them) clears the message in `element` and the fields' aria-invalid, without touching the focus. Also for a line
   * a page writes itself: it clears only while the line still says what it said, and a newer message ends the watch.
   */
  function clearOnInput(element, fields) {
    const z = zustand(element);
    stopWatching(z);
    const watched = (Array.isArray(fields) ? fields : [fields]).filter(Boolean);
    const clear = () => clearInputError(element);
    watched.forEach(field => EINGABE_EREIGNISSE.forEach(type => field.addEventListener(type, clear)));
    z.eingabe = {
      shown: element.textContent,
      fields: watched,
      stop: () => watched.forEach(field => EINGABE_EREIGNISSE.forEach(type => field.removeEventListener(type, clear))),
    };
  }

  /** Clear the input error in `element`, as after an action that worked; any other message stays. */
  function clearInputError(element) {
    const z = zustand(element);
    const eingabe = z.eingabe;
    if (!eingabe) return;
    stopWatching(z);
    if (element.textContent !== eingabe.shown) return;
    leere(element);
    eingabe.fields.forEach(field => {
      field.removeAttribute("aria-invalid");
      // A container (a fieldset, the paragraphs of a letter) may hold the field the page marked.
      field.querySelectorAll?.("[aria-invalid]").forEach(node => node.removeAttribute("aria-invalid"));
    });
  }

  /** A refusal of the values sent (the server's ValueError), not a failure to reach the app or the server's own error. */
  const isInputRejection = error => Boolean(error) && error.status === BAD_REQUEST;

  /**
   * The failure of an action on one field (#350, #361), as an error in `line`. A refused value marks `field` invalid
   * and clears on the first input there; any other failure is not the field's fault and stays until «×». Returns
   * whether the value was refused.
   */
  function showFailure(line, field, error) {
    const refused = isInputRejection(error);
    if (refused) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    zeige(line, error.message, "fehler", { input: refused ? field : null });
    return refused;
  }

  /**
   * Where the focus goes after a failed action, once `retry` (the button that sent it) shows its state again: the
   * disabled button dropped it. A refused value is fixed in `field`, as is anything once `retry` cannot send;
   * otherwise `retry` tries again.
   */
  function focusAfterFailure(error, field, retry) {
    (isInputRejection(error) || !retry || retry.disabled ? field : retry).focus();
  }

  /**
   * A line for a list of findings (`ul.befunde`): the search page's problems and hints, the import result. They
   * show together, so each warning or error gets its own close button; `beiSchliessen` lets the page remember it.
   */
  function listenZeile(document, inhalt, stufe = "", { beiSchliessen = null, schliessbar = true } = {}) {
    const level = STUFEN[stufe] || "";
    const zeile = document.createElement("li");
    if (ALTE_KLASSEN[level]) zeile.dataset.stufe = ALTE_KLASSEN[level];
    if (level) zeile.dataset.level = level;
    const text = document.createElement("span");
    text.className = "status__text";
    text.append(typeof inhalt === "object" ? inhalt : String(inhalt));
    zeile.append(text);
    // A line that carries what the person must do (G92: the cuts) stays: closed, nothing would be left to act on
    if (!BLEIBEN.has(level) || !schliessbar) return zeile;
    zeile.classList.add("status--closable");
    zeile.append(knopf(zeile, "×", () => {
      zeile.remove();
      if (beiSchliessen) beiSchliessen();
    }, schliessenText()));
    return zeile;
  }

  const AM_KNOPF = "status-line--at-button";

  /**
   * The outcome of `button` (#570): it no longer waits (aria-disabled goes), and a failure stands as an alert line
   * directly after its row; × closes it and puts the focus back on the button. Empty `text` only removes such lines.
   * With the button gone from the page the text goes to `sonst`, which is cleared either way.
   */
  function amKnopf(button, text, sonst) {
    button?.removeAttribute("aria-disabled");
    if (sonst) leere(sonst);
    const doc = (button || sonst).ownerDocument;
    doc.querySelectorAll("." + AM_KNOPF).forEach(line => line.remove());
    if (!text) return;
    if (!button?.isConnected) return zeige(sonst, text, "fehler");
    const line = doc.createElement("p");
    line.className = `status-line ${AM_KNOPF}`;
    line.setAttribute("role", "alert");
    (button.closest(".btn-row") || button).after(line);
    zeige(line, text, "fehler", { zurueck: button });
    line.scrollIntoView({ block: "nearest" });
  }

  const ANSAGE_MS = 50;  // more than a frame between the emptied line and its text
  const ansagen_ = new WeakMap();  // the one line of each list

  /**
   * Feedback about one `row` of a list, in one status line for the list (#570): the line moves under `row` empty and
   * gets its text a moment later, so a screen reader hears each one, a repeat too. It does not fade, as the rows below
   * would jump; it goes with the next one or with ×, which puts the focus back on `zurueck`.
   */
  function ansagen(row, text, stufe, zurueck) {
    if (!ansagen_.has(row.parentNode)) {
      const neu = row.ownerDocument.createElement("p");
      neu.className = "status-line status-line--announce";
      neu.setAttribute("role", "status");
      ansagen_.set(row.parentNode, neu);
    }
    const line = ansagen_.get(row.parentNode);
    const z = zustand(line);
    clearTimeout(z.ansage);
    leere(line);
    row.append(line);
    z.ansage = setTimeout(() => zeige(line, text, stufe, { bleiben: true, zurueck }), ANSAGE_MS);
  }

  /** Like `zeige` for plain text, but leaves a message that is shown unchanged, so a live region does not repeat it. */
  function zeigeNeu(element, text, stufe = "") {
    const shown = element.childNodes && element.childNodes[0];
    const same = shown && shown.className === "status__text" && shown.textContent === text
      && (element.dataset.level || "") === (STUFEN[stufe] || "");
    if (!same) zeige(element, text, stufe);
  }

  const meldungen = { AUSBLENDEN_MS, schliessenText, zeige, zeigeNeu, leere, listenZeile, clearOnInput, clearInputError,
    isInputRejection, showFailure, focusAfterFailure, amKnopf, ansagen };
  if (typeof module !== "undefined") module.exports = meldungen;
  else global.Meldungen = meldungen;
})(typeof window !== "undefined" ? window : globalThis);
