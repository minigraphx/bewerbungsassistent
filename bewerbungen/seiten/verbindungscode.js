"use strict";
// The box with the code to connect the extension (#470, G137; docs/design/erweiterung-lokal.md, «Sichtbare Schritte»
// 16–18), on Einstellungen and Einrichtung. A quiet «Code zum Verbinden anzeigen» asks the app for a code with the
// page's token; the box shows it with «Kopieren», the instruction and «Neuer Code», and follows its state in
// /api/erweiterung/stand: connected, run out or used twice, then with a new code at once. No countdown.
// Only one code counts, so showing one in a box takes the code out of every other box of the page.
(() => {
  const L = window.VerbindungscodeLogik;
  if (!L || !window.App) return;
  const { holen, senden, el } = window.App;
  const FOLLOW_MS = 2000;
  const boxes = new Set();

  /**
   * Puts the button into `host`; `satz` is the page's set of texts (Sie or du), or a function that names it, and
   * `onConnected` runs when an extension connected with the code shown here.
   */
  function mount(host, { satz, onConnected } = {}) {
    const words = () => L.words(typeof satz === "function" ? satz() : satz);
    let nummer = null;
    let timer = null;
    const box = { reset: () => { stop(); idle(); } };
    boxes.add(box);

    function stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      nummer = null;
    }

    function quiet(text, action) {
      return el("button", { type: "button", class: "btn btn--quiet btn--sm", onclick: action }, text);
    }

    function idle(...before) {
      host.replaceChildren(...before, el("div", { class: "btn-row" }, quiet(words().show, () => show())));
    }

    function failed(error) {
      idle(el("p", { class: "status-line connect-code__fehler", role: "status" }, error.message));
    }

    function drawCode(code, ...before) {
      const copy = quiet(words().copy, async () => {
        try {
          await navigator.clipboard.writeText(L.copyValue(code));
          copy.textContent = words().copied;
          copy.dataset.copied = "";
        } catch {
          // The button keeps «Kopieren»: the clipboard said no, and the code stays readable in the box
        }
      });
      const shown = el("div", { class: "connect-code" },
        el("span", { class: "connect-code__value", "aria-hidden": "true" }, L.shown(code)),
        el("span", { class: "visually-hidden" }, L.spoken(code)),
        copy);
      host.replaceChildren(...before, shown, el("p", { class: "field__hint connect-code__hint" }, words().instruction),
                           el("div", { class: "btn-row" }, quiet(words().newCode, () => show())));
      shown.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    async function show(...before) {
      for (const other of boxes) if (other !== box) other.reset();
      stop();
      try {
        const answer = await senden("/api/erweiterung/code", {});
        nummer = answer.nummer;
        drawCode(answer.code, ...before);
        timer = setInterval(follow, FOLLOW_MS);
      } catch (error) {
        failed(error);
      }
    }

    async function follow() {
      const asked = nummer;
      let state = null;
      try {
        state = await holen("/api/erweiterung/stand");
      } catch {
        return;  // the next round asks again; the box keeps the code
      }
      if (asked === null || asked !== nummer) return;
      const view = L.view(state.codes, asked);
      if (view.kind === "code") return;
      stop();
      if (view.kind === "verbunden") {
        host.replaceChildren(el("p", { class: "status-line connect-code__ok", role: "status" },
                                words().connected(view.browser)));
        if (onConnected) onConnected();
      } else if (view.kind === "doppelt") {
        show(el("p", { class: "notice__body connect-code__doppelt", role: "status" }, words().twice));
      } else {
        idle(el("p", { class: "status-line", role: "status" }, words().expired));
      }
    }

    idle();
    return box;
  }

  window.Verbindungscode = { mount };
})();
