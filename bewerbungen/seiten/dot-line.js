"use strict";
// «·» lines, the same on every page (#331, #337, #340): «Vorschlag der KI · 1 Änderung», «2 Seiten · enger gesetzt».
// A line may break beside an inline-block despite a no-break space, so a «·» between two parts could start a line.
// Each part therefore breaks only as a whole (.whole-part in stil.css) and carries the «·» after it; the plain space
// between two parts is the only place a line breaks. Screen readers skip the «·» and hear a comma.
// `render` has no DOM of its own: the page passes App.el, so it runs in node (tests/dot_line.test.cjs).
// A line that wraps would still end in «·»; `watchLineEnds` hides that «·» on a laid-out page (#526), keeping its
// width so nothing moves, and the hidden comma stays for screen readers (tests/danach_meta_lines.test.cjs).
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

  /** Hides the «·» of each part in `container` whose next part starts a new line; a container out of view stays. */
  function clearLineEnds(container) {
    if (!container.getClientRects().length) return;
    const parts = [...container.querySelectorAll(".whole-part")];
    parts.forEach(part => part.classList.remove(LINE_END));
    const ending = parts.filter(part => {
      const next = part.nextElementSibling;
      return next && next.classList.contains("whole-part")
        && next.getBoundingClientRect().top >= part.getBoundingClientRect().bottom - ROUNDING_PX;
    });
    ending.forEach(part => part.classList.add(LINE_END));
  }

  /** Keeps `container` clear of line ends in «·» when it is drawn anew, as fonts load and as its width changes. */
  function watchLineEnds(container) {
    const clear = () => clearLineEnds(container);
    clear();
    if (root.document?.fonts) root.document.fonts.ready.then(clear);
    if (typeof root.ResizeObserver === "function") new root.ResizeObserver(clear).observe(container);
    if (typeof root.MutationObserver === "function") {
      new root.MutationObserver(clear).observe(container, { childList: true, subtree: true, characterData: true });
    }
  }

  const api = { render, clearLineEnds, watchLineEnds };
  if (typeof module !== "undefined") module.exports = api;
  else root.DotLine = api;
})(typeof window !== "undefined" ? window : globalThis);
