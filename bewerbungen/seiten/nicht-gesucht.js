"use strict";
// Below the term list on Suche einstellen (#494): a closed block with the lines under Keywords the search takes for
// notes, shown only when there are such lines. Each line stands as written with the reason from the server and
// «In die Kernliste übernehmen», which adds its terms like own terms; the note itself stays. The message line of the
// list says what changed and gets the focus, since the page loads anew. Words without DOM in nicht-gesucht-logik.js.
window.NichtGesucht = (() => {
  const { senden, el, status } = window.App;
  const L = window.NichtGesuchtLogik;
  const $ = id => document.getElementById(id);

  function melde(text, art) {
    status($("suchliste-status"), text, art);
    $("suchliste-status").focus();
  }

  function reportNoteNotAdopted(fehler) {
    melde(fehler.message, "fehler");
  }

  async function uebernehme(zeile, knopf) {
    knopf.disabled = true;
    try {
      const { anzahl } = await senden("/api/beruf/notiz-uebernehmen", { zeile });
      melde(L.fertig(anzahl), "ok");
    } catch (fehler) {
      reportNoteNotAdopted(fehler);
    } finally {
      knopf.disabled = false;
      document.dispatchEvent(new CustomEvent("suchprofil-geaendert"));  // after a refusal too: the profile may have changed
    }
  }

  function eintrag(notiz, index) {
    const id = `nicht-gesucht-zeile-${index}`;
    const knopf = el("button", { type: "button", class: "btn btn--sm", "aria-describedby": id }, L.knopf());
    knopf.addEventListener("click", () => uebernehme(notiz.zeile, knopf));
    return el("li", { class: "nicht-gesucht__eintrag" },
      el("span", { class: "nicht-gesucht__zeile", id, title: notiz.zeile }, L.kurz(notiz.zeile)),
      el("span", { class: "nicht-gesucht__grund caption" }, notiz.grund),
      el("span", { class: "nicht-gesucht__knopf" }, knopf));
  }

  /**
   * Draws the lines as /api/suche/liste gives them in `nicht_gesucht`; the block keeps whether the person opened it.
   * @param {{zeile: string, grund: string}[]} notizen
   */
  function zeige(notizen) {
    const liste = Array.isArray(notizen) ? notizen : [];
    $("nicht-gesucht").hidden = !liste.length;
    $("nicht-gesucht-titel").textContent = liste.length ? L.titel(liste.length) : "";
    $("nicht-gesucht-liste").replaceChildren(...liste.map(eintrag));
  }

  return { zeige };
})();
