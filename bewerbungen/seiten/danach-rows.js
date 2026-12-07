"use strict";
// The rows under «Danach» on Heute (#352, #526): a task, the lines under it and its button. Job and firm stand on a
// line of their own and so does a full sentence such as «Nachfragen ist heute fällig, …»; short facts share a «·» line
// (dot-line.js). A line may still wrap between two short facts on a narrow screen, so `clearLineEnds` hides the «·»
// of a part whose next part starts a new line: no line under a task ends in «·». Built from the page's `el`, so the
// layout test lays out exactly these rows (tests/danach_meta_lines.test.cjs).
(root => {
  const overview = () => (typeof module !== "undefined" ? require("./uebersicht-logik.js") : root.UebersichtLogik);
  const dotLine = () => (typeof module !== "undefined" ? require("./dot-line.js") : root.DotLine);

  const SENTENCE_END = /[.!?]$/;
  const LINE_END = "whole-part--line-end";
  // A part is on the next line when it starts below the bottom of the part before it, give or take a rounding.
  const ROUNDING_PX = 1;

  const isSentence = part => SENTENCE_END.test(String(part).trim());

  /** What a to-do says under its title: `parts` in order and `job`, «Stelle, Firma» of a single application. */
  function under(eintrag, t) {
    const L = overview();
    const anzahl = eintrag.eintraege.length;
    if (eintrag.art === "entscheiden" && anzahl > 1) {
      return { parts: [t("heute.durchgang.anzahl", { anzahl }), t("heute.durchgang.unter")], job: "" };
    }
    const { bewerbung, schritt } = eintrag.eintraege[0];
    const job = anzahl > 1 ? "" : [bewerbung.stelle, bewerbung.firma].filter(Boolean).join(", ");
    const jobroom = L.jobroomMeta(eintrag, true);
    if (jobroom) return { parts: jobroom, job };
    if (anzahl > 1) return { parts: [eintrag.eintraege.map(z => z.bewerbung.firma).join(", ")], job };
    return { parts: [job, L.whenText(schritt, t)], job };
  }

  /** The parts as lines: job and firm alone, a full sentence alone, neighbouring short facts together. */
  function lines(parts, job = "") {
    const grouped = parts.filter(Boolean).reduce((done, part) => {
      const alone = part === job || isSentence(part);
      const last = done[done.length - 1];
      return last && !alone && !last.alone
        ? [...done.slice(0, -1), { parts: [...last.parts, part], alone: false }]
        : [...done, { parts: [part], alone }];
    }, []);
    return grouped.map(line => line.parts);
  }

  /** An li.today__task: the title, a span.today__meta-line per line of `unter` ({ parts, job }) and the button. */
  function row(titel, unter, knopf, el) {
    const meta = lines(unter.parts, unter.job);
    return el("li", { class: "today__task" },
      el("span", { class: "today__task-text" }, el("strong", {}, titel),
        meta.length ? el("span", { class: "today__meta" },
          meta.map(line => el("span", { class: "today__meta-line" }, dotLine().render(line, el)))) : null),
      knopf);
  }

  /** Hides the «·» of each part in `container` whose next part starts a new line; it keeps its width, so nothing moves. */
  function clearLineEnds(container) {
    const parts = [...container.querySelectorAll(".whole-part")];
    parts.forEach(part => part.classList.remove(LINE_END));
    const ending = parts.filter(part => {
      const next = part.nextElementSibling;
      return next && next.classList.contains("whole-part")
        && next.getBoundingClientRect().top >= part.getBoundingClientRect().bottom - ROUNDING_PX;
    });
    ending.forEach(part => part.classList.add(LINE_END));
  }

  /** Keeps `container` clear of line ends in «·» as fonts load and its width changes. */
  function watchLineEnds(container) {
    const clear = () => clearLineEnds(container);
    clear();
    if (root.document?.fonts) root.document.fonts.ready.then(clear);
    if (typeof root.ResizeObserver === "function") new root.ResizeObserver(clear).observe(container);
  }

  const api = { under, lines, row, clearLineEnds, watchLineEnds, isSentence };
  if (typeof module !== "undefined") module.exports = api;
  else root.DanachRows = api;
})(typeof window !== "undefined" ? window : globalThis);
