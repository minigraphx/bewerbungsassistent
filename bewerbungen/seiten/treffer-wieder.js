"use strict";
// Stellen, known jobs (G109, #385): the line of a discarded or set-aside job advertised again, the notice of a hit that
// came back after «Nicht jetzt» (#484), the notice of a recruiter's ad that
// may be a saved job, its chip in the list, and the same ad of one portal behind a details. Words in wieder-logik.js;
// every text goes in with textContent (App.el), every address passed WiederLogik.safeLink.
(() => {
  const { el } = window.App;
  const W = window.WiederLogik;
  const outside = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text);

  /** Below the head of a hit under «Passt nicht» or «Nicht jetzt» (H, #484): when it came again, and the new ad. */
  function zeile(treffer, satz) {
    const line = W.discardedLine(treffer, satz) || W.archivedLine(treffer);
    return line ? el("p", { class: "search__hint" }, `${line.text} `, outside(line.link, line.linkText)) : null;
  }

  // The id whose row takes focus once «Nicht jetzt» is rendered: link F changes the address, and every hashchange
  // handler (suchbegriffe-start.js first, then treffer.js) renders the list anew, replacing each row button. Focus waits
  // for the next frame, after the last of them (UI/UX ruling on #484).
  let focusAfterRender = null;

  /**
   * Notice D/E above the decision of a hit that came back after «Nicht jetzt» (#484). Link F shows the old hit, which
   * stays under «Nicht jetzt»; `zeige(id)` is the page's way there. Without the old hit in `alle` there is no link.
   */
  function zurueckgestellt(treffer, satz, alle, zeige) {
    const notice = W.setAsideNotice(treffer, satz);
    if (!notice) return null;
    const old = alle.find(t => t.id === notice.id && t.zustand === "archiviert");
    const open = event => {
      event?.preventDefault();  // the page sets the address itself, once
      focusAfterRender = old.id;
      zeige(old.id);
    };
    return el("div", { class: "notice" }, el("span", { class: "notice__title" }, notice.title),
      notice.text ? el("p", { class: "notice__body" }, notice.text) : null,
      old ? el("p", { class: "notice__body" }, el("a", { href: "#nicht-jetzt", onclick: open }, notice.linkText)) : null);
  }

  /** After the list of «Nicht jetzt» is rendered following link F: focus on the selected row, scrolled into view. */
  function fokus(liste, zustand) {
    if (focusAfterRender === null || zustand !== "archiviert") return;
    focusAfterRender = null;
    requestAnimationFrame(() => {
      const row = liste.querySelector('button.hit[aria-current="true"]');  // the row of the last render
      if (!row) return;
      row.focus();
      row.scrollIntoView({ block: "nearest" });
    });
  }

  /** The hit stays listed; the notice names the saved jobs it may be, and the person decides. */
  function vermittler(treffer, titel) {
    const found = W.suspected(treffer);
    if (!found) return null;
    return el("div", { class: "notice" }, el("span", { class: "notice__title" }, titel),
      el("p", { class: "notice__body" }, found.sentence),
      el("ul", { class: "search__more" }, found.entries.map(e => el("li", {}, el("a", { href: e.href }, e.text)))));
  }

  /** The chip in the row of such a hit, or "" so that the «·» line leaves it out. */
  function marke(treffer) {
    return W.suspected(treffer) ? el("span", { class: "term term--flag" }, el("span", { class: "term__word" }, W.SUSPECT_MARK)) : "";
  }

  /** „Dasselbe Inserat 4-mal mehr auf jobs.ch“, closed; a link per ad with its day. */
  function gleicheInserate(treffer, namen = {}) {
    const same = W.sameAds(treffer, namen);
    if (!same) return null;
    return el("details", { class: "search__same" }, el("summary", {}, same.summary),
      el("ul", { class: "search__more" }, same.links.map(ad => el("li", {}, outside(ad.link, ad.text)))));
  }

  window.TrefferWieder = { zeile, zurueckgestellt, fokus, vermittler, marke, gleicheInserate };
})();
