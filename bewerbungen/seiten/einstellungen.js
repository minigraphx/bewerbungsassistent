"use strict";
// Page „Einstellungen“ (MIN-348, #265): sections on the left, the way to the AI as a choice, the budget of the code.
// The key field is sent once and emptied; the key never comes back.
(() => {
  const { holen, senden, status, bestaetigen, el } = window.App;
  const L = window.EinstellungenLogik;
  const $ = id => document.getElementById(id);
  const SEITE = "bewerbungsbegleiter-seite";
  const anErweiterung = art => window.postMessage({ quelle: SEITE, art }, location.origin);
  const hatErweiterung = () => Boolean(document.documentElement.dataset.bewerbungsbegleiterErweiterung);
  // Texts in the app language (#417); texte.js is loaded before this file.
  const Texte = window.Texte;
  const sought = value => ({ stelle: Texte.t("Stelle"), lehrstelle: Texte.t("Lehrstelle") })[value] || value;
  // The words stay in the page; „anfordern“ becomes the link to where a new code is requested (#315).
  const USED_UP_ONCE = $("einladung-aufgebraucht").textContent;
  const ACTIVE_ONCE = $("einladung-aktiv").textContent;

  let ki = null;
  let abo = null;
  let costs = null;
  let choice = null;
  let shownWay = null;

  // ---------- Sections ----------
  function available(section) {
    const link = document.querySelector(`.settings__nav a[href="#${section}"]`);
    return Boolean(link) && !link.hidden;
  }

  function showSection(hash, { scroll = false } = {}) {
    const wanted = L.sectionOf(hash);
    const section = available(wanted) ? wanted : L.SECTIONS[0].id;
    document.querySelector(".settings").dataset.tabs = "an";
    for (const panel of document.querySelectorAll(".settings__panel")) {
      panel.toggleAttribute("data-aktiv", panel.id === `bereich-${section}`);
    }
    for (const link of document.querySelectorAll(".settings__nav a")) {
      if (link.getAttribute("href") === `#${section}`) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    const way = L.wayOf(hash);
    if (way) showWay(way);
    const target = scroll && document.getElementById(String(hash).replace(/^#/, ""));
    if (target && !target.hidden) target.scrollIntoView({ block: "start" });
  }

  // ---------- Way to the AI ----------
  function showWay(way) {
    shownWay = way;
    choice?.choose(way);
    for (const [name, id] of Object.entries(L.WAY_CARDS)) $(id).hidden = name !== way;
  }

  function showInvitation() {
    const state = L.invitationState(ki);
    for (const name of ["aktiv", "aufgebraucht", "schluessel", "keine"]) $(`einladung-${name}`).hidden = name !== state;
    // The monthly budget names the day the AI works again (G98); a one-time credit keeps its words with the link (G80).
    $("einladung-aktiv").textContent = L.invitationActive(ki) || ACTIVE_ONCE;
    const monthly = L.invitationUsedUp(ki);
    $("einladung-aufgebraucht").replaceChildren(...(monthly ? [monthly] : window.Texte.withCodeRequestLink(USED_UP_ONCE, el)));
    $("einladung-eingeben").hidden = !["eingeben", "aufgebraucht"].includes(state);  // the field stays when used up (G98)
  }

  function showAccess() {
    const current = L.currentWay(ki, abo);
    if (!choice) {
      const offered = window.KiZugang.options({ abo: Boolean(abo) });
      const wanted = L.wayOf(location.hash);
      choice = window.KiZugang.render($("zugang-wahl"), { offered, current, chosen: wanted || current, onChoose: showWay });
      if (wanted || current) showWay(wanted || current);
    } else {
      choice.setCurrent(current);
    }
    showInvitation();
  }

  async function loadAccess() {
    const [kiAnswer, aboAnswer] = await Promise.all([
      holen("/api/ki/status").catch(fehler => { status($("zugang-meldung"), fehler.message, "fehler"); return null; }),
      holen("/api/claude/stand").catch(() => null),  // the app without the desktop part has no subscription
    ]);
    ki = kiAnswer;
    abo = aboAnswer;
    showAccess();
    if (ki) zeigeEinwilligung(ki);
    showBudget();
  }

  // A refused code or key (400) is about its field and clears on the first input there (G97, #350); a mediation or
  // Anthropic out of reach, a missing consent or a failing keychain stays until «×» (Meldungen.showFailure).
  async function redeem() {
    let failed = null;
    $("einladung-einloesen").disabled = true;
    try {
      ki = await senden("/api/ki/einladung", { code: $("einladung-code").value.trim() });
      $("einladung-code").value = "";
      $("einladung-code").removeAttribute("aria-invalid");
      status($("einladung-status"), Texte.t("Einladung eingelöst. Die KI ist eingerichtet."), "ok");
      showAccess();
      showBudget();
    } catch (fehler) {
      failed = fehler;
      window.Meldungen.showFailure($("einladung-status"), $("einladung-code"), fehler);
    } finally {
      $("einladung-einloesen").disabled = !$("einladung-code").value.trim();
      if (failed) window.Meldungen.focusAfterFailure(failed, $("einladung-code"), $("einladung-einloesen"));
    }
  }

  // ---------- KI-Budget (G46, G98) ----------
  function showBudget() {
    if (!costs) return;
    const view = L.budgetView(ki, costs);
    $("kosten-titel").textContent = view.title;
    $("budget-zeile").textContent = view.headline;
    $("budget-neu").textContent = view.renewal || "";
    $("budget-neu").hidden = !view.renewal;
    $("budget-aufgebraucht").textContent = view.usedUp || "";
    $("budget-aufgebraucht").hidden = !view.usedUp;
    $("budget-balken").hidden = view.percent === null;
    $("budget-balken").setAttribute("aria-label", view.barLabel);
    $("budget-fuellung").style.width = `${view.percent || 0}%`;
    $("budget-aufgaben").replaceChildren(...view.rows.flatMap(row => [
      el("dt", {}, `${row.label} (${row.count})`), el("dd", { class: "num" }, row.usd)]));
    $("budget-hinweis").textContent = view.note;
    $("budget-gesamt").textContent = view.total;
  }

  // ---------- Own key ----------
  function zeige(stand) {
    $("ohne-schluessel").hidden = stand.gesetzt;
    $("mit-schluessel").hidden = !stand.gesetzt;
    costs = stand.kosten;
    showBudget();
  }

  // The rows per task count the month of the mediation's budget (G98), asked for once the status names it. The month
  // goes as a parameter: holen adds the token after a «?» of its own.
  function loadCosts() {
    const month = L.costMonth(ki);
    return holen("/api/schluessel", month ? { monat: month } : {}).then(zeige)
      .catch(fehler => reportCostsProblem(fehler));
  }

  /** The line of the budget card says that the costs are missing and why; #meldung hides with the key section. */
  function reportCostsProblem(fehler) {
    status($("budget-meldung"), Texte.t("Die Kosten liessen sich nicht laden: {grund}", { grund: fehler.message }), "fehler");
  }

  async function afterKeyChange(stand) {
    zeige(stand);
    ki = await holen("/api/ki/status").catch(() => ki);
    showAccess();
    showBudget();
    if (L.costMonth(ki)) await loadCosts();
  }

  function zeigeEinwilligung(stand) {
    const erteilt = stand.einwilligung.erteilt;
    $("einwilligung-erteilt").hidden = !erteilt;
    $("einwilligung-offen").hidden = erteilt;
    $("einwilligung-link").replaceChildren(...[window.Einwilligung.link(stand.einwilligung)].filter(Boolean));  // none without a built-in address
    if (!erteilt) window.Einwilligung.zeile($("einwilligung-offen"), stand.einwilligung, zeigeEinwilligung);
    status($("einwilligung-meldung"), stand.einladung_fehler || "", stand.einladung_fehler ? "fehler" : "");
  }

  function pruefeBereit() {
    $("speichern").disabled = !$("bestaetigt").checked || !$("schluessel").value.trim();
  }

  async function speichern() {
    let failed = null;
    $("speichern").disabled = true;
    status($("meldung"), Texte.t("Der Schlüssel wird geprüft …"));
    try {
      await afterKeyChange(await senden("/api/schluessel/speichern", { schluessel: $("schluessel").value, bestaetigt: $("bestaetigt").checked }));
      $("schluessel").removeAttribute("aria-invalid");
      status($("meldung"), Texte.t("Gespeichert. Die KI-Aufrufe gehen jetzt direkt an die Claude API."), "ok");
    } catch (fehler) {
      failed = fehler;
      window.Meldungen.showFailure($("meldung"), $("schluessel"), fehler);
    } finally {
      $("schluessel").value = "";
      pruefeBereit();
      // The field is empty again, so the button cannot send: the next try starts in the field.
      if (failed) window.Meldungen.focusAfterFailure(failed, $("schluessel"), $("speichern"));
    }
  }

  async function entfernen() {
    $("entfernen").disabled = true;
    try {
      await afterKeyChange(await senden("/api/schluessel/entfernen", {}));
      $("bestaetigt").checked = false;
      pruefeBereit();
      anErweiterung("zugriff-abgeben");
      status($("meldung"), hatErweiterung()
        ? Texte.t("Der Schlüssel ist entfernt. Die App läuft wieder über die Vermittlung.")
        : Texte.t("Der Schlüssel ist entfernt. Die App läuft wieder über die Vermittlung. Die Erweiterung gibt den Zugriff ab, sobald sie das nächste Mal mit der App verbunden ist."), "ok");
    } catch (fehler) {
      status($("meldung"), fehler.message, "fehler");
    } finally {
      $("entfernen").disabled = false;
    }
  }

  // What the extension answers about the access: it can fail, and then the page must not claim otherwise.
  window.addEventListener("message", ereignis => {
    const daten = ereignis.data;
    if (ereignis.source !== window || ereignis.origin !== location.origin) return;
    if (!daten || daten.quelle !== "bewerbungsbegleiter-erweiterung" || daten.art !== "antwort") return;
    if (daten.frage === "zugriff-abgeben") {
      const text = daten.antwort && daten.antwort.fehler
        ? Texte.t("Die Erweiterung konnte den Zugriff nicht abgeben ({grund}). Das geht auch in ihren Einstellungen im Browser.",
                  { grund: daten.antwort.fehler })
        : daten.antwort && daten.antwort.spaeter
          ? Texte.t("Die Erweiterung gibt den Zugriff ab, sobald die laufende Suche oder die offenen Formulare fertig sind.")
          : Texte.t("Die Erweiterung hat den Zugriff auf alle Seiten abgegeben.");
      status($("zugriff-meldung"), text, daten.antwort && daten.antwort.fehler ? "fehler" : "ok");
    }
  });

  // ---------- Other sections ----------
  function writeExtension(connected) {
    $("erweiterung-stand").dataset.state = connected ? "connected" : "missing";
    $("erweiterung-stand").textContent = connected
      ? Texte.t("Die Erweiterung ist verbunden.") : Texte.t("Die Erweiterung ist nicht verbunden.");
  }

  async function showExtension() {
    writeExtension(await (window.Sidebar?.extension ?? Promise.resolve(hatErweiterung())));
    // A pairing confirmed later on this page changes the sidebar's chip; the line follows it (#408)
    if (window.SidebarLogic) {
      document.addEventListener(window.SidebarLogic.EXTENSION_CHANGED, event => writeExtension(event.detail.state === "connected"));
    }
  }

  async function showChoice() {
    try {
      const wahl = await holen("/api/einrichtung/wahl");
      $("wahl-fakten").replaceChildren(
        el("dt", {}, Texte.t("Gesucht")), el("dd", {}, sought(wahl.gesucht)),
        el("dt", {}, Texte.t("Anrede")), el("dd", {}, wahl.anrede === "du" ? Texte.t("du") : Texte.t("Sie")),
        el("dt", {}, Texte.t("RAV")), el("dd", {}, wahl.rav ? Texte.t("Ja, mit den Schritten zum RAV") : Texte.t("Nein")));
    } catch (fehler) {
      status($("wahl-meldung"), fehler.message, "fehler");
    }
  }

  $("bestaetigt").addEventListener("change", pruefeBereit);
  $("schluessel").addEventListener("input", pruefeBereit);
  $("speichern").addEventListener("click", speichern);
  $("entfernen").addEventListener("click", entfernen);
  $("einladung-code").addEventListener("input", event => { $("einladung-einloesen").disabled = !event.target.value.trim(); });
  $("einladung-einloesen").addEventListener("click", redeem);
  bestaetigen($("einwilligung-widerruf"), Texte.t("Wirklich widerrufen? Nochmals klicken"), async () => {
    try {
      zeigeEinwilligung(await senden("/api/ki/einwilligung/widerruf", {}));
    } catch (fehler) {
      status($("einwilligung-meldung"), fehler.message, "fehler");
    }
  });
  window.addEventListener("hashchange", () => showSection(location.hash, { scroll: true }));
  // The packaged app reveals „Über die App“ after it asked for its version; an anchor to it waits for that.
  new MutationObserver(() => showSection(location.hash)).observe($("ueber-link"), { attributes: true, attributeFilter: ["hidden"] });
  showSection(location.hash, { scroll: true });
  loadAccess().finally(loadCosts);
  showExtension();
  showChoice();
})();
