"use strict";
// One row of the Job-Room panel on the application page (#493, #512): the label, the value as Job-Room wants it with
// its meaning where Job-Room lacks the app language, and Copy. Only where a line may break differs from the stored
// value (UI/UX 5.12.2026): an e-mail breaks after «@» and a web address after its host, the rest kept whole, and an
// address keeps postcode and town together, so it breaks after the comma. Copy always gets the stored string. Built
// with the page's el, so only text nodes and elements, never HTML; no character goes into the text.
(global => {
  const EMAIL = /^([^\s@]+@)([^\s@]+)$/;
  const WEB_ADDRESS = /^([a-z][a-z0-9+.-]*:\/\/[^\s/?#]+)([/?#]\S*)$/i;
  // A Swiss or European postcode of 4 or 5 digits, maybe after a country code (CH-3000), then the town, at the end.
  const POSTCODE_TOWN = /^(.*\S\s+)((?:[A-Z]{1,2}-)?\d{4,5}\s+\p{L}.*)$/u;
  const ADDRESS_KEY = "adresse";

  /**
   * The value in display parts, in order: { text }, { wbr } where a line may break, { whole } to keep on one line
   * unless it alone is wider than the box. The texts joined give the value back unchanged.
   */
  function breakParts(key, value) {
    const text = String(value);
    const found = EMAIL.exec(text) || WEB_ADDRESS.exec(text);
    if (found) return [{ text: found[1] }, { wbr: true }, { whole: found[2] }];
    const address = key === ADDRESS_KEY ? POSTCODE_TOWN.exec(text) : null;
    return address ? [{ text: address[1] }, { whole: address[2] }] : [{ text }];
  }

  /** The parts as nodes: text as is, a kept part in span.copy-row__whole (stil.css). */
  const shown = (el, key, value) => breakParts(key, value).map(part => (part.wbr ? el("wbr")
    : part.whole !== undefined ? el("span", { class: "copy-row__whole" }, part.whole) : part.text));

  // What a Job-Room label means, in its box where Job-Room lacks the app language; read aloud, never copied (#493).
  const meaning = (el, gloss) => (gloss ? [" ", el("span", { class: "copy-row__gloss" }, `(${gloss})`)] : []);

  /**
   * The row of one field: `wert` is { text, gloss } or null when the application lacks it, then `missing` stands in the
   * box and there is nothing to copy. `onCopy` gets the stored text, never what the box shows, then the button and its
   * row. Copy shows `copyLabel` and is named `copyName`, which names the field («Datum kopieren», #570).
   */
  function row(el, { key, name, wert, missing, copyLabel, copyName = copyLabel, onCopy }) {
    let line = null;
    const copy = wert?.text ? el("button", { type: "button", class: "btn btn--sm", "aria-label": copyName,
      onclick: () => onCopy(wert.text, copy, line) }, copyLabel) : null;
    const valueLine = copy ? [el("span", { class: "copy-row__value" }, ...shown(el, key, wert.text), ...meaning(el, wert.gloss)), copy]
      : [el("span", { class: "copy-row__value copy-row__value--missing" }, missing)];
    line = el("div", { class: "copy-row" }, el("dt", {}, name), el("dd", {}, ...valueLine));
    return line;
  }

  const panel = { breakParts, row };
  if (typeof module !== "undefined") module.exports = panel;
  else global.JobroomPanel = panel;
})(typeof window !== "undefined" ? window : globalThis);
