"use strict";
// The tabs of Stellen on one row (#568, UI/UX ruling 10.12.2026): where they do not fit, the row nav#reiter scrolls
// sideways inside itself. data-more on the row names the side with more tabs ("start", "end", "both"), and stellen.css
// fades that edge; it follows every change of the row's width (counts, language, fonts). The active tab is scrolled
// fully clear of the fade, without moving the page. Used by Stellen and Firmen.
(function (global) {
  const FADE_PX = 24;          // the fade of stellen.css
  const FOCUS_RING_PX = 4;     // outline 2px with offset 2px
  const CLEAR_PX = FADE_PX + FOCUS_RING_PX;
  const SUB_PIXEL = 1;

  /** The sides of a row with tabs beyond its edge: "", "start", "end" or "both". */
  function more(scrollLeft, clientWidth, scrollWidth) {
    const start = scrollLeft > SUB_PIXEL;
    const end = scrollLeft + clientWidth < scrollWidth - SUB_PIXEL;
    return start && end ? "both" : start ? "start" : end ? "end" : "";
  }

  /** A scroll position near an end goes to that end, so no fade stands over the last few pixels of the row. */
  function snapped(target, max) {
    if (target >= max - CLEAR_PX) return max;
    if (target <= CLEAR_PX) return 0;
    return target;
  }

  function mark(nav) {
    const side = more(nav.scrollLeft, nav.clientWidth, nav.scrollWidth);
    if (side) nav.dataset.more = side;
    else delete nav.dataset.more;
  }

  /** A tab fully clear of the fade, focus ring included; only the row scrolls, never the page. */
  function reveal(nav, tab) {
    const row = nav.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    const shift = box.left < row.left + CLEAR_PX ? box.left - (row.left + CLEAR_PX)
      : box.right > row.right - CLEAR_PX ? box.right - (row.right - CLEAR_PX) : 0;
    if (shift) nav.scrollLeft = snapped(nav.scrollLeft + shift, nav.scrollWidth - nav.clientWidth);
    mark(nav);
  }

  /** The active tab in view, as after a change of tab. */
  function showActive(nav) {
    const tab = nav.querySelector('[aria-current="page"]');
    if (tab) reveal(nav, tab);
    else mark(nav);
  }

  /** After a change of words or width: the focused tab in view, or else the active one, as they may have moved. */
  function keepInView(nav) {
    const focused = global.document?.activeElement?.closest?.(".tabs__tab");
    if (focused && nav.contains(focused)) reveal(nav, focused);
    else showActive(nav);
  }

  /** Keeps data-more right, and the tab that matters in view, while the row scrolls or its width or words change. */
  function watch(nav) {
    if ("tabRow" in nav.dataset) return;
    nav.dataset.tabRow = "";
    nav.addEventListener("scroll", () => mark(nav), { passive: true });
    // The browser brings a focused tab only to the edge, under the fade (MUST 1 of the ruling).
    nav.addEventListener("focusin", (event) => {
      const tab = event.target.closest(".tabs__tab");
      if (tab) reveal(nav, tab);
    });
    // Counts and language change the words in the row; a MutationObserver sees that at once, also where no frame
    // is drawn, and the ResizeObserver sees every other change of width.
    if (global.MutationObserver) {
      new global.MutationObserver(() => keepInView(nav)).observe(nav, { subtree: true, childList: true, characterData: true });
    }
    if (global.ResizeObserver) {
      const observer = new global.ResizeObserver(() => keepInView(nav));
      observer.observe(nav);
      for (const tab of nav.children) observer.observe(tab);
    }
    global.document?.fonts?.ready.then(() => showActive(nav));
    mark(nav);
  }

  const TabRow = { more, snapped, showActive, watch };
  if (typeof module !== "undefined") module.exports = TabRow;
  else {
    global.TabRow = TabRow;
    const nav = global.document?.getElementById("reiter");
    if (nav) { watch(nav); showActive(nav); }
  }
})(typeof window !== "undefined" ? window : globalThis);
