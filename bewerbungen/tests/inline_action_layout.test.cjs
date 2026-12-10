// A text action inside running text (#551, from the #522 review C2), laid out by a real browser: it keeps the line
// height of the sentence around it and its focus ring is never clipped, while a text action standing on its own keeps
// its target size (WCAG 2.5.8). UI/UX ruling on #551: in a sentence it is button.link, with the sentence's font. The
// pages are the app's own HTML and styles without their scripts; the actions are built as the page scripts build them,
// their words from the catalog in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const WIDTHS = [1100, 380];
const LANGUAGES = ["de", "fr", "en"];
const SUB_PIXEL = 0.5;
// Text boxes whose tops lie closer than this sit on one line; a line of the smallest text here is 18 px
const SAME_LINE_PX = 4;
// WCAG 2.5.8: a target of its own is at least 24 px tall
const TARGET_PX = 24;
const FOLDER = "/Users/beispiel/Bewerbungsbegleiter";

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
const catalog = (name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"));

/** A text of the catalog in one language; a set of texte.js by its form (sie). */
function word(file, german, language, { set = false, values = {} } = {}) {
  let text = german;
  if (language !== "de") {
    const entry = catalog(file)[set ? `texte:${german}` : german][language];
    text = set ? entry.sie : entry;
  } else if (set) {
    text = { "einrichtung.ordner.zeile": "Ihre Unterlagen liegen in:" }[german];
  }
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

/** The class the page script gives the action, read from the script itself so the test follows the page. */
function scriptClass(file, pattern) {
  const found = pattern.exec(read(file));
  assert.ok(found, `${file}: the action is built as this test expects`);
  return found[1];
}

// The class of «Neu bewerten» in the sentence under the rating, as treffer.js gives it there
const RATE_AGAIN_CLASS = () => {
  assert.match(read("treffer.js"), /el\("p", \{ class: "ai-result__foot" \}, Texte\.t\("Eine Einschätzung, kein Urteil\. Die KI kann sich irren\."\), " ",\s*bewertenKnopf\(treffer, "sentence"\)\)/,
    "treffer.js: the foot puts the rate button in its sentence");
  return scriptClass("treffer.js", /const RATE_CLASS = \{ sentence: "([^"]+)"/);
};

// Runs in the page: each line with its action marked data-inline, and beside it the same line with the label as plain
// text of the same weight, marked data-reference. Standalone actions are marked data-standalone.
const SETUP = {
  "treffer.html": () => `
    const detail = document.getElementById("detail");
    for (const line of ${JSON.stringify(LANGUAGES.map((language) => ({ language,
      sentence: word("stellen.json", "Eine Einschätzung, kein Urteil. Die KI kann sich irren.", language),
      label: word("stellen.json", "Neu bewerten", language) })))}) {
      detail.append(el("div", { class: "ai-result", lang: line.language },
        el("p", { class: "ai-result__foot", "data-inline": line.language }, line.sentence, " ",
          el("button", { type: "button", class: ${JSON.stringify(RATE_AGAIN_CLASS())} }, line.label))));
    }
    for (const language of ${JSON.stringify(LANGUAGES)}) {
      detail.append(el("div", { class: "btn-row", lang: language },
        el("button", { type: "button", class: "btn btn--quiet btn--sm", "data-standalone": language }, "Alle Firmen")));
    }`,
  "einrichtung.html": () => `
    const folder = document.querySelector(".setup__folder-line");
    for (const line of ${JSON.stringify(LANGUAGES.map((language) => ({ language,
      lead: word("einrichtung.json", "einrichtung.ordner.zeile", language, { set: true }),
      label: word("einrichtung.json", "Ändern", language) })))}) {
      const copy = folder.cloneNode(true);
      copy.setAttribute("lang", line.language);
      copy.dataset.inline = line.language;
      copy.querySelector("[data-text]").textContent = line.lead;
      copy.querySelector("#ordner-zeile").textContent = ${JSON.stringify(FOLDER)};
      copy.querySelector("#ordner-aendern").textContent = line.label;
      folder.before(copy);
    }
    folder.remove();
    const store = document.getElementById("store-leise-zeile");
    for (const line of ${JSON.stringify(LANGUAGES.map((language) => ({ language,
      question: word("einrichtung.json", "Mit {browser}?", language, { values: { browser: "Microsoft Edge" } }),
      label: word("einrichtung.json", "Im Edge-Store öffnen", language) })))}) {
      const copy = store.cloneNode(true);
      copy.setAttribute("lang", line.language);
      copy.dataset.inline = line.language;
      copy.querySelector("#store-leise-frage").textContent = line.question;
      copy.querySelector("#store-leise").textContent = line.label;
      store.before(copy);
    }
    store.remove();`,
};

// Runs in the page: the height and the lines of each line with an action and of its plain twin.
const MEASURE = (setup) => `
  ${setup}
  for (const line of document.querySelectorAll("[data-inline]")) {
    for (let node = line; node; node = node.parentElement) node.hidden = false;
    for (const child of line.querySelectorAll("[hidden]")) child.hidden = false;
    const twin = line.cloneNode(true);
    delete twin.dataset.inline;
    twin.dataset.reference = line.dataset.inline;
    const action = twin.querySelector("button, a.btn");
    action.replaceWith(el("span", { style: "font-weight: 500" }, action.textContent));
    line.after(twin);
  }
  for (const action of document.querySelectorAll("[data-standalone]")) {
    for (let node = action; node; node = node.parentElement) node.hidden = false;
  }
  await document.fonts.ready;
  // The lines a paragraph sets: the tops of the boxes of its text, those closer than a few px counted as one line,
  // since a button's text box may sit a pixel off the text beside it on the same line
  const lines = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const tops = [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => rect.top).sort((a, b) => a - b);
    return tops.filter((top, index) => index === 0 || top - tops[index - 1] > ${SAME_LINE_PX}).length;
  };
  const height = (node) => node.getBoundingClientRect().height;
  // Where the focus ring of an action may go: the padding box of the nearest ancestor that clips, else the page
  const clipOf = (node) => {
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") {
        const box = parent.getBoundingClientRect();
        return { left: box.left + parseFloat(style.borderLeftWidth), right: box.right - parseFloat(style.borderRightWidth),
          top: box.top + parseFloat(style.borderTopWidth), bottom: box.bottom - parseFloat(style.borderBottomWidth) };
      }
    }
    return { left: 0, right: innerWidth, top: -Infinity, bottom: Infinity };
  };
  // A page without a window never shows :focus-visible, so a class stands in for it in every rule of the page that has it
  const focusRules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
    .filter((rule) => rule.selectorText && rule.selectorText.includes(":focus-visible"))
    .map((rule) => rule.cssText.replaceAll(":focus-visible", ".focus-probe"));
  document.head.append(el("style", {}, focusRules.join(" ")));
  const ring = (action) => {
    action.classList.add("focus-probe");
    const style = getComputedStyle(action);
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = action.getBoundingClientRect();
    const clip = clipOf(action);
    const drawn = style.outlineStyle !== "none" && reach > 0;
    action.classList.remove("focus-probe");
    return { drawn, inside: box.left - reach >= clip.left - ${SUB_PIXEL}
      && box.right + reach <= clip.right + ${SUB_PIXEL} && box.top - reach >= clip.top - ${SUB_PIXEL}
      && box.bottom + reach <= clip.bottom + ${SUB_PIXEL} };
  };
  const references = [...document.querySelectorAll("[data-reference]")];
  report({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    inline: [...document.querySelectorAll("[data-inline]")].map((line, index) => ({
      language: line.dataset.inline, label: line.querySelector("button, a.btn").textContent,
      height: height(line), referenceHeight: height(references[index]), lines: lines(line), referenceLines: lines(references[index]),
      ring: ring(line.querySelector("button, a.btn")) })),
    standalone: [...document.querySelectorAll("[data-standalone]")].map((action) => ({
      language: action.dataset.standalone, height: height(action) })),
  });`;

const PAGES = ["treffer.html", "einrichtung.html"];

for (const width of WIDTHS) {
  const all = () => PAGES.map((page) => {
    const found = measure(page, width, MEASURE(SETUP[page]()));
    assert.ok(found.fonts, "DM Sans is loaded, as in the app");
    assert.ok(found.pageWidth <= width, `${page}: no horizontal scroll at ${width} px (${found.pageWidth} px)`);
    return { page, ...found };
  });

  test(`at ${width} px a text action inside a sentence keeps the line as tall as the sentence alone with its focus ring whole, one on its own keeps its target`,
    { skip: SKIP }, () => {
      const pages = all();
      const lines = pages.flatMap(({ page, inline }) => inline.map((line) => ({ page, ...line })));
      for (const language of LANGUAGES) {
        assert.ok(lines.some((line) => line.page === "treffer.html" && line.language === language), `the Stellen foot in ${language}`);
      }
      assert.equal(lines.length, 9, "three lines in three languages");
      // Every miss at once, so one run shows the whole picture
      const misses = lines.flatMap((line) => {
        const where = `${line.page} ${line.language} «${line.label}»`;
        return [
          Math.abs(line.height - line.referenceHeight) <= SUB_PIXEL ? ""
            : `${where}: ${line.height} px tall, the sentence alone ${line.referenceHeight} px`,
          line.lines === line.referenceLines ? "" : `${where}: ${line.lines} lines, the sentence alone ${line.referenceLines}`,
          line.ring.drawn ? "" : `${where}: no focus ring when focused`,
          line.ring.inside ? "" : `${where}: the focus ring is clipped`,
        ].filter(Boolean);
      });
      assert.deepEqual(misses, []);
      const standalone = pages.flatMap(({ standalone }) => standalone);
      assert.equal(standalone.length, LANGUAGES.length);
      for (const action of standalone) assert.ok(action.height >= TARGET_PX, `${action.language}: ${action.height} px`);
    });
}
