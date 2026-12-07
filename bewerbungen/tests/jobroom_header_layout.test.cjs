// The Job-Room line in the header of an application (#518, 0.4.0 design review M1), laid out by a real browser:
// bewerbung.html with its own styles and fonts, the line built like drawJobroom in bewerbung-stand.js, its words from
// the catalog in de, fr and en. At 760 px and below «Als eingetragen markieren» sits under the status sentence.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen", "bewerbung_skript.json");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const PAGE = "bewerbung.html";
const STYLES = ["stil.css", "stand-menu.css"];
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide: a narrower page is laid out in a frame of that width.
const MIN_WINDOW_PX = 500;
const NARROW_WIDTHS = [375, 480, 760];
const WIDE_WIDTH = 1280;
const PILL_WIDTH = 760;
const SUB_PIXEL = 0.5;
const SENTENCE = "Job-Room: noch nicht eingetragen";
const BUTTON = "Als eingetragen markieren";
const STAGE = { de: "Beworben", fr: "Envoyée", en: "Sent" };

/** The sentence and the button in each language, as the catalog gives them. */
function words() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG, "utf8"));
  return ["de", "fr", "en"].map((language) => ({
    language,
    stage: STAGE[language],
    sentence: language === "de" ? SENTENCE : catalog[SENTENCE][language],
    button: language === "de" ? BUTTON : catalog[BUTTON][language],
  }));
}

// Runs in the page: one header per language, each with the pill and the Job-Room line, then what each one measures.
const MEASURE = (lines) => `
(async () => {
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
  // As nobr.js leaves the sentence: «Job-Room» unbroken in a span of its own.
  const sentence = (text) => el("span", {}, el("span", { class: "nobr" }, "Job-Room"), text.slice("Job-Room".length));
  const first = document.querySelector(".application__head");
  const heads = ${JSON.stringify(lines)}.map((line) => {
    const head = first.cloneNode(true);
    head.setAttribute("lang", line.language);
    head.querySelector("h1").textContent = "Sachbearbeiterin Finanzen";
    head.querySelector("#untertitel").textContent = "Muster AG, Bern";
    head.querySelector("#kopf-stand").replaceChildren(el("span", { class: "stage-menu" },
      el("button", { type: "button", class: "marke-status stage-menu__button" }, el("span", { class: "stage-menu__name" }, line.stage))));
    const slot = head.querySelector("#kopf-jobroom");
    slot.hidden = false;
    slot.replaceChildren(el("span", { class: "stage-jobroom__text" }, sentence(line.sentence)),
      el("button", { type: "button", class: "btn btn--sm" }, line.button));
    first.before(head);
    return { language: line.language, slot };
  });
  first.remove();
  await document.fonts.ready;
  const box = (node) => node.getBoundingClientRect();
  const measured = JSON.stringify({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    lines: heads.map(({ language, slot }) => {
      const [text, button] = [slot.querySelector(".stage-jobroom__text"), slot.querySelector("button")];
      const pill = slot.closest(".application__head").querySelector(".stage-menu__button");
      return { language, label: button.textContent, pillLeft: box(pill).left, pillBottom: box(pill).bottom,
        slotRight: box(slot).right, textLeft: box(text).left,
        textRight: box(text).right, textTop: box(text).top, textBottom: box(text).bottom, buttonLeft: box(button).left,
        buttonRight: box(button).right, buttonTop: box(button).top, buttonBottom: box(button).bottom };
    }),
  });
  if (parent !== window) return parent.postMessage(measured, "*");
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = measured;
  document.body.append(out);
})();`;

const NARROW_FRAME = (width) => `<!doctype html><body style="margin:0">
  <iframe src="${PAGE}" style="border:0;width:${width}px;height:1400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");

/** bewerbung.html as one file: its styles inline with the fonts on disk, no page scripts, the measuring script last. */
function pageHtml() {
  const styles = STYLES.map(read).join("\n").replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  return read(PAGE)
    .replace(/<link rel="stylesheet"[^>]*>\s*/g, "")
    .replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</body>", () => `<script>${MEASURE(words())}</script></body>`);
}

function measure(width) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "jobroom-header-layout-"));
  try {
    fs.writeFileSync(path.join(folder, PAGE), pageHtml());
    const narrow = width < MIN_WINDOW_PX;
    const file = path.join(folder, narrow ? "frame.html" : PAGE);
    if (narrow) fs.writeFileSync(file, NARROW_FRAME(width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},1400`, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(file).href],
    { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test("the line measured here is built like drawJobroom in bewerbung-stand.js", () => {
  const source = read("bewerbung-stand.js");
  assert.ok(source.includes('el("span", { class: "stage-jobroom__text" }, SM().jobroomState('), "the sentence is a span.stage-jobroom__text");
  assert.ok(source.includes('knopf(Texte.t("Als eingetragen markieren"), enter, "btn btn--sm")'), "the button is a small .btn");
  assert.ok(read(PAGE).includes('<span class="stage-jobroom" id="kopf-jobroom" hidden></span>'), "the slot is span.stage-jobroom");
});

for (const width of NARROW_WIDTHS) {
  test(`at ${width} px «Als eingetragen markieren» sits under the status sentence, in de, fr and en`, { skip: SKIP }, () => {
    const { lines, pageWidth, fonts } = measure(width);
    assert.ok(fonts, "DM Sans is loaded, as in the app");
    assert.ok(pageWidth <= width, `no horizontal scroll (${pageWidth} px)`);
    assert.deepEqual(lines.map((line) => line.label), ["Als eingetragen markieren", "Marquer comme saisie", "Mark as entered"]);
    for (const line of lines) {
      assert.ok(line.buttonTop >= line.textBottom - SUB_PIXEL, `${line.language}: the button is under the sentence`);
      assert.ok(Math.abs(line.buttonLeft - line.textLeft) <= SUB_PIXEL, `${line.language}: the button starts where the sentence starts`);
      assert.ok(line.buttonRight <= width + SUB_PIXEL, `${line.language}: the button stays on the page`);
    }
  });
}

// UI/UX ruling 6.12.2026: at 760 px the Job-Room line has a line of its own under the pill, starting where the pill starts.
test(`at ${PILL_WIDTH} px the Job-Room sentence starts under the status pill, at its left edge, in de, fr and en`, { skip: SKIP }, () => {
  const { lines } = measure(PILL_WIDTH);
  for (const line of lines) {
    assert.ok(Math.abs(line.textLeft - line.pillLeft) <= SUB_PIXEL,
      `${line.language}: the sentence starts at the pill's left edge (${line.textLeft} vs ${line.pillLeft})`);
    assert.ok(line.textTop >= line.pillBottom - SUB_PIXEL,
      `${line.language}: the sentence is below the pill (${line.textTop} vs ${line.pillBottom})`);
  }
});

test(`at ${WIDE_WIDTH} px the button stays beside the status sentence, in de, fr and en`, { skip: SKIP }, () => {
  const { lines, pageWidth } = measure(WIDE_WIDTH);
  assert.ok(pageWidth <= WIDE_WIDTH, `no horizontal scroll (${pageWidth} px)`);
  for (const line of lines) {
    assert.ok(line.buttonTop < line.textBottom && line.buttonBottom > line.textTop, `${line.language}: on the line of the sentence`);
    assert.ok(line.buttonLeft >= line.textRight, `${line.language}: right of the sentence`);
  }
});
