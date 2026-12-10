// Text actions (#522, 0.4.0 design review S1), laid out by a real browser: button.link and .btn--quiet share one
// look, a text action that starts a row lines up with the text above it, and a long label wraps inside its card.
// The pages are the app's own HTML and styles without their scripts; the actions are built as the page scripts build
// them, their words from the catalog in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, HOVER_CLASS, measure } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const WIDTHS = [1100, 380];
// UI/UX ruling 7.12.2026 on #522: a hovered text action turns the accent colour with a thicker underline
const HOVER_THICKNESS = "2px";
const SUB_PIXEL = 0.5;
const LANGUAGES = ["de", "fr", "en"];
const NAMED = ["Diese Firma nicht mehr zeigen", "Diesen Lehrbetrieb nicht mehr zeigen", "Passung bewerten",
  "Künftig nicht zeigen", "Anzeigen", "Gemerkte in einem Durchgang bewerten", "Neu bewerten"];
const LONG_FR = "Ne plus afficher cette entreprise formatrice";

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
const catalog = (name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"));

/** A text of the catalog in one language; a set of texte.js by its kind (sie, lehrstelle). */
function word(file, german, language, kind) {
  if (language === "de") return german;
  const entry = catalog(file)[kind ? `texte:${german}` : german][language];
  return kind ? entry[kind] || entry.sie : entry;
}

const COMPANY = { sie: "Diese Firma nicht mehr zeigen", lehrstelle: "Diesen Lehrbetrieb nicht mehr zeigen" };
const ALL = { sie: "Alle Firmen", lehrstelle: "Alle Lehrbetriebe" };
const companyWords = () => LANGUAGES.flatMap((language) => ["sie", "lehrstelle"].map((kind) => ({
  language,
  exclude: language === "de" ? COMPANY[kind] : word("stellen.json", "firmen.ausschliessen", language, kind),
  all: language === "de" ? ALL[kind] : word("stellen.json", "firmen.alle", language, kind),
  check: word("suche.json", "Prüfen", language),
})));
const each = (file, german) => LANGUAGES.map((language) => ({ language, text: word(file, german, language) }));

// Runs in the page before measuring: the actions as the page scripts build them, each marked with data-measure.
const SETUP = {
  "bewerbung.html": (data) => `
    const company = document.getElementById("firma-ausschliessen").closest(".card");
    for (const line of ${JSON.stringify(data.company)}) {
      const card = company.cloneNode(true);
      card.setAttribute("lang", line.language);
      const button = card.querySelector("#firma-ausschliessen");
      button.hidden = false;
      button.textContent = line.exclude;
      button.dataset.measure = line.language;
      company.before(card);
    }
    const rate = document.getElementById("ki-bewerten").closest(".card");
    for (const line of ${JSON.stringify(data.rate)}) {
      const card = rate.cloneNode(true);
      card.setAttribute("lang", line.language);
      const button = card.querySelector("#ki-bewerten");
      button.textContent = line.text;
      button.dataset.measure = line.language;
      rate.before(card);
    }`,
  "treffer.html": (data) => `
    const detail = document.getElementById("detail");
    for (const line of ${JSON.stringify(data.company)}) {
      detail.append(el("section", { class: "company-line", lang: line.language },
        el("h3", { class: "company-line__title" }, "Muster Beispiel AG"),
        el("p", { class: "rating__state rating__state--quiet" }, "kununu: noch nicht geprüft."),
        el("div", { class: "btn-row" },
          el("a", { class: "btn btn--sm btn--quiet", href: "#", "data-measure": line.language }, line.all),
          el("button", { type: "button", class: "btn btn--sm btn--quiet", "data-measure": line.language }, line.exclude))));
    }
    for (const line of ${JSON.stringify(data.point)}) {
      detail.append(el("ul", { class: "exclusion-points", lang: line.language },
        el("li", { class: "exclusion-point" }, el("span", {}, "Erfahrung mit Beispielsoftware"),
          el("div", { class: "exclusion-point__action" },
            el("button", { type: "button", class: "btn btn--sm btn--quiet", "data-measure": line.language }, line.text)))));
    }
    for (const line of ${JSON.stringify(data.rateAgain)}) {
      detail.append(el("div", { class: "ai-result", lang: line.language },
        el("p", { class: "ai-result__foot" }, line.sentence, " ",
          el("button", { type: "button", class: "link", "data-measure": line.language }, line.text))));
    }
    const foot = document.getElementById("liste-fuss");
    foot.hidden = false;
    foot.querySelector("#liste-fuss-text").textContent = "Abgeschlossen: 2 Absagen.";
    foot.querySelector("#liste-fuss-knopf").dataset.measure = "de";`,
  "firmen.html": (data) => `
    const list = document.getElementById("liste");
    for (const line of ${JSON.stringify(data.company)}) {
      const name = el("span", { class: "visually-hidden" }, ": Muster Beispiel AG");
      list.append(el("tr", { lang: line.language },
        el("td", { "data-label": "" }, el("span", { class: "table__main" }, "Muster Beispiel AG"),
          el("span", { class: "table__sub" }, "Bern")),
        el("td", { "data-label": "kununu" }, "–"),
        el("td", { "data-label": "Treffer und Bewerbungen" }, "1 Treffer"),
        el("td", { "data-label": "Geprüft", class: "num" }, "–"),
        el("td", { "data-label": "", class: "companies__actions" }, el("div", { class: "btn-row" },
          el("button", { type: "button", class: "btn btn--sm" }, line.check),
          el("button", { type: "button", class: "btn btn--sm btn--quiet", "data-measure": line.language }, line.exclude, name)))));
    }
    // what firmen.js does after drawing (#544): table-cards.js decides table or cards for the frame
    document.getElementById("tabelle").hidden = false;
    ${read("table-cards.js")}
    TableCards.update(document.getElementById("tabelle"));`,
  "bewerbungen.html": (data) => `
    const pass = document.getElementById("durchgang");
    for (const line of ${JSON.stringify(data.pass)}) {
      const copy = pass.cloneNode(true);
      copy.removeAttribute("id");
      copy.hidden = false;
      copy.setAttribute("lang", line.language);
      copy.textContent = line.text;
      copy.dataset.measure = line.language;
      pass.before(copy);
    }
    pass.remove();
    // what bewerbungen.js does after drawing (#544): table-cards.js decides table or cards for the frame
    ${read("table-cards.js")}
    TableCards.update(document.getElementById("tabelle"));
    const foot = document.getElementById("liste-fuss");
    foot.hidden = false;
    foot.append("Abgeschlossen: 1 Absage. ",
      el("button", { type: "button", class: "link", "data-measure": "de" }, "Anzeigen"));`,
};

const DATA = {
  company: companyWords(),
  rate: each("bewerbung.json", "Passung bewerten"),
  point: each("stellen.json", "Künftig nicht zeigen"),
  rateAgain: LANGUAGES.map((language) => ({ language, text: word("stellen.json", "Neu bewerten", language),
    sentence: word("stellen.json", "Eine Einschätzung, kein Urteil. Die KI kann sich irren.", language) })),
  pass: each("bewerbungen.json", "Gemerkte in einem Durchgang bewerten"),
};

// Runs in the page: what each marked action measures, against its row and its card, and how it looks hovered.
const MEASURE = (setup) => `
  ${setup}
  for (const action of document.querySelectorAll("[data-measure]")) {
    for (let node = action; node; node = node.parentElement) node.hidden = false;
  }
  await document.fonts.ready;
  const box = (node) => node.getBoundingClientRect();
  const contentLeft = (node) => {
    const style = getComputedStyle(node);
    return box(node).left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
  };
  // The visible label: the first text of the action, not the hidden name some actions carry after it
  const label = (node) => [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  const textRects = (node) => {
    const range = document.createRange();
    range.selectNodeContents(label(node));
    return [...range.getClientRects()].filter((rect) => rect.width > 0);
  };
  const contentRight = (node) => {
    const style = getComputedStyle(node);
    return box(node).right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
  };
  // Alone at that end of its line: nothing beside it there, neither an element nor text. Text before an action that
  // wrapped to a line of its own (the foot of the AI's rating at 380 px) leaves it alone at the start.
  const linesOf = (text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    return [...range.getClientRects()].filter((rect) => rect.width > 0);
  };
  const aloneAt = (node, step) => {
    for (let other = node[step]; other; other = other[step]) {
      if (other.nodeType === Node.TEXT_NODE && other.textContent.trim()) {
        const lines = linesOf(other);
        return step === "previousSibling" ? lines[lines.length - 1].bottom <= box(node).top + ${SUB_PIXEL}
          : lines[0].top >= box(node).bottom - ${SUB_PIXEL};
      }
      if (other.nodeType !== Node.ELEMENT_NODE || !box(other).height) continue;
      return step === "previousSibling" ? box(other).bottom <= box(node).top + ${SUB_PIXEL}
        : box(other).top >= box(node).bottom - ${SUB_PIXEL};
    }
    return true;
  };
  // A row set to the end (the actions of a table at full width) lines its actions up at the end instead.
  const atEnd = (row) => /end$|right$/.test(getComputedStyle(row).justifyContent);
  const accentProbe = document.body.appendChild(el("span", { style: "color: var(--accent)" }));
  const accent = getComputedStyle(accentProbe).color;
  accentProbe.remove();
  const hovered = (node) => {
    node.classList.add("${HOVER_CLASS}");
    const style = getComputedStyle(node);
    const seen = { thickness: style.textDecorationThickness, color: style.color };
    node.classList.remove("${HOVER_CLASS}");
    return seen;
  };
  report({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    accent,
    actions: [...document.querySelectorAll("[data-measure]")].map((node) => {
      const hover = hovered(node);
      const style = getComputedStyle(node);
      const card = node.closest(".card, .table-wrap, .company-line, .exclusion-point, .search__detail, main") || node.parentElement;
      const rects = textRects(node);
      return { label: label(node).textContent.trim(), language: node.dataset.measure, kind: node.className,
        line: style.textDecorationLine, decoration: style.textDecorationStyle, offset: style.textUnderlineOffset,
        wraps: !/nowrap|pre$/.test(style.whiteSpace) && style.textWrapMode !== "nowrap",
        atEnd: atEnd(node.parentElement), startsRow: aloneAt(node, "previousSibling"), endsRow: aloneAt(node, "nextSibling"),
        textLeft: rects[0].left, rowLeft: contentLeft(node.parentElement), rowRight: contentRight(node.parentElement),
        textRight: Math.max(...rects.map((rect) => rect.right)), right: box(node).right,
        cardRight: box(card).right, lines: rects.length, hover };
    }),
  });`;

test("no style of the app keeps a dotted underline for a text action", () => {
  const sheets = fs.readdirSync(SEITEN).filter((name) => name.endsWith(".css"));
  const dotted = sheets.filter((name) => /underline dotted|text-decoration-style:\s*dotted/.test(read(name)));
  assert.deepEqual(dotted, []);
});

test("the actions measured here are built like the page scripts build them", () => {
  assert.match(read("treffer-firma.js"), /el\("a", \{ class: "btn btn--sm btn--quiet", href: "\/firmen" \}, alleText\)/);
  assert.match(read("treffer-firma.js"), /ausschliessen \? el\("button", \{ type: "button", class: "btn btn--sm btn--quiet",/);
  assert.match(read("haken-ausschluss.js"), /el\("button", \{ type: "button", class: "btn btn--sm btn--quiet", "aria-label"/);
  assert.match(read("haken-ausschluss.js"), /aktion: el\("div", \{ class: "exclusion-point__action" \}, knopf\)/);
  assert.match(read("bewerbungen.js"), /el\("button", \{ type: "button", class: "link", onclick: \(\) => waehleAnsicht\("abgeschlossen"\) \}, Texte\.t\("Anzeigen"\)\)/);
  assert.match(read("firmen.js"), /el\("button", \{ type: "button", class: "btn btn--sm btn--quiet", onclick: \(\) => schliesseAus\(firma\) \}/);
  // #551: in the sentence under the rating «Neu bewerten» is button.link
  assert.match(read("treffer.js"), /const RATE_CLASS = \{ sentence: "link", alone: "btn btn--quiet btn--sm" \};/);
  assert.match(read("treffer.js"), /el\("button", \{ type: "button", class: RATE_CLASS\[where\], disabled: bewertungslauf !== null \},\s*treffer\.bewertung \? Texte\.t\("Neu bewerten"\)/);
  assert.match(read("treffer.js"), /el\("p", \{ class: "ai-result__foot" \}, Texte\.t\("Eine Einschätzung, kein Urteil\. Die KI kann sich irren\."\), " ",\s*bewertenKnopf\(treffer, "sentence"\)\)/);
});

test("no style puts space before a text action at the start of its row", () => {
  // UI/UX on #522: the space between an action and what comes before it is the word space or the row's gap, never a
  // start margin or padding that also insets the action when it wraps to a row of its own
  const ACTION = /(\.btn--quiet|button\.link|\.link\b|\.btn\b)[^,{]*$/;
  const START = /(margin|padding)-(left|inline-start)\s*:\s*(?!0[;\s}])/;
  const found = fs.readdirSync(SEITEN).filter((name) => name.endsWith(".css")).flatMap((name) =>
    [...read(name).matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, selectors, body]) => selectors.split(",").some((selector) => ACTION.test(selector.trim())) && START.test(body))
      .map(([, selectors]) => `${name}: ${selectors.trim()}`));
  assert.deepEqual(found, []);
});

const PAGES = ["bewerbung.html", "treffer.html", "firmen.html", "bewerbungen.html"];

for (const width of WIDTHS) {
  const all = () => PAGES.flatMap((page) => {
    const { actions, pageWidth, fonts, accent } = measure(page, width, MEASURE(SETUP[page](DATA)));
    assert.ok(fonts, "DM Sans is loaded, as in the app");
    assert.ok(pageWidth <= width, `${page}: no horizontal scroll at ${width} px (${pageWidth} px)`);
    return actions.map((action) => ({ ...action, page, accent }));
  });

  test(`at ${width} px every text action has the one look, starts flush left and stays in its card`, { skip: SKIP }, () => {
    const actions = all();
    for (const label of NAMED) assert.ok(actions.some((action) => action.label === label), `${label} is measured`);
    assert.ok(actions.some((action) => action.label === LONG_FR), `${LONG_FR} is measured`);
    // Every miss at once, so one run shows the whole picture
    const misses = actions.flatMap((action) => {
      const where = `${action.page} ${action.language} «${action.label}»`;
      return [
        /underline/.test(action.line) ? "" : `${where}: not underlined`,
        action.decoration === "solid" ? "" : `${where}: a ${action.decoration} underline`,
        action.offset === "3px" ? "" : `${where}: underline offset ${action.offset}`,
        action.wraps ? "" : `${where}: a long label cannot wrap`,
        action.right <= action.cardRight + SUB_PIXEL ? "" : `${where}: leaves its card (${action.right} > ${action.cardRight})`,
        action.textRight <= action.right + SUB_PIXEL ? "" : `${where}: the label runs out of its button`,
        action.atEnd || !action.startsRow || Math.abs(action.textLeft - action.rowLeft) <= SUB_PIXEL ? ""
          : `${where}: starts ${action.textLeft - action.rowLeft} px right of its row`,
        !action.atEnd || !action.endsRow || Math.abs(action.rowRight - action.textRight) <= SUB_PIXEL ? ""
          : `${where}: ends ${action.rowRight - action.textRight} px left of its row's end`,
        action.hover.thickness === HOVER_THICKNESS ? "" : `${where}: hovered underline ${action.hover.thickness} thick`,
        action.hover.color === action.accent ? "" : `${where}: hovered in ${action.hover.color}, not the accent`,
      ].filter(Boolean);
    });
    assert.deepEqual(misses, []);
  });
}
