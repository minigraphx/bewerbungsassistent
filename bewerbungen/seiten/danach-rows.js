"use strict";
// The rows under «Danach» on Heute (#352, #526): a task, the lines under it and its button. Job and firm stand on a
// line of their own and so does a full sentence such as «Nachfragen ist heute fällig, …»; short facts share a «·» line
// (dot-line.js; the page keeps the list clear of line ends in «·» with DotLine.watchLineEnds). A line that ends
// without a full stop carries a hidden comma, so a screen reader hears where it ends (WCAG 1.3.1). Built from the
// page's `el`, so the layout test lays out exactly these rows (tests/danach_meta_lines.test.cjs).
(root => {
  const overview = () => (typeof module !== "undefined" ? require("./uebersicht-logik.js") : root.UebersichtLogik);
  const dotLine = () => (typeof module !== "undefined" ? require("./dot-line.js") : root.DotLine);

  const SENTENCE_END = /[.!?]$/;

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

  /** A span.today__meta-line; one before another and without a full stop ends in a hidden comma, as dot-line.js does. */
  function metaLine(line, more, el) {
    const comma = more && !isSentence(line[line.length - 1]) ? el("span", { class: "visually-hidden" }, ",") : null;
    return el("span", { class: "today__meta-line" }, dotLine().render(line, el), comma);
  }

  /** An li.today__task: the title, a line of `unter` ({ parts, job }) per span.today__meta-line and the button. */
  function row(titel, unter, knopf, el) {
    const meta = lines(unter.parts, unter.job);
    const shown = meta.map((line, index) => metaLine(line, index < meta.length - 1, el));
    return el("li", { class: "today__task" },
      el("span", { class: "today__task-text" }, el("strong", {}, titel),
        shown.length ? el("span", { class: "today__meta" }, shown.flatMap((line, index) => (index ? [" ", line] : [line]))) : null),
      knopf);
  }

  const api = { under, lines, row, isSentence };
  if (typeof module !== "undefined") module.exports = api;
  else root.DanachRows = api;
})(typeof window !== "undefined" ? window : globalThis);
