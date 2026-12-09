"use strict";
// The language of the documents in the header of an application's page (#438, G12, UI/UX ruling of 23.11.2026): the
// line under the title, «Ändern» opening the group «Sprache der Unterlagen» in place, a button per application
// language that saves at once, and the message about a drafted letter after a change. Words in
// unterlagen-sprache-logik.js; tests in tests/unterlagen_sprache_seite.test.cjs.
(function (global) {
  const Logik = () => global.UnterlagenSpracheLogik;

  /**
   * `parts` holds the elements of bewerbung.html by role; `senden` posts, `reload()` loads the page anew, `message(text,
   * aktionen)` shows the message after a change, `draft()` and `edit()` are its actions.
   */
  function connect({ el, senden, parts, reload, message, draft, edit, failed }) {
    const { line, group, buttons, hint, change, settings, announce, cvHint } = parts;
    let state = null;
    let page = { id: "", sent: false, du: false, ownLetter: false, approved: false, pdfs: false, ai: false };
    let saving = false;
    let lastDrawn = "";

    const link = part => (typeof part === "object" ? el("a", { class: "link", href: part.href }, part.text) : part);

    function close() {
      group.hidden = true;
      change.setAttribute("aria-expanded", "false");
    }

    function drawLine() {
      const shown = Logik().line(state, page.sent);
      line.hidden = !shown;
      if (!shown) return close();
      line.querySelector("#unterlagen-sprache-zeile").replaceChildren(...global.DotLine.render(shown.teile, el));
      change.hidden = !shown.aendern;
      settings.hidden = !shown.einstellungen;
      if (!shown.aendern) close();
    }

    function drawGroup() {
      buttons.replaceChildren(...Logik().buttons(state).map(choice => el("button", {
        type: "button", class: choice.gewaehlt ? "btn btn--primary" : "btn", "aria-pressed": String(choice.gewaehlt),
        "data-sprache": choice.code, onclick: () => choose(choice.code),
      }, choice.name)));
      hint.replaceChildren(...Logik().groupHint(state, page.du).map(row => el("p", {}, ...row.map(link))));
    }

    function drawCvHint() {
      const row = page.ownCv ? null : Logik().dataHint(state, page.du);
      cvHint.hidden = !row;
      cvHint.replaceChildren(...(row || []).map(link));
    }

    async function choose(code) {
      if (saving) return;
      if (code === state.sprache) {
        close();
        change.focus();
        return;
      }
      saving = true;
      const before = state;
      const known = page;  // before the reload: the approval the change lifts
      try {
        await senden("/api/bewerbung", { id: page.id, sprache: code });
        close();
        change.focus();
        announce.textContent = Logik().announcement(code);
        const after = await reload();
        const shown = Logik().afterChange(before, after || { ...before, sprache: code }, known);
        if (shown) message(shown.text, shown.aktionen.map(a => ({ text: a.text, ausfuehren: a.art === "entwerfen" ? draft : edit })));
      } catch (error) {
        failed(error);
      } finally {
        saving = false;
      }
    }

    change.addEventListener("click", () => {
      const open = group.hidden;
      group.hidden = !open;
      change.setAttribute("aria-expanded", String(open));
      if (open) buttons.querySelector("[aria-pressed=true]")?.focus();
    });
    group.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      close();
      change.focus();
    });

    /** Draw for the answer of /api/bewerbung; `options` as the page knows them. Returns the state drawn. */
    function show(answer, options) {
      // The page looks again every few seconds (App.beobachten): an unchanged answer keeps the buttons and the focus.
      const drawn = JSON.stringify([answer.unterlagen_sprache || null, { ...page, ...options }]);
      if (drawn === lastDrawn) return state;
      lastDrawn = drawn;
      state = answer.unterlagen_sprache || null;
      page = { ...page, ...options };
      if (!state) {
        line.hidden = true;
        cvHint.hidden = true;
        return close();
      }
      drawLine();
      drawGroup();
      drawCvHint();
      return state;
    }

    group.setAttribute("aria-label", Logik().groupLabel());
    return { show, state: () => state };
  }

  const PARTS = { line: "unterlagen-sprache", group: "unterlagen-sprache-gruppe", buttons: "unterlagen-sprache-knoepfe",
    hint: "unterlagen-sprache-hinweis", change: "unterlagen-sprache-aendern", settings: "unterlagen-sprache-einstellungen",
    announce: "unterlagen-sprache-ansage", cvHint: "cv-sprache-hinweis" };
  const LETTER_STEP = "s-anschreiben";

  /**
   * On bewerbung.html: finds its parts, draws after every answer of /api/bewerbung (event `bewerbung-geladen`) and
   * shows the message in the line at the top. `reload` is the page's load, `go(id)` opens a step, `du()` and `ai()` say
   * the form of address and whether the AI is on.
   */
  function attach({ document, el, senden, reload, go, du, ai, failed }) {
    const byId = id => document.getElementById(id);
    const parts = Object.fromEntries(Object.entries(PARTS).map(([role, id]) => [role, byId(id)]));
    const widget = connect({
      el, senden, parts, failed,
      reload: async () => { await reload(); return widget.state(); },
      message: (text, aktionen) => global.Meldungen.zeige(byId("status-oben"), text, "hinweis", { aktionen }),
      draft: () => { go(LETTER_STEP); byId("ki-entwerfen").focus(); byId("ki-entwerfen").click(); },
      edit: () => { go(LETTER_STEP); byId("anschreiben-aendern").click(); },
    });
    document.addEventListener("bewerbung-geladen", event => {
      const d = event.detail;
      widget.show(d, { id: d.bewerbung.id, sent: global.LoeschenLogik.isSent(d.bewerbung), du: du(), ai: ai(),
        ownCv: d.eigener_lebenslauf, ownLetter: d.eigenes_anschreiben, approved: Boolean(d.anschreiben_freigabe?.freigegeben),
        pdfs: Object.values(d.pdfs || {}).some(Boolean) });
    });
    return widget;
  }

  global.UnterlagenSprache = { connect, attach };
})(typeof window !== "undefined" ? window : globalThis);
