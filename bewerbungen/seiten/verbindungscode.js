"use strict";
// The box with the code to connect the extension (#470, G137; docs/design/erweiterung-lokal.md, «Sichtbare Schritte»
// 16–18), on Einstellungen and Einrichtung. A quiet «Code zum Verbinden anzeigen» asks the app for a code with the
// page's token; the box shows it with «Kopieren», the instruction and «Neuer Code», and follows its state in
// /api/erweiterung/stand: connected, run out or used twice, then with a new code at once. No countdown.
// Only one code counts, so while a box shows one, no other box of the page offers a code (UI/UX ruling on #470).
(() => {
  const L = window.VerbindungscodeLogik;
  if (!L || !window.App) return;
  const { holen, senden, el } = window.App;
  const boxes = new Set();

  const holdsElsewhere = box => [...boxes].some(other => other !== box && other.holds());
  const offerWhereFree = () => { for (const box of boxes) box.offer(); };

  /**
   * Puts the button into `host`; `satz` is the page's set of texts (Sie or du), or a function that names it, and
   * `onPairingsChanged` runs when a code shown here made a pairing or, used twice, deleted it.
   */
  function mount(host, { satz, onPairingsChanged } = {}) {
    const words = () => L.words(typeof satz === "function" ? satz() : satz);
    const changed = () => { if (onPairingsChanged) onPairingsChanged(); };
    let nummer = null;
    let timer = null;
    let holding = false;   // a code shown here counts: open, or asked for
    let connectedAt = null;
    let offerRow = null;
    const box = {
      holds: () => holding,
      offer: () => { if (offerRow) offerRow.hidden = holdsElsewhere(box); },
    };
    boxes.add(box);

    function stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      nummer = null;
      connectedAt = null;
    }

    function release() {
      holding = false;
      offerWhereFree();
    }

    function quiet(text, action) {
      return el("button", { type: "button", class: "btn btn--quiet btn--sm", onclick: action }, text);
    }

    function idle(...before) {
      offerRow = el("div", { class: "btn-row" }, quiet(words().show, () => show()));
      host.replaceChildren(...before, offerRow);
      box.offer();
    }

    function failed(error) {
      release();
      idle(el("p", { class: "status-line connect-code__fehler", role: "status" }, error.message));
    }

    function copyButton(code) {
      const said = el("span", { class: "visually-hidden", role: "status" });
      const copy = quiet(words().copy, async () => {
        try {
          await navigator.clipboard.writeText(L.copyValue(code));
        } catch {
          return;  // the button keeps «Kopieren»: the clipboard said no, and the code stays readable in the box
        }
        copy.textContent = words().copied;
        copy.dataset.copied = "";
        said.textContent = words().copied;
        setTimeout(() => {
          copy.textContent = words().copy;
          delete copy.dataset.copied;
          said.textContent = "";
        }, L.COPIED_MS);
      });
      return [copy, said];
    }

    function drawCode(code, ...before) {
      offerRow = null;
      const shown = el("div", { class: "connect-code" },
        el("span", { class: "connect-code__value", "aria-hidden": "true" }, L.shown(code)),
        el("span", { class: "visually-hidden" }, L.spoken(code)),
        ...copyButton(code));
      host.replaceChildren(...before, shown, el("p", { class: "connect-code__hint" }, words().instruction),
                           el("div", { class: "btn-row" }, quiet(words().newCode, () => show())));
      shown.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    async function show(...before) {
      stop();
      holding = true;
      offerWhereFree();
      try {
        const answer = await senden("/api/erweiterung/code", {});
        nummer = answer.nummer;
        drawCode(answer.code, ...before);
        timer = setInterval(follow, L.FOLLOW_MS);
      } catch (error) {
        failed(error);
      }
    }

    function connected(browser) {
      offerRow = null;
      host.replaceChildren(el("p", { class: "status-line connect-code__ok", role: "status" }, words().connected(browser)));
      connectedAt = Date.now();
      release();
      changed();
    }

    async function follow() {
      const asked = nummer;
      let state = null;
      try {
        state = await holen("/api/erweiterung/stand");
      } catch {
        return;  // the next round asks again; the box keeps what it shows
      }
      if (asked === null || asked !== nummer) return;
      const view = L.view(state.codes, asked);
      if (connectedAt !== null) return followConnected(view);
      if (view.kind === "code") return;
      if (view.kind === "verbunden") return connected(view.browser);
      stop();
      if (view.kind === "doppelt") return twice();
      release();
      idle(el("p", { class: "status-line", role: "status" }, words().expired));
    }

    // A used code still proves itself until it runs out, so a second use can still come and delete the pairing
    function followConnected(view) {
      if (view.kind === "doppelt") {
        stop();
        return twice();
      }
      if (view.kind !== "verbunden" || Date.now() - connectedAt > L.CODE_MS) stop();
    }

    function twice() {
      changed();
      return show(el("p", { class: "connect-code__doppelt", role: "status" }, words().twice));
    }

    idle();
    return box;
  }

  window.Verbindungscode = { mount };
})();
