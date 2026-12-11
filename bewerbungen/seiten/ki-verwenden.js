"use strict";
// The cards «KI verwenden» (KI, Budget und Sprache) and «KI-Funktionen» (Erweitert) under Einstellungen (G134, #598):
// three radios and one box per feature, each change saved at once like the card «Sprache», one status line after it.
// Nothing is ever disabled, so the arrow keys keep moving through the radios; saves run one after the other.
(() => {
  const { holen, senden, status } = window.App;
  const L = window.KiVerwendenLogik;
  const $ = id => document.getElementById(id);
  const radios = () => [...document.querySelectorAll('input[name="ki-modus"]')];
  const boxes = () => [...document.querySelectorAll('input[name="ki-funktion"]')];
  let stored = null;  // the last state the server sent; a refused change goes back to it
  let ownKey = false;
  let consent = false;
  let queue = Promise.resolve();

  function drawBoxes(view) {
    for (const { key, checked, box } of view.boxes) {
      const input = boxes().find(candidate => candidate.value === key);
      input.checked = checked;
      if (key !== L.OWN_KEY_ONLY) continue;
      $(`ki-funktion-${key}-box`).hidden = !box;
      $(`ki-funktion-${key}-text`).hidden = !box;
      $(`ki-funktion-${key}-ohne`).hidden = box;
    }
  }

  function draw(state) {
    stored = state;
    const view = L.view(state, { ownKey, consent });
    for (const radio of radios()) radio.checked = radio.value === view.mode;
    $("ki-anzahl-zeile").hidden = view.mode !== L.CUSTOM;
    $("ki-anzahl").textContent = L.countLine(state, { ownKey });
    $("ki-einwilligung-fehlt").hidden = !view.consentNeeded;
    $("ki-einwilligung-bleibt").hidden = !view.consentKept;
    drawBoxes(view);
  }

  /** Send one change after the ones before it; on failure the cards show the stored state again. */
  function save(body, line, meldung, field) {
    queue = queue.then(async () => {
      try {
        const state = await senden("/api/ki/einstellungen", body());
        draw(state);
        window.Meldungen.clearInputError(meldung);
        status(meldung, line(state), "ok");
      } catch (fehler) {
        window.Meldungen.showFailure(meldung, field, fehler);
        draw(stored);
      }
    });
    return queue;
  }

  for (const radio of radios()) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      save(() => L.modeBody(radio.value), state => L.modeLine(state, { ownKey }), $("ki-verwenden-meldung"), $("ki-modus"));
    });
  }

  for (const box of boxes()) {
    box.addEventListener("change", () => {
      const on = box.checked;
      let switched = false;
      save(() => {
        switched = L.view(stored).mode !== L.CUSTOM;
        return L.toggleBody(stored, box.value, on);
      }, () => L.toggleLine(box.value, on, switched), $("ki-funktionen-meldung"), box);
    });
  }

  // «Funktionen wählen» opens «Erweitert» (einstellungen.js follows the anchor) and puts the focus on the card's heading
  const focusFeatures = () => $(`${L.FEATURES_ANCHOR}-titel`).focus();
  // «In den Einstellungen ändern» on a page leads to one feature's box (#599): #ki-funktion-<key> focuses that box,
  // or the card's heading when the box is only a line (Weitere Seiten without an own key)
  function focusFromHash() {
    if (location.hash === `#${L.FEATURES_ANCHOR}`) return focusFeatures();
    const key = /^#ki-funktion-([a-z_]+)$/.exec(location.hash)?.[1];
    if (!L.FEATURES.includes(key)) return;
    const box = boxes().find(candidate => candidate.value === key);
    if (box && !(key === L.OWN_KEY_ONLY && !ownKey)) box.focus();
    else focusFeatures();
  }
  window.addEventListener("hashchange", focusFromHash);
  $("ki-funktionen-waehlen").addEventListener("click", () => {
    if (location.hash === `#${L.FEATURES_ANCHOR}`) focusFeatures();  // the same anchor fires no hashchange
  });

  holen("/api/ki/status").then(state => {
    ownKey = state.eingerichtet === true && state.eigener_schluessel === true;
    consent = state.einwilligung?.erteilt === true;
    draw(state);
    if (/^#ki-funktion-/.test(location.hash)) focusFromHash();  // opened from a page's line: the box, once drawn
  },fehler => status($("ki-verwenden-meldung"), fehler.message, "fehler"));
})();
