"use strict";
// Heute (MIN-369, #260): the next step, Danach, dates and deadlines and the stand by stage; the list of applications
// has its own page since #261 (bewerbungen.js). The next step per application comes from uebersicht-logik.js,
// dates and the stand from heute-logic.js. Forms and Job-Room entries open through the
// browser extension (MIN-346, MIN-347): one application from its card, several together from one item.
// Texts in the app language through Texte.t and Texte.text (#419).
(() => {
  const { holen, senden, el, beobachten, textsatz } = window.App;
  const { Texte } = window;
  const L = window.UebersichtLogik;
  const H = window.HeuteLogic;
  const $ = id => document.getElementById(id);

  const PAGE_SOURCE = "bewerbungsbegleiter-seite";
  const EXTENSION_SOURCE = "bewerbungsbegleiter-erweiterung";
  const EXTENSION_MARK = "bewerbungsbegleiterErweiterung";
  const START_ACTION = "bewerben-starten";
  const RAV_ACTION = "rav-starten";
  const ANSWER_TIMEOUT_MS = 60000;
  const MAX_AUCH = 3;
  const MAX_DATES = 5;

  let satz = "stelle-sie";
  let rav = false;
  let alle = [];
  let zeilen = [];
  let gezeigt = "";      // the register as last drawn, to see whether Claude changed it
  let gruende = new Map();
  let grundSchritte = new Map();
  let ravGruende = new Map();
  let maxPerRun = 0;
  let maxRav = 0;
  let erinnerung = null;
  let neueTreffer = null;  // { anzahl, letzte } or null
  let laufendeAnfrage = null;  // { ids } of the run waiting for the extension, for „Trotzdem öffnen“
  let answerTimer = null;
  let ausloeser = null;  // the button that asked the extension; its error stands under it (#569)

  // Small helpers

  const meldung = (inhalt, stufe = "", optionen = {}) => window.Meldungen.zeige($("lauf-status"), inhalt, stufe, optionen);

  // An error of the extension stands directly under the button that asked (#569, UI/UX ruling of 10.12.2026): after the
  // buttons of the card, after the button of a «Danach» row, after the status part of the «Fürs RAV» notice, so the alert
  // stands in no other live region. role=alert reads it once, and a new line each time reads the same error again; the
  // waiting and success texts stay in #lauf-status.
  const FEHLER_ZEILE = "today__error";
  const fehlerWeg = () => document.querySelectorAll(`.${FEHLER_ZEILE}`).forEach(zeile => zeile.remove());
  function fehlerAmKnopf(text) {
    fehlerWeg();
    meldung("");
    if (!ausloeser || !ausloeser.isConnected) return meldung(text, "danger");  // its row was drawn anew meanwhile
    const zeile = el("p", { class: `status-line ${FEHLER_ZEILE}`, role: "alert" });
    (ausloeser.closest(".btn-row, .today__rav-status") || ausloeser).after(zeile);
    window.Meldungen.zeige(zeile, text, "danger");
    zeile.scrollIntoView({ block: "nearest" });
  }
  // While it waits a button stays focusable, so the focus is not lost (aria-disabled, as «Behalten» in #546).
  const wartet = knopf => knopf?.getAttribute("aria-disabled") === "true";

  /** A text of texte.js in the person's set, for uebersicht-logik.js. */
  const t = (schluessel, werte) => Texte.text(schluessel, satz, werte);
  /** A «·» line of whole parts (#342, dot-line.js): never starts with «·», screen readers hear commas. */
  const dotLine = parts => window.DotLine.render(parts, el);
  /** „5 gemerkte Stellen · bewerben oder verwerfen, …“ as the parts of a «·» line. */
  const durchgang = anzahl => [Texte.text("heute.durchgang.anzahl", satz, { anzahl }), Texte.text("heute.durchgang.unter", satz)];
  const lehrstelle = () => satz === "lehrstelle-du";
  const adresse = b => "/bewerbung?id=" + encodeURIComponent(b.id);
  const frist = iso => Texte.t("Frist {datum}", { datum: L.datum(iso) });
  const abgelehnt = liste => liste.map(a => Texte.t("{firma}: {grund}", { firma: a.firma, grund: a.grund })).join(" · ");

  const schrittText = (schritt, anzahl = 1) => L.schrittText(schritt, anzahl, t);

  // „Das steht an“

  function aktion(eintrag, danach = false) {
    const art = eintrag.art;
    const ids = eintrag.eintraege.map(z => z.bewerbung.id);
    const klasse = danach ? "btn" : "btn btn--primary";
    if (art === "entscheiden" && ids.length > 1) {
      const knopf = el("button", { type: "button", class: klasse }, Texte.t("Durchgang beginnen"));
      knopf.addEventListener("click", () => window.Pass.start(H.passQueue(zeilen), durchgangFertig));
      return knopf;
    }
    if (art === "abschicken") {
      const knopf = el("button", { type: "button", class: klasse }, ids.length > 1 ? Texte.t("Formulare öffnen") : Texte.t("Formular öffnen"));
      knopf.addEventListener("click", () => startRun(ids.slice(0, maxPerRun), false, knopf));
      return knopf;
    }
    if (art === "rav") {
      const knopf = el("button", { type: "button", class: klasse }, Texte.t("Jetzt eintragen"));
      knopf.addEventListener("click", () => startRav(ids.slice(0, maxRav), knopf));
      return knopf;
    }
    if (art === "freigeben") return el("a", { class: klasse, href: adresse(eintrag.eintraege[0].bewerbung) + "#s-anschreiben" }, Texte.t("Anschreiben lesen"));
    if (art === "link") return el("a", { class: klasse, href: adresse(eintrag.eintraege[0].bewerbung) }, Texte.t("Link eintragen"));
    if (art === "gespraech" && !eintrag.eintraege[0].schritt.frist) {
      return el("a", { class: klasse, href: adresse(eintrag.eintraege[0].bewerbung) + "#termin" }, Texte.t("Termin eintragen"));
    }
    return el("a", { class: klasse, href: adresse(eintrag.eintraege[0].bewerbung) }, Texte.t("Bewerbung öffnen"));
  }

  // „Wie war das Gespräch?“ (#490): another interview takes its date in the application, so Heute reminds of it
  // again; no answer yet, an offer or a rejection is stored right here, each with «Rückgängig» for a while.
  function antworten(eintrag) {
    const b = eintrag.eintraege[0].bewerbung;
    return L.interviewAnswers(satz).map(({ answer, label }) => {
      const plan = L.answerPlan(b, answer, heuteIso());
      if (plan.href) return el("a", { class: "btn", href: plan.href }, label);
      const knopf = el("button", { type: "button", class: "btn" }, label);
      knopf.addEventListener("click", () => antworte(b, answer, plan));
      return knopf;
    });
  }

  // The sidebar counts the steps too; it recounts on the same event as for new hits.
  const seitenleisteNachfuehren = () => document.dispatchEvent(new CustomEvent(window.SidebarLogic.HITS_CHANGED));

  // The answer and its «Rückgängig» stand where the card was, under the subtitle (UI/UX on #490).
  const antwortFehler = fehler => window.Meldungen.zeige($("antwort-status"),
    Texte.t("Speichern fehlgeschlagen: {fehler}", { fehler: fehler.message }), "danger");
  const rueckgaengigKnopf = zeile => zeile.querySelector(".status__action");
  // Once the line is gone, the focus goes on with the card that now comes next.
  function zurKarte() {
    if (!$("karte").hidden) $("karte-titel").focus();
  }

  async function antworte(b, answer, plan) {
    const knoepfe = [...$("karte-knoepfe").querySelectorAll("button")];
    for (const knopf of knoepfe) knopf.disabled = true;
    try {
      await senden(plan.send.route, plan.send.body);
      zeigeRueckgaengig(L.answerNotice(b, answer, satz), plan.undo);
      seitenleisteNachfuehren();
      await laden();
    } catch (fehler) {
      antwortFehler(fehler);
      for (const knopf of knoepfe) knopf.disabled = false;
    }
  }

  // A message with an action stays until it is used, so the line goes by itself after UNDO_MS, unless a newer one
  // has taken its place. The focus follows it only from inside the line, so it is never taken from elsewhere.
  function zeigeRueckgaengig(text, undo) {
    const zeile = $("antwort-status");
    window.Meldungen.zeige(zeile, text, "success", { aktion: { text: Texte.t("Rückgängig"), ausfuehren: () => rueckgaengig(undo) } });
    zeile.querySelector(".status__close").addEventListener("click", zurKarte);
    rueckgaengigKnopf(zeile).focus();
    setTimeout(() => {
      const gezeigt = zeile.querySelector(".status__text");
      if (!gezeigt || gezeigt.textContent !== text) return;
      const imFokus = zeile.contains(document.activeElement);
      window.Meldungen.leere(zeile);
      if (imFokus) zurKarte();
    }, L.UNDO_MS);
  }

  async function rueckgaengig(undo) {
    try {
      await senden(undo.route, undo.body);
      seitenleisteNachfuehren();
      await laden();
      zurKarte();
    } catch (fehler) {
      antwortFehler(fehler);
    }
  }

  function kartenText(eintrag) {
    const { schritt } = eintrag.eintraege[0];
    const mehrere = eintrag.eintraege.length > 1;
    switch (eintrag.art) {
      case "abschicken": return mehrere ? Texte.text("uebersicht.karte.abschicken-alle", satz) : Texte.text("uebersicht.karte.abschicken", satz);
      case "rav": return Texte.text("uebersicht.karte.rav", satz);
      case "freigeben": return Texte.text("uebersicht.karte.freigeben", satz);
      case "unterlagen": return Texte.text("uebersicht.karte.unterlagen", satz);
      case "link": return Texte.t("Ohne Link zum Bewerbungsformular kann die Erweiterung es nicht öffnen und ausfüllen.");
      case "gespraech": return schritt.frist
        ? Texte.t("Termin am {datum}. Inserat, Anschreiben und Notizen stehen in der Bewerbung.", { datum: L.datum(schritt.frist) })
        : Texte.text("heute.gespraech.ohne-termin", satz, { firma: eintrag.eintraege[0].bewerbung.firma || Texte.t("Die Firma") });
      case "debrief": return L.debriefText(schritt, satz);
      case "nachfragen": return schrittText(schritt).zusatz;
      case "entscheiden": return mehrere ? durchgang(eintrag.eintraege.length)
        : Texte.t("Bewerben oder verwerfen? Note und Inserat stehen in der Bewerbung.");
      default: return schritt.grund || "";
    }
  }

  function zeigeKarte(eintrag) {
    $("karte").hidden = !eintrag;
    if (!eintrag) return;
    const erste = eintrag.eintraege[0].bewerbung;
    const anzahl = eintrag.eintraege.length;
    const was = schrittText(eintrag.eintraege[0].schritt, anzahl);
    $("karte-zeile").replaceChildren(...dotLine([Texte.t("Nächster Schritt"), anzahl > 1 ? "" : [erste.stelle, erste.firma].filter(Boolean).join(", ")]));
    $("karte-titel").textContent = was.titel;
    const karte = kartenText(eintrag);
    $("karte-text").replaceChildren(...(Array.isArray(karte) ? dotLine(karte) : [karte]));
    $("karte-knoepfe").replaceChildren(...(eintrag.art === "debrief" ? antworten(eintrag) : [aktion(eintrag)]));
    const fristen = eintrag.eintraege.map(z => z.schritt.frist).filter(Boolean).sort();
    const fuss = anzahl > 1 && eintrag.art !== "entscheiden" ? eintrag.eintraege.map(z => z.bewerbung.firma).join(", ")
      : fristen.length && eintrag.art !== "gespraech" ? frist(fristen[0]) : "";
    // An urgent Job-Room deadline stands before the companies (#511).
    const jobroom = L.jobroomMeta(eintrag, false);
    $("karte-fuss").hidden = !jobroom && !fuss;
    if (jobroom) $("karte-fuss").replaceChildren(...dotLine(jobroom));
    else $("karte-fuss").textContent = fuss;
  }

  // Danach: what comes after the next step, each with its own button; job, firm and sentences on lines of their own
  // (danach-rows.js, #526)

  const { DanachRows } = window;

  /** „3 neue Treffer ansehen“ with the day of the search, while there are new hits and room in Danach. */
  function trefferZeile() {
    const { anzahl, letzte } = neueTreffer;
    const unter = letzte ? [Texte.t("Suche vom {datum}", { datum: L.datum(letzte.slice(0, 10)) })] : [];
    const titel = L.neueTrefferTitel(anzahl);
    return DanachRows.row(titel, { parts: unter, job: "" }, el("a", { class: "btn", href: "/treffer" }, Texte.t("Treffer ansehen")), el);
  }

  function zeigeAuch(eintraege) {
    const punkte = eintraege.map(e => DanachRows.row(schrittText(e.eintraege[0].schritt, e.eintraege.length).titel,
      DanachRows.under(e, t), aktion(e, true), el));
    if (neueTreffer && neueTreffer.anzahl > 0 && punkte.length < MAX_AUCH) punkte.push(trefferZeile());
    $("auch").hidden = punkte.length === 0;
    $("auch-liste").replaceChildren(...punkte);
  }

  // The line under the title, Termine und Fristen, Ihr Stand

  const heuteIso = () => L.todayIso();

  function zeigeZeile() {
    const { key, values } = H.waiting(L.stehtAn(zeilen, Infinity).length);
    $("heute-zeile").replaceChildren(...dotLine([H.todayLine(new Date()), Texte.text(key, satz, values)]));
  }

  function zeigeTermine() {
    const termine = H.dates(zeilen, heuteIso(), { max: MAX_DATES, apprenticeship: lehrstelle() });
    $("termine-liste").replaceChildren(...termine.map(termin =>
      el("li", { class: "today__date" }, el("span", { class: "today__day" }, termin.day), el("span", {}, termin.text))));
    $("termine-liste").hidden = termine.length === 0;
    $("termine-leer").hidden = termine.length > 0;
  }

  function zeigeStand() {
    const treffer = neueTreffer ? { count: neueTreffer.anzahl, last: neueTreffer.letzte } : null;
    for (const [name, { count, hint }] of Object.entries(H.stand(zeilen, treffer, heuteIso(), { apprenticeship: lehrstelle() }))) {
      $(`stand-${name}-zahl`).textContent = String(count);
      $(`stand-${name}-hinweis`).textContent = hint;
    }
  }

  function durchgangFertig(anzahl) {
    meldung(H.passResult(anzahl), "success");
    if ((anzahl.bewerben || 0) + (anzahl.verworfen || 0) > 0) laden();
  }

  // The card and the «Danach» rows: what Heute draws, and what the RAV notice looks at (#519).
  const gezeigteAufgaben = () => (alle.length ? L.stehtAn(zeilen, MAX_AUCH + 1) : []);

  function zeigeStehtAn() {
    const an = gezeigteAufgaben();
    zeigeZeile();
    zeigeTermine();
    zeigeStand();
    if (alle.length === 0) {
      $("karte").hidden = false;
      $("karte-zeile").textContent = Texte.t("Nächster Schritt");
      $("karte-titel").textContent = Texte.text("uebersicht.leer.titel", satz);
      $("karte-text").textContent = Texte.text("uebersicht.leer.text", satz);
      $("karte-knoepfe").replaceChildren(el("a", { class: "btn btn--primary", href: "/treffer" }, Texte.text("nav.suche", satz)));
      $("karte-fuss").hidden = true;
      zeigeAuch([]);
      return;
    }
    zeigeKarte(an[0]);
    zeigeAuch(an.slice(1));
  }

  function zeigeRavHinweis() {
    const offen = erinnerung ? erinnerung.ids.filter(id => ravGruende.get(id) === null) : [];
    const text = H.ravNotice({ rav, erinnerung, offen: offen.length, tasks: gezeigteAufgaben(), heute: heuteIso() }, satz);
    $("rav-hinweis").hidden = text === null;
    // role=status: rewriting the same text makes some screen readers announce it again.
    if (text !== null && $("rav-hinweis-text").textContent !== text) $("rav-hinweis-text").textContent = text;
  }

  function zeige() {
    fehlerWeg();  // the line belongs to a button of the drawing before
    const ohneAngaben = !grundlagen.lebenslauf && alle.length === 0;
    $("erststart").hidden = !ohneAngaben;
    $("steht-an").hidden = ohneAngaben;
    Texte.anwenden(document, satz);
    zeigeRavHinweis();
    if (ohneAngaben) zeigeEinrichtung();
    else zeigeStehtAn();
  }

  /** First step of the way: done when the AI is set up and the extension answers (the sidebar asks both). */
  async function zeigeEinrichtung() {
    if (!window.Sidebar) return;
    const [ki, erweiterung] = await Promise.all([window.Sidebar.aiStatus, window.Sidebar.extension]);
    const bereit = Boolean(ki && ki.eingerichtet) && erweiterung;
    $("weg-einrichtung").dataset.state = bereit ? "done" : "todo";
    $("weg-einrichtung-stand").textContent = bereit ? Texte.t("erledigt") : Texte.t("noch offen");
    $("weg-einrichtung-link").hidden = bereit;
  }

  // Opening forms and Job-Room entries through the extension

  function askExtension(message, button, waiting) {
    if (wartet(button)) return;
    ausloeser = button;
    fehlerWeg();
    if (!document.documentElement.dataset[EXTENSION_MARK]) {
      fehlerAmKnopf(Texte.t("Zum Ausfüllen im Browser braucht es die Erweiterung (siehe Einrichtung)."));
      return;
    }
    if (button) button.setAttribute("aria-disabled", "true");
    meldung(waiting);
    clearTimeout(answerTimer);
    answerTimer = setTimeout(() => {
      fehlerAmKnopf(Texte.t("Die Erweiterung antwortet nicht. Bitte sie neu laden und es nochmals versuchen."));
      if (button) button.removeAttribute("aria-disabled");
    }, ANSWER_TIMEOUT_MS);
    window.postMessage({ quelle: PAGE_SOURCE, ...message }, location.origin);
  }

  function startRun(ids, bestaetigt, button = null) {
    laufendeAnfrage = { ids, button };
    askExtension({ art: START_ACTION, ids, bestaetigt }, button, Texte.t("Die Unterlagen werden geprüft …"));
  }

  function startRav(ids, button = null) {
    askExtension({ art: RAV_ACTION, ids }, button, Texte.t("Der Job-Room wird geöffnet …"));
  }

  function zeigeDoppelt(doppelt) {
    const firmen = [...new Set(doppelt.map(d => d.firma))];
    $("doppelt-titel").textContent = firmen.length === 1 ? Texte.t("Bei {firma} läuft schon eine Bewerbung", { firma: firmen[0] })
      : Texte.t("Bei diesen Firmen läuft schon eine Bewerbung");
    $("doppelt-text").replaceChildren(
      ...doppelt.map(d => el("p", {}, Texte.t("{firma}: {stelle}, Stand {stand}.",
        { firma: d.firma, stelle: d.stelle, stand: Texte.statusName(d.status, satz) }))),
      el("p", {}, Texte.text("uebersicht.doppelt", satz)));
    $("doppelt-dialog").showModal();
  }

  function fertig() {
    clearTimeout(answerTimer);
    for (const knopf of document.querySelectorAll("#karte-knoepfe button, #auch-liste button, #rav-hinweis-knopf")) knopf.removeAttribute("aria-disabled");
  }

  function showAnswer(answer) {
    if (answer && answer.laeuft) return;
    fertig();
    meldung("");
    fehlerWeg();
    if (!answer || answer.fehler) fehlerAmKnopf((answer && answer.fehler) || Texte.t("Die Erweiterung antwortet nicht."));
    else if (answer.berechtigung) meldung(Texte.t("Bitte im neuen Tab den Zugriff erlauben; danach geht es weiter."), "warning");
    else if (answer.abgelehnt && answer.abgelehnt.length) fehlerAmKnopf(abgelehnt(answer.abgelehnt));
    else if (answer.doppelt && answer.doppelt.length) zeigeDoppelt(answer.doppelt);
    else if (answer.geoeffnet) {
      const key = answer.geoeffnet === 1 ? "uebersicht.geoeffnet-eins" : "uebersicht.geoeffnet";
      meldung(Texte.text(key, satz, { anzahl: answer.geoeffnet }), "success");
      laden();
    }
  }

  function showRavAnswer(answer) {
    fertig();
    meldung("");
    fehlerWeg();
    if (!answer || answer.fehler) fehlerAmKnopf((answer && answer.fehler) || Texte.t("Die Erweiterung antwortet nicht."));
    else if (answer.abgelehnt && answer.abgelehnt.length) fehlerAmKnopf(abgelehnt(answer.abgelehnt));
    else if (answer.geoeffnet) {
      const key = answer.geoeffnet === 1 ? "uebersicht.jobroom-offen-eins" : "uebersicht.jobroom-offen";
      meldung(Texte.text(key, satz, { anzahl: answer.geoeffnet }), "success");
      laden();
    }
  }

  // Loading

  let grundlagen = { lebenslauf: true };

  async function ladeAuswahl() {
    const [auswahl, ravAuswahl] = await Promise.all([holen("/api/bewerben/auswahl"), holen("/api/rav/auswahl")]);
    gruende = new Map(auswahl.bewerbungen.map(row => [row.id, row.grund]));
    grundSchritte = L.grundSchritte(auswahl.bewerbungen);
    maxPerRun = auswahl.hoechstens;
    rav = Boolean(ravAuswahl.sichtbar);
    ravGruende = new Map(rav ? ravAuswahl.bewerbungen.map(row => [row.id, row.grund]) : []);
    maxRav = ravAuswahl.hoechstens;
    erinnerung = ravAuswahl.erinnerung;
  }

  async function ladeTreffer() {
    try {
      const liste = await holen("/api/suche/liste");
      neueTreffer = { anzahl: liste.treffer.filter(h => h.zustand === "neu").length, letzte: liste.letzte_suche?.datum || "" };
    } catch {
      neueTreffer = null;  // no search profile yet: nothing to look at
    }
  }

  async function laden() {
    try {
      const [daten, , gefunden] = await Promise.all([holen("/api/bewerbungen"), ladeAuswahl(), holen("/api/grundlagen").catch(() => grundlagen), ladeTreffer()]);
      grundlagen = gefunden;
      gezeigt = JSON.stringify(daten.bewerbungen);
      alle = daten.bewerbungen;
      zeilen = L.mitSchritten(alle, gruende, ravGruende, grundSchritte, L.todayIso());
      zeige();
    } catch (fehler) {
      console.warn("Loading the applications for Heute failed:", fehler.message);  // kein UI-Text: log line
      meldung(Texte.t("Laden fehlgeschlagen: {fehler}", { fehler: fehler.message }), "danger");
    }
  }

  /** Claude writes into the register while this page is open; drawn anew only when something changed, so nothing jumps. */
  async function nachsehen() {
    try {
      const { bewerbungen } = await holen("/api/bewerbungen");
      if (JSON.stringify(bewerbungen) !== gezeigt) await laden();
    } catch { /* the app is closing; the next action says so */ }
  }

  // Wiring

  $("rav-hinweis-knopf").addEventListener("click", e => {
    const offen = erinnerung ? erinnerung.ids.filter(id => ravGruende.get(id) === null) : [];
    startRav(offen.slice(0, maxRav), e.currentTarget);
  });
  $("doppelt-abbrechen").addEventListener("click", () => { $("doppelt-dialog").close(); meldung(""); });
  $("doppelt-trotzdem").addEventListener("click", () => {
    $("doppelt-dialog").close();
    if (laufendeAnfrage) startRun(laufendeAnfrage.ids, true, laufendeAnfrage.button);
  });
  window.addEventListener("message", event => {
    const data = event.data;
    if (event.source !== window || event.origin !== location.origin || data?.quelle !== EXTENSION_SOURCE || data.art !== "antwort") return;
    if (data.frage === START_ACTION) showAnswer(data.antwort);
    if (data.frage === RAV_ACTION) showRavAnswer(data.antwort);
  });
  // The tabs of the forms report to the app; the list shows it on the way back.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) laden(); });
  beobachten(nachsehen);
  // No «·» ends a line on Heute (#526): the date line, the card and Danach are cleared again whenever they change.
  for (const id of ["heute-zeile", "karte-zeile", "karte-text", "karte-fuss", "auch-liste"]) window.DotLine.watchLineEnds($(id));

  (async () => {
    satz = await textsatz();
    await laden();
  })();
})();
