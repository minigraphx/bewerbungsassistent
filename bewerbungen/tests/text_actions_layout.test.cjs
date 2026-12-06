// Text actions (#522, 0.4.0 design review S1), laid out by a real browser: button.link and .btn--quiet share one
// look, a text action that starts a row lines up with the text above it, and a long label wraps inside its card.
// The pages are the app's own HTML and styles without their scripts; the actions are built as the page scripts build
// them, their words from the catalog in de, fr and en. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide: a narrower page is laid out in a frame of that width.
const MIN_WINDOW_PX = 500;
const WIDTHS = [1100, 380];
const SUB_PIXEL = 0.5;
const LANGUAGES = ["de", "fr", "en"];
const NAMED = ["Diese Firma nicht mehr zeigen", "Diesen Lehrbetrieb nicht mehr zeigen", "Passung bewerten",
  "Künftig nicht zeigen", "Anzeigen", "Gemerkte in einem Durchgang bewerten"];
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
    }`,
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
    const foot = document.getElementById("liste-fuss");
    foot.hidden = false;
    foot.append("Abgeschlossen: 1 Absage. ",
      el("button", { type: "button", class: "link", "data-measure": "de" }, "Anzeigen"));`,
};

const DATA = {
  company: companyWords(),
  rate: each("bewerbung.json", "Passung bewerten"),
  point: each("stellen.json", "Künftig nicht zeigen"),
  pass: each("bewerbungen.json", "Gemerkte in einem Durchgang bewerten"),
};

// Runs in the page: what each marked action measures, against its row and its card.
const MEASURE = (setup) => `
(async () => {
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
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
  // Alone at that end of its line: nothing beside it there, neither an element nor text.
  const aloneAt = (node, step) => {
    for (let other = node[step]; other; other = other[step]) {
      if (other.nodeType === Node.TEXT_NODE && other.textContent.trim()) return false;
      if (other.nodeType !== Node.ELEMENT_NODE || !box(other).height) continue;
      return step === "previousSibling" ? box(other).bottom <= box(node).top + ${SUB_PIXEL}
        : box(other).top >= box(node).bottom - ${SUB_PIXEL};
    }
    return true;
  };
  // A row set to the end (the actions of a table at full width) lines its actions up at the end instead.
  const atEnd = (row) => /end$|right$/.test(getComputedStyle(row).justifyContent);
  const measured = JSON.stringify({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    actions: [...document.querySelectorAll("[data-measure]")].map((node) => {
      const style = getComputedStyle(node);
      const card = node.closest(".card, .table-wrap, .company-line, .exclusion-point, .search__detail, main") || node.parentElement;
      const rects = textRects(node);
      return { label: label(node).textContent.trim(), language: node.dataset.measure, kind: node.className,
        line: style.textDecorationLine, decoration: style.textDecorationStyle, offset: style.textUnderlineOffset,
        wraps: !/nowrap|pre$/.test(style.whiteSpace) && style.textWrapMode !== "nowrap",
        atEnd: atEnd(node.parentElement), startsRow: aloneAt(node, "previousSibling"), endsRow: aloneAt(node, "nextSibling"),
        textLeft: rects[0].left, rowLeft: contentLeft(node.parentElement), rowRight: contentRight(node.parentElement),
        textRight: Math.max(...rects.map((rect) => rect.right)), right: box(node).right,
        cardRight: box(card).right, lines: rects.length };
    }),
  });
  if (parent !== window) return parent.postMessage(measured, "*");
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = measured;
  document.body.append(out);
})();`;

const NARROW_FRAME = (page, width) => `<!doctype html><body style="margin:0">
  <iframe src="${page}" style="border:0;width:${width}px;height:2400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

/** The page as one file: its own styles inline with the fonts on disk, no page scripts, the setup and measuring last. */
function pageHtml(page) {
  const html = read(page);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)">/g)].map((found) => read(found[1]))
    .join("\n").replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  return html
    .replace(/<link rel="stylesheet"[^>]*>\s*/g, "")
    .replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</body>", () => `<script>${MEASURE(SETUP[page](DATA))}</script></body>`);
}

function measure(page, width) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "text-actions-layout-"));
  try {
    fs.writeFileSync(path.join(folder, page), pageHtml(page));
    const narrow = width < MIN_WINDOW_PX;
    const file = path.join(folder, narrow ? "frame.html" : page);
    if (narrow) fs.writeFileSync(file, NARROW_FRAME(page, width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},2400`, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(file).href],
    { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `${page} measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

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
});

const PAGES = ["bewerbung.html", "treffer.html", "firmen.html", "bewerbungen.html"];

for (const width of WIDTHS) {
  const all = () => PAGES.flatMap((page) => {
    const { actions, pageWidth, fonts } = measure(page, width);
    assert.ok(fonts, "DM Sans is loaded, as in the app");
    assert.ok(pageWidth <= width, `${page}: no horizontal scroll at ${width} px (${pageWidth} px)`);
    return actions.map((action) => ({ ...action, page }));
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
      ].filter(Boolean);
    });
    assert.deepEqual(misses, []);
  });
}
