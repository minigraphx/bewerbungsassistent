"use strict";
// «·» lines, the same on every page (#331, #337, #340): «Vorschlag der KI · 1 Änderung», «2 Seiten · enger gesetzt».
// A line may break beside an inline-block despite a no-break space, so a «·» between two parts could start a line.
// Each part therefore breaks only as a whole (.whole-part in stil.css) and carries the «·» after it; the plain space
// between two parts is the only place a line breaks. Screen readers skip the «·» and hear a comma.
// `render` has no DOM of its own: the page passes App.el, so it runs in node (tests/dot_line.test.cjs).
// A line that wraps would still end in «·»; the page watcher hides that «·» on every page (#526, #554), keeping its
// width so nothing moves, and the hidden comma stays for screen readers (tests/dot_line_ends_layout.test.cjs).
(root => {
  const LINE_END = "whole-part--line-end";
  // A part is on the next line when it starts below the bottom of the part before it, give or take a rounding.
  const ROUNDING_PX = 1;
  const DOT = "\u00a0·";

  /** `parts` as nodes for replaceChildren or App.el; empty parts are left out, so no «·» stands alone. */
  function render(parts, el) {
    const kept = parts.filter(part => part !== "" && part !== null && part !== undefined);
    const last = kept.length - 1;
    const wholes = kept.map((part, index) => (index === last
      ? el("span", { class: "whole-part" }, part)
      : el("span", { class: "whole-part" },
        part, el("span", { "aria-hidden": "true" }, DOT), el("span", { class: "visually-hidden" }, ","))));
    return wholes.flatMap((whole, index) => (index === 0 ? [whole] : [" ", whole]));
  }

  /** Where `part` is drawn, as its first and last box, or null when it is not drawn (hidden, closed, out of the page). */
  function placeOf(part) {
    const boxes = part.getClientRects();
    return boxes.length ? { top: boxes[0].top, bottom: boxes[boxes.length - 1].bottom } : null;
  }

  /**
   * The parts in `scope` that should hide their «·», and those that should show it: every place is read before any
   * class is written, so a rescan costs one layout. A part that is not drawn keeps its class.
   */
  function lineEndsIn(scope) {
    const parts = [...scope.querySelectorAll(".whole-part")];
    const places = new Map(parts.map(part => [part, placeOf(part)]));
    const hide = [];
    const show = [];
    for (const part of parts) {
      const place = places.get(part);
      if (!place) continue;
      const next = part.nextElementSibling;
      const nextPlace = next && next.classList.contains("whole-part") ? places.get(next) ?? placeOf(next) : null;
      const ends = Boolean(nextPlace) && nextPlace.top >= place.bottom - ROUNDING_PX;
      if (ends !== part.classList.contains(LINE_END)) (ends ? hide : show).push(part);
    }
    return { hide, show };
  }

  /** Hides the «·» of each part in `container` whose next part starts a new line; a container out of view stays. */
  function clearLineEnds(container) {
    if (!container.getClientRects().length) return;
    const { hide, show } = lineEndsIn(container);
    hide.forEach(part => part.classList.add(LINE_END));
    show.forEach(part => part.classList.remove(LINE_END));
  }

  // One watcher for the whole page (#554): any «·» line on any page, drawn now or later, in a dialog or a list.
  const WATCHED_ATTRIBUTES = ["hidden", "open", "style", "class"];
  let watching = false;
  let pending = null;

  function rescan() {
    if (pending !== null) root.clearTimeout(pending);
    pending = null;
    if (root.document?.body) clearLineEnds(root.document.body);
  }

  // Fonts and the start cost one rescan however often they ask; a timer, since animation frames may not run in a
  // page in the background. The observers rescan at once: each hands over all changes since its last call in one go,
  // before the page is painted, so a drawn line never shows its «·» at a line end.
  function schedule() {
    if (pending === null) pending = root.setTimeout(rescan, 0);
  }

  const withoutLineEnd = value => (value || "").split(/\s+/).filter(name => name && name !== LINE_END).join(" ");
  // The watcher's own writes are only the line-end class; were they to count, hiding a «·» would start another rescan.
  const ownWrite = record => record.type === "attributes" && record.attributeName === "class"
    && withoutLineEnd(record.oldValue) === withoutLineEnd(record.target.getAttribute("class"));

  function watchPage() {
    const document = root.document;
    // only a page a browser lays out; a page test's stand-in DOM has no places to read
    if (watching || typeof document?.body?.getClientRects !== "function" || typeof root.setTimeout !== "function") return;
    watching = true;
    if (typeof root.MutationObserver === "function") {
      new root.MutationObserver(records => { if (!records.every(ownWrite)) rescan(); }).observe(document.body, {
        childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true,
        attributeFilter: WATCHED_ATTRIBUTES,
      });
    }
    if (typeof root.ResizeObserver === "function") {
      const resized = new root.ResizeObserver(() => rescan());
      resized.observe(document.documentElement);
      resized.observe(document.body);
    }
    if (document.fonts) {
      document.fonts.ready.then(schedule);
      document.fonts.addEventListener?.("loadingdone", schedule);
    }
    schedule();
  }

  /** Keeps `container`, like every «·» line of the page, clear of line ends in «·»; the page watcher does the work. */
  function watchLineEnds(container) {
    watchPage();
    if (container) schedule();
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", watchPage);
    else watchPage();
  }

  const api = { render, clearLineEnds, watchLineEnds };
  if (typeof module !== "undefined") module.exports = api;
  else root.DotLine = api;
})(typeof window !== "undefined" ? window : globalThis);
