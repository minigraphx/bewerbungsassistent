"use strict";
// The sidebar of every page (#259, G54): marks where the page belongs, opens „Menü“ below 900 px, fills the badges,
// the AI credit and the state of the extension. Every part stays hidden when its question fails.
(() => {
  const S = window.SidebarLogic;
  const L = window.UebersichtLogik;
  const nav = document.querySelector(".app-nav");
  if (!nav || !S || !window.App) return;
  const { holen } = window.App;
  const $ = id => document.getElementById(id);
  const BUDGET_KEY = "bewerbungsbegleiter.ki-status";
  // The content script of the extension announces itself at document_idle; after that it is not coming.
  const EXTENSION_WAIT_MS = 3000;
  const EXTENSION_SOURCE = "bewerbungsbegleiter-erweiterung";

  function markCurrent() {
    const target = S.activeTarget(location.pathname);
    const link = target && nav.querySelector(`.app-nav__link[data-target="${target}"]`);
    if (link) link.setAttribute("aria-current", "page");
  }

  function menu() {
    const button = $("nav-menu");
    const setOpen = open => {
      button.setAttribute("aria-expanded", String(open));
      nav.toggleAttribute("data-open", open);
    };
    button.addEventListener("click", () => setOpen(button.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("click", event => { if (!nav.contains(event.target)) setOpen(false); });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || button.getAttribute("aria-expanded") !== "true") return;
      setOpen(false);
      button.focus();
    });
  }

  function showBadge(id, badge) {
    const element = $(id);
    element.hidden = !badge;
    element.querySelector(".app-nav__count-long").textContent = badge ? badge.long : "";
    element.querySelector(".app-nav__count-short").textContent = badge ? badge.short : "";
  }

  async function dueCount() {
    const [register, choice, rav] = await Promise.all([
      holen("/api/bewerbungen"), holen("/api/bewerben/auswahl"), holen("/api/rav/auswahl")]);
    const reasons = new Map(choice.bewerbungen.map(row => [row.id, row.grund]));
    const ravReasons = new Map(rav.sichtbar ? rav.bewerbungen.map(row => [row.id, row.grund]) : []);
    const steps = L.mitSchritten(register.bewerbungen, reasons, ravReasons, L.grundSchritte(choice.bewerbungen), L.todayIso());
    return L.stehtAn(steps, Infinity).length;
  }

  async function newHits() {
    const list = await holen("/api/suche/liste");
    return list.treffer.filter(hit => hit.zustand === "neu").length;
  }

  async function fillBadges() {
    const [open, fresh] = await Promise.all([dueCount().catch(() => 0), newHits().catch(() => 0)]);
    const shown = S.badges({ open, newHits: fresh });
    showBadge("badge-heute", shown.heute);
    showBadge("badge-stellen", shown.stellen);
  }

  function storedStatus() {
    try {
      const entry = JSON.parse(sessionStorage.getItem(BUDGET_KEY) || "null");
      return S.isFresh(entry, Date.now()) ? entry.status : null;
    } catch {
      return null;  // storage blocked or garbled: ask the app
    }
  }

  async function aiStatus() {
    const stored = storedStatus();
    if (stored) return stored;
    const status = await holen("/api/ki/status");
    try { sessionStorage.setItem(BUDGET_KEY, JSON.stringify({ at: Date.now(), status })); } catch { /* asked again next page */ }
    return status;
  }

  // Asked once per page; Heute reads the same answers for its first step (#260).
  const aiAnswer = aiStatus().catch(() => null);  // the app is closing: no budget, and the first step stays open
  let reportExtension = () => {};
  let shownExtension = null;  // connected, unpaired or missing once the chip shows
  const extensionAnswer = new Promise(resolve => { reportExtension = resolve; });

  async function fillBudget() {
    const view = S.budgetView(await aiAnswer);
    $("nav-budget").hidden = $("nav-budget-short").hidden = !view;
    if (!view) return;
    $("nav-budget").dataset.state = $("nav-budget-short").dataset.state = view.state;
    $("nav-budget-title").textContent = view.title;
    $("nav-budget-text").textContent = view.text;
    $("nav-budget-detail").textContent = view.detail;
    const warning = $("nav-budget-warning");
    warning.replaceChildren(...window.Texte.withCodeRequestLink(view.warning, window.App.el));
    warning.hidden = !view.warning;
    $("nav-budget-short").textContent = view.narrow;
    const bar = $("nav-budget-bar");
    bar.hidden = view.percent === null;
    bar.setAttribute("aria-label", view.label);
    $("nav-budget-fill").style.width = `${view.percent || 0}%`;
  }

  // The chip (UI/UX ruling on #357): connected, there but not connected with „Verbinden“, missing with „Einrichten“.
  function showExtension(state) {
    const view = S.extensionView(state, location.pathname);
    const line = $("nav-extension");
    line.dataset.state = view.state;
    $("nav-extension-text").textContent = view.text;
    const action = $("nav-extension-setup");
    action.hidden = !view.action;
    action.dataset.action = view.action || "";
    action.textContent = view.action === "reload" ? window.Texte.t("Verbinden") : window.Texte.t("Einrichten");
    line.hidden = false;
    reportExtension(view.state === "connected");
    const before = shownExtension;
    shownExtension = state;
    if (S.pairedForPopup(location.search, before, state)) tellPopupGoesOn();
    document.dispatchEvent(new CustomEvent(S.EXTENSION_CHANGED, { detail: { state } }));  // the setup step listens
  }

  // Step 9 of «Sichtbare Schritte» (#409): the person came from the popup and goes back there
  function tellPopupGoesOn() {
    const notice = document.createElement("div");
    notice.className = "notice notice--success";
    notice.setAttribute("role", "status");
    const body = document.createElement("p");
    body.className = "notice__body";
    body.textContent = window.Texte.t("Die Erweiterung ist mit der App verbunden. Im Popup der Erweiterung geht es jetzt weiter.");
    notice.append(body);
    document.querySelector("main")?.prepend(notice);
  }

  // „Verbinden“ loads the page again: the extension then asks to pair, and the page confirms it without a click.
  function reloadToPair(event) {
    if (event.currentTarget.dataset.action !== "reload") return;
    event.preventDefault();
    location.reload();
  }

  // Pairing on the app pages (#408, G128): only a page with the token can confirm what the extension asked the app
  // for, and the confirmation goes back to the extension through app-bridge.js (erweiterung/lib/local-app.js).
  const confirming = new Set();
  async function confirmPairing(kennung) {
    if (confirming.has(kennung)) return;
    confirming.add(kennung);
    let answer;
    try {
      answer = await window.App.senden("/api/erweiterung/kopplung/bestaetigen", { kennung });
    } catch {
      return;  // expired or refused: the chip stays „nicht verbunden“, and „Verbinden“ asks again
    }
    const message =
      { quelle: "bewerbungsbegleiter-seite", art: "kopplung-bestaetigt", kennung, bestaetigung: answer.bestaetigung };
    window.postMessage(message, location.origin);
  }

  function watchExtension() {
    const marked = () => Boolean(document.documentElement.dataset.bewerbungsbegleiterErweiterung);
    let state = marked() ? "announced" : null;
    let settled = false;
    $("nav-extension-setup").addEventListener("click", reloadToPair);
    window.addEventListener("message", event => {
      if (event.source !== window || event.origin !== location.origin || event.data?.quelle !== EXTENSION_SOURCE) return;
      const kennung = S.pairingRequest(event.data);
      if (kennung) confirmPairing(kennung);
      const next = S.extensionState(state, event.data);
      if (next === state) return;
      state = next;
      // Before the wait is over only „verbunden“ shows: a page that is pairing would otherwise flicker.
      if (settled || state === "connected") showExtension(S.settledExtension(state));
    });
    setTimeout(() => {
      settled = true;
      if (!state && marked()) state = "announced";
      showExtension(S.settledExtension(state));
    }, EXTENSION_WAIT_MS);
  }

  // The currency of AI costs on this page: CHF with the mediation, USD with an own key (G46).
  window.Sidebar = { aiStatus: aiAnswer, extension: extensionAnswer, currency: aiAnswer.then(S.currencyOf),
                     extensionState: () => shownExtension };
  markCurrent();
  menu();
  watchExtension();
  fillBudget();
  if (L) fillBadges();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && L) fillBadges(); });
  if (L) document.addEventListener(S.HITS_CHANGED, fillBadges);
})();
