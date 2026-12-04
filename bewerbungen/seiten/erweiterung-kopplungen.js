"use strict";
// Card „Browser-Erweiterung“ in Einstellungen (#408, G128; steps 4–6 of «Sichtbare Schritte»): one row per pairing,
// „Chrome · verbunden seit 23.11.2026“, with „Trennen“, and „App in … öffnen“ for each browser here without one.
// Without the extension's way to the server (the plain app) the part stays hidden.
(() => {
  const K = window.ErweiterungKopplungLogik;
  const card = document.getElementById("kopplungen-karte");
  if (!K || !card || !window.App || !window.DotLine) return;
  const { holen, senden, el, status } = window.App;
  const $ = id => document.getElementById(id);
  const dialog = $("trennen-dialog");
  let shown = { pairings: [], found: null };
  let parting = null;  // the pairing „Trennen“ asks about

  function quietButton(text, action) {
    return el("button", { type: "button", class: "btn btn--quiet btn--sm", onclick: action }, text);
  }

  function draw() {
    const rows = shown.pairings.map(pairing => ({ pairing, parts: K.pairingParts(pairing) }))
      .filter(row => row.parts);
    $("kopplungen").replaceChildren(...rows.map(({ pairing, parts }) => el("li", { class: "pairings__row" },
      el("span", { class: "pairings__text" }, ...window.DotLine.render(parts, el)),
      quietButton(window.Texte.t("Trennen"), () => ask(pairing)))));
    $("kopplungen").hidden = rows.length === 0;
    $("kopplungen-leer").hidden = rows.length > 0;
    const open = K.browsersToOpen(shown.found, shown.pairings);
    $("kopplungen-oeffnen").replaceChildren(...open.map(browser => quietButton(
      window.Texte.t("App in {browser} öffnen", { browser: K.browserName(browser) }), () => openIn(browser))));
    $("kopplungen-oeffnen-gruppe").hidden = open.length === 0;
    card.hidden = false;
  }

  async function load() {
    const [state, browsers] = await Promise.all([
      holen("/api/erweiterung/stand"),
      holen("/api/app/browser").catch(() => null)]);  // outside the desktop app no browser can be opened
    shown = { pairings: state.kopplungen, found: browsers ? browsers.browser : null };
    draw();
  }

  async function ask(pairing) {
    const browser = K.browserName(pairing.browser);
    parting = pairing;
    $("trennen-titel").textContent = window.Texte.t("Verbindung mit {browser} trennen?", { browser });
    $("trennen-text").textContent = window.Texte.text("erweiterung.trennen-text", await window.App.textsatz(), { browser });
    dialog.showModal();
  }

  async function part() {
    const pairing = parting;
    dialog.close();
    if (!pairing) return;
    try {
      await senden("/api/erweiterung/trennen", { kennung: pairing.kennung });
      shown = { ...shown, pairings: shown.pairings.filter(entry => entry.kennung !== pairing.kennung) };
      draw();
      status($("kopplungen-meldung"), window.Texte.t("Die Verbindung mit {browser} ist getrennt.",
                                                     { browser: K.browserName(pairing.browser) }), "ok");
    } catch (error) {
      status($("kopplungen-meldung"), error.message, "danger");
    }
  }

  async function openIn(browser) {
    try {
      await senden("/api/app/browser/oeffnen", { browser, seite: "einstellungen" });
      status($("kopplungen-meldung"), window.Texte.t("Die App ist in {browser} geöffnet.", { browser: K.browserName(browser) }), "ok");
    } catch (error) {
      status($("kopplungen-meldung"), error.message, "danger");
    }
  }

  // Step 16 (#470): the code to connect an extension without Native Messaging, below the pairing rows
  async function mountCode() {
    const host = $("verbindungscode");
    if (!host || !window.Verbindungscode) return;
    const satz = await window.App.textsatz();
    // Made or, used twice, deleted: the rows follow at the moment the box says so
    window.Verbindungscode.mount(host, { satz, onPairingsChanged: () => load().catch(() => {}) });
  }

  $("trennen-ok").addEventListener("click", part);
  $("trennen-abbrechen").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { parting = null; });
  load().then(mountCode).catch(() => { card.hidden = true; });  // the plain app has no pairings to show
})();
