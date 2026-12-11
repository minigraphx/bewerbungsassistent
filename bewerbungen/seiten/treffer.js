"use strict";
// Stellen (MIN-339, #262): the hits of the job search in the tabs Neu, In Bewerbungen, Nicht jetzt and Passt nicht, rated
// with the AI in packages (MIN-372); per hit Bewerbung vorbereiten, Merken, Nicht jetzt (#483: stored as «archiviert») or
// Passt nicht (G58, #489: stored as «verworfen»). Firmen is the last tab, its own page.
// The search itself runs in the browser extension; this page starts it through app-bridge.js.
(() => {
  const { holen, senden, el, status, datum, beobachten, textsatz } = window.App;
  const logik = window.TrefferLogik;
  const W = window.WiederLogik;
  const E = window.EntschiedenLogik;  // #492: Nicht jetzt and Passt nicht by the week of the decision
  const wieder = window.TrefferWieder;  // G109: reposts, the same ad of one portal, recruiter suggestions
  const anzeige = window.SucheAnzeige;
  const toList = window.TrefferZurListe;  // #586: «↑ Zur Liste» while the detail sits under the list
  // Texts in the app language (#422): fixed words through Texte.t, the sets of texte.js through Texte.text with
  // their key written out, so the scanner finds every one.
  const Texte = window.Texte;
  const { anwenden } = Texte;
  const $ = id => document.getElementById(id);
  const SEITE = "bewerbungsbegleiter-seite";
  const ERWEITERUNG = "bewerbungsbegleiter-erweiterung";

  let alle = [];
  let gezeigt = "";  // the hits as last loaded, to see whether Claude changed them
  let einstellungen = { auto_bewerten: true, zuschauen: false, beruf_sterne: {}, sortierung: "note" };
  let paket = 10;
  let grenze = 30;
  let lehrstelle = false;
  let bewertungslauf = null;  // { halt: bool } while a run is going
  let estimate = null;        // what „Alle prüfen“ would rate, cost and take (G44, #209), from the app
  let ki = null;              // GET /api/ki/status: which AI features are off (G134, #599); null leaves them as they were
  // ki-funktion-aus.js comes before this script; a page without it keeps every feature as it was
  const funktionAus = window.KiFunktionAus || { stand: async () => null, spot: () => false, page: () => false };
  const kiAus = key => funktionAus.spot(null, ki, key);
  let adsFetched = null;      // resolves with the extension's answer while it loads missing texts
  let letzterSuchlauf = "";
  let erweiterung = null;    // true once the extension answered, false when it stayed silent at the start
  let suchlaeuft = false;
  let profilFehlt = "";      // why nothing can be searched yet, from the app (#220)
  let umfang = null;         // how big the next run is (G43), from the app
  let gesucht = false;       // a search ran before, so an empty list of new hits means „nothing new“
  let zusammenfassung = [];  // the parts of the line that sums up the settings
  let suchStand = { lauf: null, wann: "", namen: {} };  // the last search from the app and its names of portals (#524)
  let geladen = false;      // the list and the reason a search cannot start are known
  let sucheVerlangt = location.hash === "#jetzt-suchen";  // „Jetzt suchen“ on Suche einstellen leads here (#263)
  let wartetSeit = null;     // ISO time since the page waits for a search, to tell its run from older ones
  let stille = null;         // timer: no word from the extension for a while
  let zustand = logik.reiterAus(location.hash);  // which hits the list shows, from the tab in the address
  let gewaehlt = null;       // id of the hit in the detail column
  let toListLine = null;     // #586: the line «↑ Zur Liste» of the detail shown
  let abgeschlossenZeigen = false;  // the finished hits of the tab are shown at the end, after „Anzeigen“ (#373)
  let firmen = new Map();    // hit id → its company with what kununu says (#190)
  let heute = "";
  let appDay = "";           // the app's day, from which those weeks count
  let satz = "stelle-sie";
  const STACKED = "(max-width: 900px)";  // list and detail stacked (stil.css): choosing a hit scrolls to the detail
  const LESS_MOTION = "(prefers-reduced-motion: reduce)";
  const zeile = (element, inhalt, stufe = "", optionen = {}) => window.Meldungen.zeige(element, inhalt, stufe, optionen);
  /** A «·» line of whole parts (#342, dot-line.js): never starts with «·», screen readers hear commas. */
  const dotLine = parts => window.DotLine.render(parts, el);
  const meldung = (inhalt, stufe) => zeile($("status"), inhalt, stufe);

  function anzeigen(treffer) {
    alle = alle.map(t => (t.id === treffer.id ? treffer : t));
    zeigeListe();
  }

  // The sidebar counts „N neu“ once when the page opens. Merken, Verwerfen, Zurückholen and hits that arrive later
  // change that number while the page stays open, so it is told to count again whenever the number moved (#311).
  let neuGezaehlt = null;
  function meldeNeueZahl() {
    const neu = alle.filter(x => x.zustand === "neu").length;
    if (geladen && neu !== neuGezaehlt && window.SidebarLogic) document.dispatchEvent(new CustomEvent(window.SidebarLogic.HITS_CHANGED));
    neuGezaehlt = neu;
  }

  async function bewerte(t, knopf) {
    if (knopf) knopf.disabled = true;
    meldung(Texte.t("KI bewertet „{stelle}“ …", { stelle: t.stelle }));
    try {
      anzeigen(await senden("/api/suche/bewerten", {}, { id: t.id }));
      meldung("");
      return true;
    } catch (fehler) {
      meldung(`${t.stelle}: ${fehler.message}`, "fehler");
      if (knopf) knopf.disabled = false;
      return false;
    }
  }

  // #573: what the detail shows after a decision; the line says what happened, above the next hit's heading
  let shownIds = [];
  const decisionLine = el("p", { class: "status-line search__decision-line", role: "status" });
  let decisionTicket = 0;  // a render or a newer decision makes the pending words of the line void

  /** A render takes the line away; inside the detail the render already removed it, above #leer it stays until here. */
  function clearDecisionLine() {
    decisionTicket += 1;
    if (decisionLine.isConnected) decisionLine.remove();
  }

  /** Where focus goes after a decision: the next hit's heading, the title of the empty tab, or the active tab. */
  function decisionFocus() {
    if (!$("detail").hidden) return $("detail").querySelector("#detail-titel");
    if (!$("leer").hidden) return $("leer-titel");
    return $("reiter").querySelector('[aria-current="page"]');
  }

  /**
   * #573: the decided hit `changed` is drawn in its new state with `nextId` in the detail. Focus moves first, then the
   * line stands empty above the heading (or the empty tab) and gets its words a moment later, more than a frame, so a
   * screen reader hears them (as Meldungen.ansagen, #570; a timer, since a frame never comes in a hidden tab). It does
   * not fade and has no ×, so one Shift+Tab from the heading reaches its link; the next render takes it away.
   */
  function afterDecision(changed, target, nextId, extra = null, undo = null) {
    if (nextId) gewaehlt = nextId;
    anzeigen(changed);
    const ziel = decisionFocus();
    ziel?.focus({ preventScroll: true });
    placeDecisionLine();
    const { text, stufe } = logik.decisionWords(changed, target);
    wordsLater([text, extra, undo], stufe);
  }

  /**
   * The line, empty, above the heading of the detail or the empty tab (#573). In the detail «↑ Zur Liste» stays first
   * (#586), so Shift+Tab from the heading still reaches the line's actions first and the link after them.
   */
  function placeDecisionLine() {
    window.Meldungen.leere(decisionLine);  // the words of an earlier decision must not show again
    decisionLine.removeAttribute("tabindex");
    if ($("detail").hidden) ($("leer").hidden ? $("ergebnisse") : $("leer")).before(decisionLine);
    else if (toListLine) toListLine.after(decisionLine);
    else $("detail").prepend(decisionLine);
    decisionLine.scrollIntoView({ block: "nearest" });
  }

  /** The line's words and actions, one space apart; words alone stay one text. */
  function spaced(parts) {
    const kept = parts.filter(Boolean);
    if (kept.length === 1) return kept[0];
    return kept.flatMap((part, at) => (at === kept.length - 1 ? [part] : typeof part === "string" ? [`${part} `] : [part, " "]));
  }
  const showInLine = (parts, stufe) => zeile(decisionLine, spaced(parts), stufe, { bleiben: true, schliessbar: false });

  /** The words come a moment after the focus moved, more than a frame, so a screen reader hears them (#573). */
  function wordsLater(parts, stufe) {
    const ticket = decisionTicket;
    setTimeout(() => {
      if (ticket === decisionTicket) showInLine(parts, stufe);
    }, logik.DECISION_WORDS_MS);
  }

  /**
   * #588: «Rückgängig» for the decision the route answered with `answer`; `link` is «Bewerbung öffnen» after Merken.
   * Success shows the restored hit with focus on its heading; a refused Merken keeps the link and focuses it; a hit
   * changed meanwhile (409) says so and focuses the link after Merken, else the line; any other error keeps
   * «Rückgängig» to try again.
   */
  function undoAction(answer, link = null) {
    return window.TrefferRueckgaengig.button({
      token: answer.rueckgaengig, label: logik.undoLabel(), el, send: senden, on: {
        restored: afterUndo,
        changed: () => {
          showInLine([logik.undoRefusedWords(), link], "hinweis");
          link?.focus();
        },
        tooLate: message => {
          showInLine([message, link], "hinweis");
          if (link) return link.focus();  // after Merken the application stays, so its link keeps the focus
          decisionLine.setAttribute("tabindex", "-1");
          decisionLine.focus();
        },
        failed: message => meldung(message, "fehler"),
      },
    });
  }

  /** #588: the hit is back in the tab it came from, chosen, its row in view and its heading focused. */
  function afterUndo(hit, removed) {
    gewaehlt = hit.id;
    anzeigen(hit);
    $("liste").querySelector('button.hit[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
    $("detail").querySelector("#detail-titel")?.focus({ preventScroll: true });
    placeDecisionLine();
    wordsLater([logik.undoWords(hit, removed)], "");
  }

  /** The hit as the route answered, without the token of its «Rückgängig». */
  const withoutToken = ({ rueckgaengig, ...hit }) => hit;

  async function uebernimm(t, knopf) {
    if (knopf.getAttribute("aria-disabled") === "true") return;
    const nextId = logik.nextHitId(shownIds, t.id);
    knopf.setAttribute("aria-disabled", "true");  // #573: disabled would drop focus to the body while it waits
    try {
      const answer = await senden("/api/suche/uebernehmen", {}, { id: t.id });
      const ziel = "/bewerbung?" + new URLSearchParams({ id: answer.bewerbung_id });
      const link = el("a", { href: ziel, class: "text-action" }, Texte.t("Bewerbung öffnen"));
      afterDecision(withoutToken(answer), "uebernommen", nextId, link, answer.rueckgaengig ? undoAction(answer, link) : null);
    } catch (fehler) {
      meldung(fehler.message, "fehler");
      knopf.removeAttribute("aria-disabled");
      lade();
    }
  }

  /** Bewerbung vorbereiten (G58): saved like Merken, set to Bewerben, then the application opens. */
  async function bereiteVor(t, knopf) {
    knopf.disabled = true;
    try {
      const neu = await senden("/api/suche/uebernehmen", {}, { id: t.id });
      await senden("/api/bewerbungen/stand", { ids: [neu.bewerbung_id], status: "Bewerben" });
      location.href = "/bewerbung?" + new URLSearchParams({ id: neu.bewerbung_id });
    } catch (fehler) {
      meldung(fehler.message, "fehler");
      knopf.disabled = false;
      lade();
    }
  }

  /** Moves a hit at once to „neu“, „archiviert“ (Nicht jetzt) or „verworfen“ (Passt nicht); the line says so (#573). */
  async function verschiebe(t, nach) {
    const nextId = logik.nextHitId(shownIds, t.id);
    try {
      const answer = await senden("/api/suche/verwerfen", { nach }, { id: t.id });
      const undo = answer.rueckgaengig && logik.UNDOABLE.includes(nach) ? undoAction(answer) : null;
      afterDecision(withoutToken(answer), nach, nextId, null, undo);
    } catch (fehler) {
      meldung(fehler.message, "fehler");
    }
  }

  function liste(titel, eintraege) {
    return eintraege && eintraege.length ? el("div", {}, el("h3", {}, titel), el("ul", {}, eintraege.map(e => el("li", {}, e)))) : null;
  }

  // A point of a job's rating can become an exclusion (#224, G83); an apprenticeship's search has none.
  const haken = treffer => window.HakenAusschluss.liste(treffer, Texte.t("Was fehlt oder unsicher ist"),
    { anbieten: !lehrstelle, satz });

  const notenText = Texte.notenText;
  const { notenWort, notenLabel } = logik;  // words of a grade, without DOM in treffer-logik.js

  /** Grade as in the design: value, six bars, a word; a name when there are two (apprenticeships). */
  function note(wert, { name = "", unsicher = false, klein = true, wort = !klein } = {}) {
    const balken = [1, 2, 3, 4, 5, 6].map(k => el("i", { class: wert >= k ? "on" : wert >= k - 0.5 ? "half" : "" }));
    const span = el("span", { class: `grade-meter${klein ? " grade-meter--sm" : ""}`, "aria-label": notenLabel(wert, name, unsicher) },
      name ? el("span", { class: "search__grade-name", "aria-hidden": "true" }, name) : null,
      el("span", { class: "grade-meter__value" }, notenText(wert)),
      el("span", { class: "grade-meter__bar", "aria-hidden": "true" }, balken),
      wort ? el("span", { class: "grade-meter__word", "aria-hidden": "true" }, notenWort(wert)) : null);
    if (unsicher) span.dataset.uncertain = "";
    return span;
  }

  function noten(treffer, optionen = {}) {
    const b = treffer.bewertung;
    if (!b) return [el("span", { class: "search__hint" }, Texte.t("noch keine Note"))];
    const unsicher = Boolean(b.unsicher);
    if (lehrstelle && b.beruf_note) {
      return [note(b.beruf_note, { name: Texte.t("Beruf"), ...optionen }),
        note(b.note, { name: Texte.t("Lehrstelle"), unsicher, ...optionen })];
    }
    return [note(b.note, { unsicher, ...optionen })];
  }

  /** The stage of a hit taken over, the badge of Bewerbungen (#373); null without word from the app. */
  function standBadge(treffer, klasse = "marke-status") {
    const marke = logik.standMarke(treffer, status => Texte.statusName(status, satz));
    return marke ? el("span", { class: klasse, "data-status": marke.status }, marke.text) : null;
  }

  const zurueckKnopf = treffer => el("button", { type: "button", class: "btn", onclick: () => verschiebe(treffer, "neu") },
    Texte.t("Zurückholen"));
  // «Nicht jetzt» and «Passt nicht» share the secondary style (#483)
  const nichtJetztKnopf = treffer => el("button", { type: "button", class: "btn", onclick: () => verschiebe(treffer, "archiviert") },
    Texte.t("Nicht jetzt"));
  const passtNichtKnopf = treffer => el("button", { type: "button", class: "btn", onclick: () => verschiebe(treffer, "verworfen") },
    Texte.t("Passt nicht"));
  // hint A (#483) under the row of a new hit and of one under «Passt nicht»
  const nichtJetztHinweis = () => el("p", { class: "search__hint" }, Texte.text("suche.nicht-jetzt-hinweis", satz));

  /** What to do with the hit (G58): a new one gets the question and four buttons, the others their ways on. */
  function entscheidung(treffer) {
    if (treffer.zustand === "uebernommen") {
      const stand = standBadge(treffer);
      // a deleted application has nothing to lead to (#373)
      const weiter = treffer.stand === null ? null : el("div", { class: "btn-row" },
        el("a", { class: "btn btn--primary", href: "/bewerbung?" + new URLSearchParams({ id: treffer.bewerbung_id }) },
          Texte.t("Zur Bewerbung")));
      return el("div", { class: "decision" }, stand ? el("p", { class: "decision__stand" }, stand) : null, weiter);
    }
    if (treffer.zustand === "archiviert") {
      return el("div", { class: "decision" }, el("div", { class: "btn-row" }, zurueckKnopf(treffer), passtNichtKnopf(treffer)));
    }
    if (treffer.zustand === "verworfen") {
      return el("div", { class: "decision" }, el("div", { class: "btn-row" }, zurueckKnopf(treffer), nichtJetztKnopf(treffer)),
        nichtJetztHinweis());
    }
    const vorbereiten = el("button", { type: "button", class: "btn btn--primary" }, Texte.t("Bewerbung vorbereiten"));
    vorbereiten.addEventListener("click", () => bereiteVor(treffer, vorbereiten));
    const merken = el("button", { type: "button", class: "btn" }, Texte.t("Merken"));
    merken.addEventListener("click", () => uebernimm(treffer, merken));
    return el("div", { class: "decision" }, el("p", { class: "decision__question" }, Texte.text("suche.entscheiden", satz)),
      el("div", { class: "btn-row" }, vorbereiten, merken, nichtJetztKnopf(treffer), passtNichtKnopf(treffer)), nichtJetztHinweis());
  }

  // #551: inside the sentence under the rating it is a text action of that sentence, in its font and line height;
  // on its own it keeps the target size of a button
  const RATE_CLASS = { sentence: "link", alone: "btn btn--quiet btn--sm" };

  /** Bewerten or Neu bewerten, only for new hits and never during a rating run; `where` is sentence or alone. */
  function bewertenKnopf(treffer, where) {
    if (treffer.zustand !== "neu" || kiAus("bewerten")) return null;
    const knopf = el("button", { type: "button", class: RATE_CLASS[where], disabled: bewertungslauf !== null },
      treffer.bewertung ? Texte.t("Neu bewerten") : Texte.t("Bewerten"));
    knopf.addEventListener("click", () => bewerte(treffer, knopf));
    return knopf;
  }

  /** With «Stellen bewerten» off under «Benutzerdefiniert»: its line in place of «Bewerten» (#599); else nothing. */
  function bewertenAus() {
    const slot = el("div", { class: "ki-aus-slot" });
    funktionAus.spot(slot, ki, "bewerten");
    return slot.hidden ? null : slot;
  }

  function inseratKnopf(treffer) {
    const textFeld = el("pre", { class: "inserat", hidden: true });
    const knopf = el("button", { type: "button", class: "btn btn--sm" }, Texte.t("Inserat hier lesen"));
    knopf.addEventListener("click", async () => {
      if (textFeld.hidden && !textFeld.textContent) {
        try { textFeld.textContent = (await holen("/api/suche/text", { id: treffer.id })).text || Texte.t("Kein Text gespeichert."); }
        catch (fehler) { textFeld.textContent = fehler.message; }
      }
      textFeld.hidden = !textFeld.hidden;
      knopf.textContent = textFeld.hidden ? Texte.t("Inserat hier lesen") : Texte.t("Inserat verbergen");
    });
    return [knopf, textFeld];
  }

  function fehltHinweis(fehlt) {
    return fehlt ? el("div", { class: "notice" }, el("span", { class: "notice__title" }, fehlt.titel), el("p", { class: "notice__body" }, fehlt.text)) : null;
  }

  /** „3 Tage online“; a day of 1 has its own text, so no language says „1 jours“. */
  function onlineText(tage) {
    if (tage === undefined) return "";
    return tage === 1 ? Texte.t("1 Tag online") : Texte.t("{anzahl} Tage online", { anzahl: tage });
  }

  // #484: link F shows the old hit under «Nicht jetzt»; the tab is set first, so no render before hashchange drops it
  const zeigeFrueher = id => { gewaehlt = id; zustand = "archiviert"; if (location.hash === "#nicht-jetzt") zeigeListe(); else location.hash = "#nicht-jetzt"; };

  function zeigeDetail(treffer) {
    toListLine = null;
    if (!treffer) return $("detail").replaceChildren();
    const b = treffer.bewertung;
    const weitere = W.otherPortals(treffer, suchStand.namen).map(w => el("li", {}, el("a", { href: w.link, target: "_blank", rel: "noopener" }, w.text)));
    const schonHinweis = treffer.hinweis && !W.suspected(treffer) ? treffer.hinweis : "";
    const [knopf, textFeld] = inseratKnopf(treffer);
    const online = onlineText(treffer.alter_tage);
    toListLine = toList.line({ el, label: Texte.t("Zur Liste"), onClick: backToList });  // #586: first in the detail
    $("detail").replaceChildren(...[
      toListLine,
      el("div", { class: "search__detail-head" },
        el("h2", { id: "detail-titel", tabindex: "-1" }, treffer.stelle),  // #572: focus follows to it
        el("p", {}, dotLine([[treffer.firma, treffer.ort].filter(Boolean).join(", "), treffer.pensum || treffer.lehrbeginn])),
        el("p", { class: "search__hint" }, dotLine([
          el("a", { href: treffer.link, target: "_blank", rel: "noopener" }, Texte.t("Inserat auf {portal} öffnen", { portal: anzeige.portalName(treffer.portal, suchStand.namen) })),
          Texte.t("gefunden {datum}", { datum: datum(treffer.gefunden_am) }), online])),
        wieder.zeile(treffer, satz)),
      wieder.zurueckgestellt(treffer, satz, alle, zeigeFrueher),
      entscheidung(treffer),
      wieder.vermittler(treffer, Texte.text("suche.vielleicht-titel", satz)),
      schonHinweis ? el("div", { class: "notice" }, el("span", { class: "notice__title" }, Texte.text("suche.schon-titel", satz)),
        el("p", { class: "notice__body" }, schonHinweis)) : null,
      treffer.vorpruefung ? el("div", { class: "notice" }, el("span", { class: "notice__title" }, Texte.t("Passt nach den festen Regeln nicht")),
        el("p", { class: "notice__body" }, treffer.vorpruefung)) : null,
      fehltHinweis(logik.fehlenderText(treffer)),
      el("article", { class: "ai-result" },
        el("header", { class: "ai-result__head" }, el("h3", { class: "ai-result__kind" }, Texte.t("Einschätzung der KI")),
          el("span", { class: "search__grades" }, noten(treffer, { klein: false }))),
        b ? el("p", {}, b.zusammenfassung) : el("p", { class: "search__hint" }, Texte.t("Noch nicht bewertet.")),
        b && b.unsicher ? el("p", { class: "status-line", "data-level": "warning" }, Texte.t("Note unsicher: {grund}", { grund: b.unsicher })) : null,
        b ? el("div", { class: "ai-result__cols" }, liste(Texte.t("Was passt"), b.passt), haken(treffer)) : null,
        b && b.nachpruefung ? el("p", { class: "search__hint" }, logik.nachpruefungText(b, notenText)) : null,
        b && b.auffaellig && b.auffaellig.length ? el("p", { class: "status-line", "data-level": "danger" },
          Texte.t("Auffällige Zeilen im Inserat (nicht befolgt): {zeilen}", { zeilen: b.auffaellig.join(" · ") })) : null,
        b ? el("p", { class: "ai-result__foot" }, Texte.t("Eine Einschätzung, kein Urteil. Die KI kann sich irren."), " ",
          bewertenKnopf(treffer, "sentence"))
          : el("div", { class: "btn-row" }, bewertenKnopf(treffer, "alone")),
        treffer.zustand === "neu" ? bewertenAus() : null),
      eigeneSterne(treffer),
      window.TrefferFirma.zeile(firmen.get(treffer.id), heute,
        { lehrstelle, alle: Texte.text("firmen.alle", satz), wo: Texte.text("firmen.titel", satz), nachPruefen: kununuGeprueft,
          ausschliessen: { text: Texte.text("firmen.ausschliessen", satz), aktion: () => schliesseAus(treffer) } }),
      weitere.length ? el("ul", { class: "search__more" }, weitere) : null,
      wieder.gleicheInserate(treffer, suchStand.namen),
      el("div", { class: "btn-row" }, knopf), textFeld].filter(Boolean));
  }

  // Own stars per hit (G22): only for the order of the list; they never go to the AI and leave its grade alone.
  function eigeneSterne(treffer) {
    const aktuell = treffer.eigene_sterne || 0;
    const knoepfe = [1, 2, 3, 4, 5].map(zahl => el("button", {
      type: "button", "aria-label": zahl === 1 ? Texte.t("1 von 5 Sternen für diesen Treffer")
        : Texte.t("{zahl} von 5 Sternen für diesen Treffer", { zahl }),
      "aria-pressed": String(zahl === aktuell),
      onclick: () => eigeneSterneSetzen(treffer, zahl === aktuell ? 0 : zahl),
    }, zahl <= aktuell ? "★" : "☆"));
    return el("div", { class: "own-rating", role: "group", "aria-label": Texte.text("suche.eigene", satz) },
      el("p", { class: "own-rating__line" }, el("span", { class: "own-rating__label" }, Texte.text("suche.eigene", satz)),
        el("span", { class: "sterne" }, knoepfe)),
      el("p", { class: "search__hint" }, Texte.text("suche.eigene-hinweis", satz)));
  }

  function eigeneSterneSetzen(treffer, anzahl) {
    senden("/api/suche/sterne", { sterne: anzahl }, { id: treffer.id })
      .then(neu => { alle = alle.map(x => x.id === neu.id ? neu : x); zeigeListe(); })
      .catch(fehler => meldung(fehler.message, "fehler"));
  }

  // Excluding a company (#226, G65): its hits leave the list; the message offers to show them again, in the
  // same words as Firmen and the application (#303).
  async function schliesseAus(treffer) {
    const name = treffer.firma;
    try {
      const firma = await window.FirmenAusschluss.ausschliessen(name);
      if (gewaehlt === treffer.id) gewaehlt = null;
      await lade();
      zeile($("status"), Texte.text("firmen.ausgeschlossen", satz, { firma: name }), "ok", {
        aktion: { text: Texte.text("firmen.wieder-zeigen", satz), ausfuehren: () => zeigeWieder(firma.schluessel, name) },
      });
    } catch (fehler) {
      reportExclusionKept(name, fehler);
      zeigeListe();
    }
  }

  async function zeigeWieder(schluessel, name) {
    try {
      await window.FirmenAusschluss.wiederZeigen(schluessel);
      await lade();
      meldung(Texte.text("firmen.wieder-gezeigt", satz, { firma: name }), "ok");
    } catch (fehler) {
      reportExclusionKept(name, fehler);
    }
  }

  // the exclusion of a company stayed as it was: the message says so, with the reason
  function reportExclusionKept(name, error) {
    const sentence = Texte.text("firmen.nicht-geaendert", satz, { firma: name });
    meldung(`${sentence} ${error.message}`, "fehler");
  }

  // „Jetzt prüfen“ (#191): the app has stored the value, so badge and company line load it again.
  async function kununuGeprueft(ergebnis) {
    try {
      const daten = await holen("/api/firmen");
      firmen = window.FirmenLogik.nachTreffer(daten.firmen);
      heute = daten.heute || "";
      zeigeListe();
      meldung(ergebnis.text, ergebnis.stufe);
    } catch (fehler) {
      meldung(fehler.message, "fehler");
    }
  }

  // In a tab grouped by the decision day, the row names its date as the day found (#492).
  function trefferZeile(treffer, grouped) {
    const sterne = treffer.beruf ? einstellungen.beruf_sterne[treffer.beruf] : 0;
    const marke = window.TrefferFirma.marke(firmen.get(treffer.id));
    // the kununu badge belongs to the company name, so the two break only together
    const firma = treffer.firma && marke ? el("span", {}, treffer.firma, marke) : treffer.firma;
    const vermutet = W.suspected(treffer);
    const marken = [
      logik.istSchnupperlehre(treffer) ? Texte.t("Schnupperlehre") : "",
      treffer.hinweis && !vermutet ? Texte.text("suche.schon-marke", satz) : "",
      W.setAsideChip(treffer),  // #484: came back after «Nicht jetzt»
      treffer.vorpruefung ? Texte.t("passt nicht: {grund}", { grund: treffer.vorpruefung }) : "",
      sterne ? `${"★".repeat(sterne)}` : "",
      treffer.eigene_sterne ? Texte.t("Eigene: {sterne}", { sterne: "★".repeat(treffer.eigene_sterne) }) : "",
    ].filter(Boolean);
    const knopf = el("button", { type: "button", class: "hit", "aria-current": String(treffer.id === gewaehlt) },
      el("span", { class: "hit__grades" }, noten(treffer)),
      el("span", { class: "hit__text" },
        el("span", { class: "hit__title" }, treffer.stelle),
        el("span", { class: "hit__where" }, dotLine([firma || marke, treffer.ort, treffer.pensum || treffer.lehrbeginn])),
        standBadge(treffer, "marke-status hit__stand"),
        el("span", { class: "hit__meta" }, dotLine([anzeige.portalName(treffer.portal, suchStand.namen) + (W.otherPortalCount(treffer) ? ` +${W.otherPortalCount(treffer)}` : ""),
          grouped ? Texte.t("gefunden {datum}", { datum: datum(treffer.gefunden_am) }) : datum(treffer.gefunden_am), ...marken.map(m => el("strong", {}, m)),
          wieder.marke(treffer)]))));
    knopf.addEventListener("click", () => {
      gewaehlt = treffer.id;
      zeigeListe({ focusRow: true });  // #537: also when the click did not focus the row, as Safari does with the mouse
      $("detail").scrollTop = 0;  // the next hit starts at its top, not where the last one was left
      if (!window.matchMedia(STACKED).matches) return;
      // #572: the page scrolls to the detail, so focus goes along and stays on screen; set without waiting for the scroll
      $("detail").scrollIntoView({ behavior: window.matchMedia(LESS_MOTION).matches ? "auto" : "smooth", block: "start" });
      $("detail").querySelector("#detail-titel")?.focus({ preventScroll: true });
    });
    return knopf;
  }

  /** #586: «↑ Zur Liste» shows only while the detail sits under the list; measured again on every render and resize. */
  const placeToList = () => toList.place(toListLine, $("liste-spalte"), $("detail"));

  /**
   * #586: back to the chosen row, into view like #572's row. A finished hit behind «Anzeigen» opens that part of the
   * list first; a row that cannot be shown leaves the focus on the first row, never on a hidden element.
   */
  function backToList() {
    const openFinished = () => {
      const chosen = alle.find(x => x.id === gewaehlt);
      if (!chosen || !logik.istAbgeschlossen(chosen)) return false;
      abgeschlossenZeigen = true;
      zeigeListe();
      return true;
    };
    const row = toList.target($("liste"), openFinished);
    if (!row) return;
    row.scrollIntoView({ block: "nearest" });
    row.focus({ preventScroll: true });
  }

  /**
   * #572: a render rebuilt the detail under the focus. Focus goes to the heading of the hit now shown, or without a
   * detail to the first row or the active tab, never to the body.
   */
  function keepDetailFocus() {
    const target = $("detail").hidden ? $("liste").querySelector("button.hit") || $("reiter").querySelector('[aria-current="page"]')
      : $("detail").querySelector("#detail-titel");
    target?.focus({ preventScroll: true });
  }

  function zeigeListe({ focusRow = false } = {}) {
    clearDecisionLine();
    $("art").hidden = !logik.beideArten(alle);
    const art = $("art").hidden ? "" : $("art").value;
    const beleg = window.SuchbegriffeStart.ids();  // the hits behind a piece of evidence, in any state (#210)
    const passend = logik.nachArt(alle.filter(x => (beleg ? beleg.has(x.id) : x.zustand === zustand)), art);
    // Finished ones wait behind „Anzeigen“ and then come last (#373); the evidence of a term shows every state.
    const fertig = beleg ? [] : passend.filter(logik.istAbgeschlossen);
    if (!fertig.length) abgeschlossenZeigen = false;
    const sortierung = logik.gueltigeSortierung(einstellungen.sortierung);
    $("sortierung").value = sortierung;
    const geordnet = liste => logik.sortiert(liste, einstellungen.beruf_sterne, sortierung);
    const groups = !beleg && E.gruppiert(zustand) ? E.gruppen(passend, appDay) : null;
    for (const id of ["sortierung", "sortierung-titel"]) $(id).hidden = groups !== null;  // #492: by the decision there
    const sichtbar = groups ? groups.flatMap(group => group.treffer)
      : [...geordnet(passend.filter(x => !fertig.includes(x))), ...(abgeschlossenZeigen ? geordnet(fertig) : [])];
    for (const reiter of document.querySelectorAll("#reiter [data-zustand]")) {
      if (reiter.dataset.zustand === zustand) reiter.setAttribute("aria-current", "page");
      else reiter.removeAttribute("aria-current");
    }
    for (const name of ["neu", "uebernommen", "archiviert", "verworfen"]) document.querySelector(`[data-zahl=${name}]`).textContent = String(logik.reiterZahl(alle, name));
    window.TabRow?.showActive($("reiter"));  // #568: the active tab in view, with its count
    zeigeZahlen();
    meldeNeueZahl();
    shownIds = sichtbar.map(x => x.id);
    if (!sichtbar.some(x => x.id === gewaehlt)) gewaehlt = sichtbar[0]?.id ?? null;
    $("liste").classList.toggle("search__list--two", lehrstelle);  // two grades: the same width for every row
    const rowFocus = focusRow || document.activeElement?.classList.contains("hit");  // #537: the render removes the focused row
    const focused = document.activeElement;
    const detailFocus = !rowFocus && Boolean(focused) && $("detail").contains(focused);
    $("liste").replaceChildren(...(groups ? E.mitTiteln(groups, el, t => trefferZeile(t, true)) : sichtbar.map(t => trefferZeile(t, false))));
    $("liste").hidden = sichtbar.length === 0;
    const detail = sichtbar.find(x => x.id === gewaehlt);
    zeigeDetail(detail);
    $("detail").hidden = !detail;
    if (rowFocus) $("liste").querySelector('button.hit[aria-current="true"]')?.focus({ preventScroll: true });
    if (detailFocus && !focused.isConnected) keepDetailFocus();
    wieder.fokus($("liste"), zustand);  // #484: after link F, on the row of the old hit
    // with every hit of the tab finished, the footer still offers them (#373)
    $("ergebnisse").hidden = sichtbar.length === 0 && fertig.length === 0;
    placeToList();
    zeigeFuss(fertig);
    $("leer").hidden = sichtbar.length > 0;
    const leer = anzeige.leer(zustand, gesucht, Texte.text("suche.keine", satz), fertig.length > 0);
    $("leer-titel").textContent = leer.titel;
    $("leer-text").textContent = leer.text;
    $("leer-einstellen").hidden = zustand !== "neu";
    for (const [id, tab] of [["reiter-erklaerung", "uebernommen"], ["reiter-erklaerung-nicht-jetzt", "archiviert"], ["reiter-erklaerung-passt-nicht", "verworfen"]]) $(id).hidden = Boolean(beleg) || zustand !== tab;
    zeigeBewerten();
  }

  /** „Abgeschlossen: …“ under the list with „Anzeigen“ or „Ausblenden“ (#373); the button stays, so focus stays on it. */
  function zeigeFuss(fertig) {
    const text = logik.abgeschlossenText(fertig);
    $("liste-fuss").hidden = !text;
    $("liste-fuss-text").textContent = text;
    $("liste-fuss-knopf").textContent = abgeschlossenZeigen ? Texte.t("Ausblenden") : Texte.t("Anzeigen");
    $("liste-fuss-knopf").setAttribute("aria-expanded", String(abgeschlossenZeigen));
  }

  /** The box above the list (design A3): how many hits have no grade, the estimate and „Alle prüfen“. */
  function zeigeBewerten() {
    const anzahl = estimate ? estimate.anzahl : logik.zuBewerten(alle).length;
    const laeuft = bewertungslauf !== null;
    $("bewerten-box").hidden = !laeuft;
    $("offen-box").hidden = laeuft || anzahl === 0 || zustand !== "neu" || kiAus("bewerten");
    $("offen-zahl").textContent = logik.offenText(anzahl, lehrstelle);
    $("kosten-hinweis").replaceChildren(...Texte.withCodeRequestLink(logik.estimateLine(estimate, lehrstelle), el));
    $("alle-pruefen").disabled = laeuft;
    zeigeBerufe();
  }

  /** The estimate depends on the hits and the credit; without it the box still counts the hits. */
  async function loadEstimate() {
    if (kiAus("bewerten")) {  // no box, so nothing to estimate and no request (#599)
      estimate = null;
      zeigeBewerten();
      return { estimate, problem: "" };
    }
    try {
      estimate = await holen("/api/suche/alle-pruefen");
    } catch (error) {
      estimate = null;
      zeigeBewerten();
      return { estimate, problem: reportEstimateProblem(error) };
    }
    zeigeBewerten();
    return { estimate, problem: "" };
  }

  /** Without an estimate the box says why, in place of cost and duration. */
  function reportEstimateProblem(error) {
    const text = logik.estimateFailedText(error.message);
    $("kosten-hinweis").textContent = text;
    return text;
  }

  async function askRateAll() {
    const { estimate: fresh, problem } = await loadEstimate();
    if (problem) return meldung(problem, "fehler");
    if (!fresh.anzahl) return meldung(Texte.t("Keine Treffer ohne Note."), "hinweis");
    const question = logik.confirmation(fresh, lehrstelle, erweiterung === true);
    $("alle-titel").textContent = question.title;
    const withoutText = question.notLoadable.length
      ? [el("p", {}, question.notLoadableTitle), el("ul", { class: "dialog__list" }, question.notLoadable.map(line => el("li", {}, line)))] : [];
    const warning = question.warning ? [el("div", { class: "notice notice--warning" }, el("p", { class: "notice__body" }, question.warning))] : [];
    $("alle-text").replaceChildren(...question.sentences.map(sentence => el("p", {}, sentence)), ...warning, ...withoutText);
    $("alle-dialog").showModal();
  }

  /** The extension loads the missing texts of these hits (#275 at a click); what it says about them, for the end. */
  async function fetchAds(ids) {
    if (erweiterung !== true) return "";
    $("bewerten-titel").textContent = Texte.t("Die Erweiterung holt die Inserate");
    $("bewerten-zahl").textContent = String(ids.length);
    const answer = await new Promise(resolve => {
      adsFetched = resolve;
      window.postMessage({ quelle: SEITE, art: "inserate-holen", ids }, location.origin);
    });
    adsFetched = null;
    $("bewerten-schritt").textContent = "";
    $("bewerten-titel").textContent = Texte.t("KI schätzt Treffer ein");
    // the note follows the summary, so it starts with a space
    if (answer.fehler) return ` ${Texte.t("Die Inserate liessen sich nicht holen: {fehler}", { fehler: answer.fehler })}`;
    if (!answer.fehlgeschlagen) return "";
    return ` ${logik.nichtGeladenText(answer.fehlgeschlagen)}`;
  }

  /** „Alle prüfen“ after the person confirmed: missing texts first, then every hit without a grade. */
  async function rateAll() {
    if (bewertungslauf || !estimate) return;
    const run = { halt: false };
    bewertungslauf = run;
    $("anhalten").disabled = false;
    zeigeListe();
    meldung("");
    const loadNote = estimate.laden.length ? await fetchAds(estimate.laden) : "";
    await lade();
    bewertungslauf = null;
    if (run.halt) {
      zeigeListe();
      return meldung(`${Texte.t("Angehalten, bevor die KI etwas geprüft hat.")}${loadNote}`, "hinweis");
    }
    await starteBewertung(logik.zuBewerten(alle).map(t => t.id), loadNote);
  }

  function sterneWaehlen(beruf, anzahl) {
    senden("/api/suche/beruf-sterne", { beruf, sterne: anzahl })
      .then(neu => { einstellungen = neu; zeigeListe(); })
      .catch(fehler => meldung(fehler.message, "fehler"));
  }

  function zeigeBerufe() {
    const berufe = [...new Set(alle.map(t => t.beruf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
    $("berufe").hidden = !lehrstelle || berufe.length === 0;
    $("berufe-liste").replaceChildren(...berufe.map(beruf => {
      const aktuell = einstellungen.beruf_sterne[beruf] || 0;
      const knoepfe = [1, 2, 3, 4, 5].map(zahl => el("button", {
        type: "button", "aria-label": zahl === 1 ? Texte.t("1 von 5 Sternen für {beruf}", { beruf })
          : Texte.t("{zahl} von 5 Sternen für {beruf}", { zahl, beruf }),
        "aria-pressed": String(zahl === aktuell),
        onclick: () => sterneWaehlen(beruf, zahl === aktuell ? 0 : zahl),
      }, zahl <= aktuell ? "★" : "☆"));
      return el("li", {}, el("span", { class: "sterne" }, knoepfe), el("span", {}, beruf));
    }));
  }

  // G43 (#284): one package is one call to the AI; the line ticks every second while it runs. Without a package, it clears.
  let pruefUhr = null;
  function zeigePruefSchritt(stand, gruppe) {
    clearInterval(pruefUhr);
    const zeile = $("bewerten-schritt");
    if (!stand) {
      zeile.textContent = "";
      return;
    }
    const seit = Date.now();
    const zeige = () => { zeile.textContent = logik.pruefSchritt(stand, gruppe, Math.floor((Date.now() - seit) / 1000)); };
    zeige();
    pruefUhr = setInterval(zeige, 1000);
  }

  /** Rate in packages with progress; one run at a time. The list updates after every package. */
  async function starteBewertung(ids, suffix = "") {
    if (bewertungslauf || !ids.length || kiAus("bewerten")) return;
    const lauf = { halt: false };
    bewertungslauf = lauf;
    $("anhalten").disabled = false;
    zeigeListe();
    meldung("");
    $("bewerten-zahl").textContent = Texte.t("{bewertet} von {von}", { bewertet: 0, von: ids.length });
    const stand = await logik.bewerteAlle(ids, {
      paket,
      sende: gruppe => senden("/api/suche/bewerten-paket", { ids: gruppe }),
      angehalten: () => lauf.halt,
      beginnt: zeigePruefSchritt,
      fortschritt: (zwischen, treffer) => {
        const neu = new Map(treffer.map(t => [t.id, t]));
        alle = alle.map(t => (neu.has(t.id) ? { ...neu.get(t.id), ohne_text: false } : t));
        zeigeListe();
        $("bewerten-zahl").textContent = Texte.t("{bewertet} von {von}", { bewertet: zwischen.bewertet, von: ids.length });
      },
    });
    zeigePruefSchritt(null);
    bewertungslauf = null;
    zeigeListe();
    loadEstimate();
    const summary = logik.schlussText(stand, logik.zuBewerten(alle).length, await window.Sidebar.currency) + suffix;
    if (stand.fehler) meldung(Texte.withCodeRequestLink(`${stand.fehler} ${summary}`, el), "fehler");
    else meldung(summary, stand.offen.length || stand.gestoppt || suffix ? "hinweis" : "ok");
  }

  function bewerteNachSuche() {
    if (einstellungen.auto_bewerten) starteBewertung(logik.zuBewerten(alle).slice(0, grenze).map(t => t.id));
  }

  // Lines closed while the page is open; the list is rebuilt whenever the hits change and must not bring them back.
  const geschlossen = new Set();

  function befundZeile(text, inhalt, stufe) {
    return window.Meldungen.listenZeile(document, inhalt, stufe, { beiSchliessen: () => geschlossen.add(text) });
  }

  // A hint with a field in „Meine Angaben“ leads there; the field comes by the hint's place in the list (#422), since
  // the hint itself reaches the page in the app language.
  function hinweisZeile(text, feld) {
    const inhalt = feld ? el("a", { href: `/angaben#${new URLSearchParams({ feld })}` }, text) : text;
    return befundZeile(text, inhalt, "hinweis");
  }

  // #208: a second line only when the next search starts elsewhere than the last one did (option A).
  function zeigeZeitraum(zeitraum) {
    $("zeitraum").hidden = !zeitraum.zeile;
    $("zeitraum-text").textContent = zeitraum.zeile || "";
    $("zeitraum-aendern").hidden = !zeitraum.zeitfenster_aendern;
  }

  // „N Treffer, M neu“ under the title counts the list as it is now, so Merken and Verwerfen move it at once (#317).
  function zeigeZahlen() {
    $("letzte").replaceChildren(...dotLine(anzeige.letzteSuche(suchStand.lauf, alle, datum, suchStand.wann, suchStand.namen)));
  }

  function zeigeLetzteSuche(lauf, hinweise, felder, zeitraum = {}, namen = {}) {
    suchStand = { lauf, wann: zeitraum.letzte, namen };
    zeigeZahlen();
    zeigeZeitraum(zeitraum);
    const probleme = anzeige.problemStufen(lauf?.portale, hinweise, zeitraum.nachholen || {}, namen);
    const offen = text => !geschlossen.has(text);
    // G109, #385: what the run knew already, by content, is not under Neu; the person can close the line
    const bekannt = W.runHint(lauf, anzahl => Texte.text("suche.wieder-bewerbungen", satz, { anzahl }));
    $("probleme").replaceChildren(
      ...probleme.filter(p => offen(p.text)).map(p => befundZeile(p.text, p.text, p.stufe)),
      ...hinweise.map((h, i) => [h, felder[i]]).filter(([h]) => offen(h)).map(([h, feld]) => hinweisZeile(h, feld)),
      ...(bekannt && offen(bekannt) ? [befundZeile(bekannt, bekannt, "hinweis")] : []));
  }

  // Only the desktop app has „Meine Angaben“; without it there is nothing to say.
  async function zeigeNichtUebernommen() {
    const offen = await holen("/api/angaben/offen").then(a => a.offen, () => false);
    $("angaben-offen").hidden = !offen;
    $("angaben-offen-text").textContent = Texte.text("suche.angaben-offen", satz);
  }

  let ladeNummer = 0;

  /** Claude adds and rates hits while this page is open; a rating run of the page updates the list itself. */
  async function nachsehen() {
    if (bewertungslauf) return;
    try {
      const { treffer } = await holen("/api/suche/liste");
      if (!bewertungslauf && JSON.stringify(treffer) !== gezeigt) await lade();
    } catch {
      /* the app is closing; the next action says so */
    }
  }

  async function lade() {
    const nummer = ++ladeNummer;
    try {
      // Without the companies the list still shows, only without kununu.
      const [daten, firmenDaten, kiStand] = await Promise.all([holen("/api/suche/liste"), holen("/api/firmen").catch(() => null),
        funktionAus.stand()]);
      if (nummer !== ladeNummer) return; // a newer load is on its way, and this answer may be older
      ki = kiStand;
      firmen = firmenDaten ? window.FirmenLogik.nachTreffer(firmenDaten.firmen) : new Map();
      heute = firmenDaten?.heute || "";
      appDay = daten.heute || E.lokalerTag(new Date());
      gezeigt = JSON.stringify(daten.treffer);
      alle = daten.treffer;
      einstellungen = daten.einstellungen;
      paket = daten.paket;
      grenze = daten.grenze;
      gesucht = Boolean(daten.letzte_suche) || alle.length > 0;
      profilFehlt = daten.sperrgrund || "";
      umfang = daten.umfang || null;
      zusammenfassung = anzeige.zusammenfassung({
        begriffe: daten.gesuchte_berufe || [], region: daten.region, portale: (daten.portale || []).length, lehrstelle: daten.art === "lehrstelle",
      });
      lehrstelle = daten.art === "lehrstelle";
      funktionAus.page($("ki-aus-seite"), ki,lehrstelle ? ["bewerten"] : ["bewerten", "suche"]);
      if (kiAus("suche")) $("begriff-hinweis").hidden = true;  // the hint goes without a line of its own (#599)
      else window.SuchbegriffeStart.zeige(daten.art);
      loadEstimate();
      zeigeLetzteSuche(daten.letzte_suche, daten.hinweise || [], daten.hinweis_felder || [], daten.zeitraum || {},
        daten.portal_namen || {});
      zeigeListe();  // after the last search, so the rows know how the app names a portal (#524)
      zeigeNichtUebernommen();
      geladen = true;
      zeigeSuchen();
      zeigeEinstellen();
    } catch (fehler) {
      meldung(fehler.message, "fehler");
    }
  }

  // Extension: present (marker or message), progress of a running search
  function erweiterungDa() {
    erweiterung = true;
    $("ohne-erweiterung").hidden = true;
    zeigeSuchen();
  }

  /** „Jetzt suchen“ with the reason right under it when it cannot start (#220). */
  function zeigeSuchen() {
    const grund = anzeige.sperrgrund({ erweiterung, laeuft: suchlaeuft, profil: profilFehlt });
    $("suchen").disabled = suchlaeuft || erweiterung !== true || Boolean(grund);
    $("suchen-grund").textContent = grund;
    const ansage = window.SuchlaufLogik.umfangText(umfang, grund);
    $("suchen-umfang").textContent = ansage;
    $("suchen-umfang").hidden = !ansage;
    if (!sucheVerlangt || !geladen || erweiterung === null) return;
    sucheVerlangt = false;  // once: the reason under the button says why it did not start
    history.replaceState(null, "", location.pathname + location.search);
    if (!$("suchen").disabled) starteSuche();
  }

  function laufText(lauf) {
    if (lauf.zustand === "fehler") return [lauf.fehler || Texte.t("Die Suche ist abgebrochen."), "fehler"];
    if (lauf.zustand === "fertig" && lauf.ergebnis?.abgebrochen) {
      return [Texte.t("Suche abgebrochen. Was schon gefunden war, ist da."), "hinweis"];
    }
    if (lauf.zustand === "fertig") return [Texte.t("Suche fertig."), "ok"];
    return [dotLine(window.SuchlaufLogik.laufZeile(lauf.schritt || {}, suchStand.namen)), ""];
  }

  // The extension's worker may stop and lose this page's connection: without word for a while, the page asks.
  function warte() {
    clearTimeout(stille);
    stille = setTimeout(() => window.postMessage({ quelle: SEITE, art: "status" }, location.origin), logik.STILLE_MS);
  }

  function folge(lauf) {
    const [text, art] = laufText(lauf);
    const laeuft = lauf.zustand === "laeuft";
    $("lauf-box").hidden = !laeuft;
    zeile($("lauf"), laeuft ? text : "");
    if (!laeuft) meldung(text, art);
    suchlaeuft = laeuft;
    zeigeSuchen();
    $("suchen").textContent = laeuft ? Texte.t("Suche läuft …") : Texte.t("Jetzt suchen");
    $("suchen").setAttribute("aria-busy", String(laeuft));
    const eben = letzterSuchlauf === "laeuft" && lauf.zustand === "fertig";
    letzterSuchlauf = lauf.zustand;
    if (laeuft) {
      wartetSeit = wartetSeit || lauf.beginn || new Date().toISOString();
      warte();
      return;
    }
    clearTimeout(stille);
    wartetSeit = null;
    // Only a search that ended while this page was open starts a rating by itself.
    if (eben) lade().then(bewerteNachSuche);
    else lade();
  }

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const daten = event.data;
    if (!daten || daten.quelle !== ERWEITERUNG) return;
    erweiterungDa();
    if (daten.art === "lauf") {
      folge(daten.lauf);
    } else if (daten.art === "inserate-stand") {
      if (adsFetched) $("bewerten-schritt").textContent = logik.inseratSchritt(daten.stand || {});
    } else if (daten.art === "antwort" && daten.frage === "inserate-holen") {
      if (adsFetched) adsFetched(daten.antwort || {});
    } else if (daten.art === "antwort" && daten.frage === "status") {
      if (wartetSeit) folge(logik.laufNachStatus(daten.antwort, wartetSeit));
    } else if (daten.art === "antwort" && daten.antwort?.fehler) {
      folge({ zustand: "fehler", fehler: daten.antwort.fehler });
    }
  });

  function starteSuche() {
    suchlaeuft = true;
    zeigeSuchen();
    $("lauf-box").hidden = false;
    zeile($("lauf"), Texte.t("Suche startet …"));
    wartetSeit = new Date().toISOString();
    warte();
    window.postMessage({ quelle: SEITE, art: "suche-starten" }, location.origin);
  }
  $("suchen").addEventListener("click", starteSuche);
  // The tabs are links (#in-bewerbungen), so the page Firmen can lead to a tab and the back button returns to the last one.
  window.addEventListener("hashchange", () => { zustand = logik.reiterAus(location.hash); abgeschlossenZeigen = false; zeigeListe(); });
  $("liste-fuss-knopf").addEventListener("click", () => { abgeschlossenZeigen = !abgeschlossenZeigen; zeigeListe(); });
  // #586: whether the detail sits under the list changes with the window and with what the list and detail hold
  window.addEventListener("resize", placeToList);
  if (typeof ResizeObserver === "function") new ResizeObserver(placeToList).observe($("ergebnisse"));
  $("art").addEventListener("change", zeigeListe);
  $("sortierung").addEventListener("change", () => {
    senden("/api/suche/einstellungen", { sortierung: $("sortierung").value })
      .then(neu => { einstellungen = neu; zeigeListe(); })
      .catch(fehler => meldung(fehler.message, "fehler"));
  });
  $("alle-pruefen").addEventListener("click", askRateAll);
  $("alle-abbrechen").addEventListener("click", () => $("alle-dialog").close());
  $("alle-ok").addEventListener("click", () => { $("alle-dialog").close(); rateAll(); });
  $("anhalten").addEventListener("click", () => {
    if (bewertungslauf) bewertungslauf.halt = true;
    $("anhalten").disabled = true;
    meldung(Texte.t("Wird nach dem laufenden Paket angehalten …"));
  });
  // The settings are their own page (#263); here one line sums them up, with „Ändern“ leading there (#220)
  function zeigeEinstellen() {
    $("einstellen-text").replaceChildren(...dotLine(zusammenfassung));
    $("einstellen-zeile").hidden = !zusammenfassung.length;
  }

  if (document.documentElement.dataset.bewerbungsbegleiterErweiterung) erweiterungDa();
  else {
    zeigeSuchen();
    setTimeout(() => {
      if (erweiterung || !$("lauf-box").hidden) return;
      erweiterung = false;
      $("ohne-erweiterung").hidden = false;
      zeigeSuchen();
    }, 1500);
  }
  document.addEventListener("suchprofil-geaendert", lade);
  document.addEventListener("treffer-gemerkt", lade);  // after „Alle ab Note … merken“ (#214)
  document.addEventListener("suchbegriffe-beleg", zeigeListe);
  textsatz().then(gewaehlterSatz => { satz = gewaehlterSatz; anwenden(document, satz); document.title = Texte.text("nav.stellen", satz); }).finally(() => { lade(); beobachten(nachsehen); });
})();
