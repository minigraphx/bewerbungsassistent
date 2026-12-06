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

  // A button only where the server says adopting adds a term (UI/UX ruling 6.12.2026), named after its line
  function knopfFuer(notiz, grundId) {
    if (!notiz.uebernehmbar) return null;
    const knopf = el("button", { type: "button", class: "btn btn--sm", "aria-label": L.knopfName(notiz.zeile),
      "aria-describedby": grundId }, L.knopf());
    knopf.addEventListener("click", () => uebernehme(notiz.zeile, knopf));
    return el("span", { class: "nicht-gesucht__knopf" }, knopf);
  }

  function eintrag(notiz, index) {
    const grundId = `nicht-gesucht-grund-${index}`;
    const grund = window.DotLine.render([notiz.grund, notiz.alle_gesucht ? L.alleGesucht() : ""], el);
    return el("li", { class: "nicht-gesucht__eintrag" },
      el("span", { class: "nicht-gesucht__zeile", title: notiz.zeile }, L.kurz(notiz.zeile)),
      el("span", { class: "nicht-gesucht__grund caption", id: grundId }, ...grund),
      knopfFuer(notiz, grundId));
  }

  /**
   * Draws the lines as /api/suche/liste gives them in `nicht_gesucht`; the block keeps whether the person opened it.
   * After an adoption the page loads the list anew and this draws the line by the same rule; the focus stays on the
   * status line, as nothing here takes it.
   * @param {{zeile: string, grund: string, uebernehmbar: boolean, alle_gesucht: boolean}[]} notizen
   */
  function zeige(notizen) {
    const liste = Array.isArray(notizen) ? notizen : [];
    $("nicht-gesucht").hidden = !liste.length;
    $("nicht-gesucht-titel").textContent = liste.length ? L.titel(liste.length) : "";
    $("nicht-gesucht-liste").replaceChildren(...liste.map(eintrag));
  }

  return { zeige };
})();
