"use strict";
// «Nicht jetzt» and «Passt nicht» by the day a hit was decided (#492, G140), without DOM. A week runs from Monday to
// Sunday. Days are ISO dates without time: today is the app's own day from /api/suche/liste, so neither the browser's
// clock nor its timezone moves a hit into another group.
(function (global) {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
  const GROUPED_STATES = ["archiviert", "verworfen"];
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: deutsch => texts().t(deutsch) };
  const GROUPS = [
    { name: "diese-woche", titel: () => Texte.t("Diese Woche") },
    { name: "letzte-woche", titel: () => Texte.t("Letzte Woche") },
    { name: "frueher", titel: () => Texte.t("Früher") },
  ];

  /** Milliseconds of an ISO day at midnight UTC, or null for anything that is no real date. */
  function dayValue(day) {
    const parts = typeof day === "string" ? ISO_DAY.exec(day) : null;
    if (!parts) return null;
    const [year, month, date] = parts.slice(1).map(Number);
    const value = Date.UTC(year, month - 1, date);
    const back = new Date(value);
    return back.getUTCFullYear() === year && back.getUTCMonth() === month - 1 && back.getUTCDate() === date ? value : null;
  }

  /** Which group a decision day falls in, seen from `heute`; no day, or no date, is «Früher». */
  function woche(day, heute) {
    const value = dayValue(day);
    const today = dayValue(heute);
    if (value === null || today === null) return "frueher";
    const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
    if (value >= monday) return "diese-woche";
    return value >= monday - 7 * DAY_MS ? "letzte-woche" : "frueher";
  }

  /** Newest decision first, hits without a day last; among equals the one found last comes first. */
  function geordnet(treffer) {
    const decided = t => (dayValue(t.entschieden_am) === null ? "" : t.entschieden_am);
    return [...treffer].sort((a, b) => decided(b).localeCompare(decided(a))
      || (b.gefunden_am || "").localeCompare(a.gefunden_am || ""));
  }

  /** The groups with hits, in their order, each { name, titel, treffer } with its hits newest first. */
  function gruppen(treffer, heute) {
    const ordered = geordnet(treffer);
    return GROUPS.map(group => ({ name: group.name, titel: group.titel(), treffer: ordered.filter(t => woche(t.entschieden_am, heute) === group.name) }))
      .filter(group => group.treffer.length > 0);
  }

  /** The rows of the list: each group's heading as a real h2, so a screen reader finds it, then its hits.
   * `el` is App.el, `row` draws one hit. */
  function mitTiteln(groups, el, row) {
    return groups.flatMap(group => [el("h2", { class: "search__group" }, group.titel), ...group.treffer.map(row)]);
  }

  /** True for the tabs that list by the day of the decision. */
  const gruppiert = zustand => GROUPED_STATES.includes(zustand);

  /** The local day of this computer as an ISO date, for a list that came without the app's day. */
  function lokalerTag(now) {
    const pad = number => String(number).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  const logik = { woche, geordnet, gruppen, mitTiteln, gruppiert, lokalerTag };
  if (typeof module !== "undefined") module.exports = logik;
  else global.EntschiedenLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
