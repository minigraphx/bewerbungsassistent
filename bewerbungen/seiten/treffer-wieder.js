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

  /**
   * Notice D/E above the decision of a hit that came back after «Nicht jetzt» (#484). Link F shows the old hit, which
   * stays under «Nicht jetzt»; `zeige(id)` is the page's way there. Without the old hit in `alle` there is no link.
   */
  function zurueckgestellt(treffer, satz, alle, zeige) {
    const notice = W.setAsideNotice(treffer, satz);
    if (!notice) return null;
    const old = alle.find(t => t.id === notice.id && t.zustand === "archiviert");
    return el("div", { class: "notice" }, el("span", { class: "notice__title" }, notice.title),
      notice.text ? el("p", { class: "notice__body" }, notice.text) : null,
      old ? el("p", { class: "notice__body" }, el("a", { href: "#nicht-jetzt", onclick: () => zeige(old.id) }, notice.linkText)) : null);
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
  function gleicheInserate(treffer) {
    const same = W.sameAds(treffer);
    if (!same) return null;
    return el("details", { class: "search__same" }, el("summary", {}, same.summary),
      el("ul", { class: "search__more" }, same.links.map(ad => el("li", {}, outside(ad.link, ad.text)))));
  }

  window.TrefferWieder = { zeile, zurueckgestellt, vermittler, marke, gleicheInserate };
})();
