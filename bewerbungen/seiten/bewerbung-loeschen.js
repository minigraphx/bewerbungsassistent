"use strict";
// «Bewerbung löschen» in the box «Bewerbung beenden» of an application's page (#516, G148, option C). Not sent: a text
// button in the danger colour and its hint after a divider; the click asks in the box with the focus on «Behalten»
// (Esc, «Behalten» or a click outside keep it), «Löschen» goes to the list, which shows the line with «Rückgängig».
// Sent: no button, not even a disabled one, only the reason. Words and rule in loeschen-logik.js; tests in
// tests/bewerbung_loeschen_seite.test.cjs.
(function (global) {
  const LL = () => global.LoeschenLogik;

  const leave = url => { global.location.href = url; };

  /**
   * `part` is the element after the end buttons in the box `box`, `go(url)` leaves the page, `failed(error)` shows a
   * failure. The part always has something to say, so drawing it shows the box too.
   */
  function connect({ el, document, senden, part, box, go = leave, failed }) {
    const W = () => LL().words;
    let entry = null;
    let options = { satz: "stelle-sie", withdrawOffered: false, divided: false };
    let asking = false;
    let questions = 0;

    const button = () => part.querySelector("[data-bewerbung-loeschen]");

    function draw() {
      part.hidden = !entry;
      part.classList.toggle("ending-delete--divided", options.divided);
      if (!entry) return;
      if (box) box.hidden = false;
      if (LL().isSent(entry)) {
        part.replaceChildren(el("p", { class: "ending-delete__reason" }, LL().reason(options.satz, options.withdrawOffered)));
      } else if (asking) {
        part.replaceChildren(question());
      } else {
        part.replaceChildren(
          el("button", { type: "button", class: "link ending-delete__button", "data-bewerbung-loeschen": "", onclick: ask }, W().button()),
          el("p", { class: "field__hint ending-delete__hint" }, W().hint()));
      }
    }

    function ask() {
      asking = true;
      draw();
      part.querySelector("[data-behalten]")?.focus();
    }

    function keep({ focus = true } = {}) {
      if (!asking) return;
      asking = false;
      draw();
      if (focus) button()?.focus();
    }

    async function remove() {
      try {
        const answer = await senden(LL().ROUTE, { id: entry.id });
        LL().leavePending(() => global.sessionStorage, answer);
        go("/bewerbungen");
      } catch (fehler) {
        asking = false;
        draw();
        failed(fehler);
        button()?.focus();
      }
    }

    function question() {
      const id = `loeschen-frage-seite-${++questions}`;
      const onkeydown = event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        keep();
      };
      return el("div", { role: "group", "aria-labelledby": id, class: "row-ask__group ending-delete__ask", onkeydown },
        el("p", { class: "row-ask__text" }, el("strong", { id }, W().question()), " ", el("span", {}, W().consequence())),
        el("div", { class: "row-ask__buttons" },
          el("button", { type: "button", class: "btn btn--sm row-ask__delete", onclick: remove }, W().remove()),
          el("button", { type: "button", class: "btn btn--sm", "data-behalten": "", onclick: () => keep() }, W().keep())));
    }

    // A click anywhere else keeps the application; the button that asked is drawn anew, so its own click is gone
    document.addEventListener("click", event => {
      if (!asking || !event.target?.isConnected || part.contains(event.target)) return;
      const active = document.activeElement;
      keep({ focus: !active || active === document.body || part.contains(active) });
    });

    return {
      /** Draw the part for `b`; while it asks, a redraw of the page keeps the question and its focus. */
      show(b, { satz, withdrawOffered, divided }) {
        const same = entry?.id === b.id && asking && !LL().isSent(b);
        entry = b;
        options = { satz, withdrawOffered, divided };
        if (same) return;
        asking = false;
        draw();
      },
    };
  }

  const loeschen = { connect };
  if (typeof module !== "undefined") module.exports = loeschen;
  else global.BewerbungLoeschen = loeschen;
})(typeof window !== "undefined" ? window : globalThis);
