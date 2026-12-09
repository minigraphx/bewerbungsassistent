"use strict";
// Card «App entfernen» under Einstellungen › Erweitert (#359, G150, UI/UX ruling of 9.12.2026). Only the desktop app
// has the route, and not its classic Windows install, whose uninstaller does the work; elsewhere the card stays hidden.
// The confirmation is a dialog like «Trennen»; after the removal the tab shows the result page, built from texts this
// page already has, because the app quits right after its answer. Words without DOM in app-entfernen-logik.js.
(() => {
  const L = window.AppEntfernenLogik;
  const card = document.getElementById("app-entfernen");
  if (!L || !card || !window.App) return;
  const { holen, senden, el, status } = window.App;
  const $ = id => document.getElementById(id);
  const dialog = $("entfernen-dialog");
  const ROUTE = "/api/app/entfernen";  // kein UI-Text
  const COPIED_MS = 2000;
  let shown = null;  // { state, du }
  let busy = false;

  function setBusy(on, words) {
    busy = on;
    $("entfernen-ok").disabled = on;
    $("entfernen-abbrechen").disabled = on;
    $("entfernen-laeuft").textContent = on ? words.running : "";
    if (on) $("entfernen-laeuft").focus();  // both buttons are off: keep the focus in the dialog, on what is happening
  }

  function ask() {
    const words = L.dialog(shown.state, shown.du);
    $("entfernen-titel").textContent = words.title;
    $("entfernen-intro").textContent = words.intro;
    $("entfernen-liste").replaceChildren(...words.lines.map(line => el("li", {}, line)));
    $("entfernen-danach").textContent = words.after;
    setBusy(false, words);
    dialog.showModal();
  }

  /** «Pfad kopieren» says «Kopiert» for a moment; the hidden status line says it once for a screen reader. */
  function copyButton(path, codeId, page, notice) {
    const button = el("button", { type: "button", class: "btn btn--quiet btn--sm", "aria-describedby": codeId }, page.copy);
    let back = null;
    button.addEventListener("click", () => {
      navigator.clipboard?.writeText(path).then(() => {
        button.textContent = page.copied;
        notice.textContent = "";
        notice.textContent = page.copiedNotice;
        clearTimeout(back);
        back = setTimeout(() => { button.textContent = page.copy; }, COPIED_MS);
      }, () => { /* the path stays readable to copy by hand */ });
    });
    return button;
  }

  function lineMaker(page, notice) {
    let count = 0;
    return entry => {
      if (!entry.path) return el("li", {}, entry.parts.join(""));
      count += 1;
      const codeId = `entfernt-pfad-${count}`;
      return el("li", {}, entry.parts[0], el("code", { id: codeId }, entry.path), entry.parts[1] ?? "", " ",
                copyButton(entry.path, codeId, page, notice));
    };
  }

  function section(heading, entries) {
    return entries.length ? el("section", { class: "card" }, el("h2", {}, heading), el("ul", {}, ...entries)) : null;
  }

  /** The page after the removal: nothing on it asks the server, which is about to stop. */
  function showResult(page) {
    const title = el("h1", { tabindex: "-1" }, page.title);
    const notice = el("p", { class: "visually-hidden", role: "status" });
    const line = lineMaker(page, notice);
    document.title = page.title;
    document.body.replaceChildren(el("main", { class: "removed-page" }, title, notice,
      section(page.failedHeading, page.failed.map(line)),
      section(page.removedHeading, page.removed.map(name => el("li", {}, name))),
      section(page.finishHeading, page.finish.map(line)),
      el("p", {}, page.end)));
    title.focus();
  }

  async function remove() {
    if (busy) return;
    const words = L.dialog(shown.state, shown.du);
    setBusy(true, words);
    try {
      const report = await senden(ROUTE, { bestaetigt: true });
      showResult(L.result(report, shown.du));
    } catch (error) {
      setBusy(false, words);
      dialog.close();
      status($("entfernen-meldung"), error.message, "danger");
    }
  }

  $("entfernen-fragen").addEventListener("click", ask);
  $("entfernen-ok").addEventListener("click", remove);
  $("entfernen-abbrechen").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });  // Esc waits while it runs

  Promise.all([holen(ROUTE), window.App.textsatz()]).then(([state, satz]) => {
    shown = { state, du: L.speaksDu(satz) };
    $("entfernen-hinweis").textContent = L.cardHint(state.art, shown.du);
    card.hidden = false;
  }, () => { card.hidden = true; });  // the plain app and the classic Windows install have no such route
})();
