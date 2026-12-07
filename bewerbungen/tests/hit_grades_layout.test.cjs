// The grade column of Stellen laid out by a real browser (#524, UI/UX check 7.12.2026): the title of a hit without a
// grade starts where the title of a graded hit starts, in de, fr and en, with one grade and with two (apprenticeships).
// treffer.html with its own styles and fonts and without its scripts; the rows are built as treffer.js builds them,
// «noch keine Note» in the words of the catalog. A narrow page is laid out in a frame, since headless Chrome keeps its
// window at least 500 px wide. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
const WIDTHS = [1280, 380];
const LANGUAGES = ["de", "fr", "en"];
const SAME_X = 1;
const NO_GRADE = "noch keine Note";

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
// one catalog, as the app merges sprachen/*.json
const catalog = Object.assign({}, ...fs.readdirSync(CATALOG).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
const words = (language) => ({
  none: language === "de" ? NO_GRADE : catalog[NO_GRADE][language],
  job: language === "de" ? "Beruf" : catalog.Beruf[language],
  place: language === "de" ? "Lehrstelle" : catalog.Lehrstelle[language],
});

// Runs in the page: a list per language and kind, each with a graded and an ungraded hit, then the left of each title
const MEASURE = (lines) => `
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
  // as note() in treffer.js: value, six bars, and a name when there are two grades
  const meter = (value, name) => el("span", { class: "grade-meter grade-meter--sm" },
    name ? el("span", { class: "search__grade-name", "aria-hidden": "true" }, name) : null,
    el("span", { class: "grade-meter__value" }, String(value)),
    el("span", { class: "grade-meter__bar", "aria-hidden": "true" }, [1, 2, 3, 4, 5, 6].map((k) => el("i", { class: value >= k ? "on" : "" }))));
  const row = (grades, title) => el("button", { type: "button", class: "hit", "aria-current": "false" },
    el("span", { class: "hit__grades" }, grades),
    el("span", { class: "hit__text" }, el("span", { class: "hit__title" }, title),
      el("span", { class: "hit__where" }, "Muster Beispiel AG · Bern · 80-100%"), el("span", { class: "hit__meta" }, "Job-Room · 07.12.2026")));
  const list = document.getElementById("liste");
  for (let node = list; node; node = node.parentElement) node.hidden = false;
  const lists = [];
  for (const line of ${JSON.stringify(lines)}) {
    const graded = line.two ? [meter(4, line.job), meter(4.5, line.place)] : [meter(4.5)];
    const copy = el("section", { class: "search__list" + (line.two ? " search__list--two" : ""), lang: line.language },
      row(graded, "Sachbearbeiter/in Debitoren"), row([el("span", { class: "search__hint" }, line.none)], "Buchhalter/in"));
    list.before(copy);
    lists.push({ line, copy });
  }
  await document.fonts.ready;
  const left = (node) => node.getBoundingClientRect().left;
  const measured = JSON.stringify({ fonts: document.fonts.check("16px 'DM Sans'"), pageWidth: document.documentElement.scrollWidth,
    lists: lists.map(({ line, copy }) => ({ language: line.language, two: line.two,
      titles: [...copy.querySelectorAll(".hit__title")].map(left) })) });
  if (parent !== window) parent.postMessage(measured, "*");
  else document.body.append(Object.assign(document.createElement("pre"), { id: "measured", textContent: measured }));`;

function pageHtml(script) {
  const html = read("treffer.html");
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)">/g)].map((found) => read(found[1])).join("\n")
    .replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  return html.replace(/<link rel="stylesheet"[^>]*>\s*/g, "").replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>\s*/g, "").replace("</body>", () => `<script>(async () => {${script}})();</script></body>`);
}

const FRAME = (page, width) => `<!doctype html><body style="margin:0">
  <iframe src="${page}" style="border:0;width:${width}px;height:2400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

function measure(width) {
  const lines = LANGUAGES.flatMap((language) => [false, true].map((two) => ({ language, two, ...words(language) })));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "hit-grades-layout-"));
  try {
    const page = path.join(folder, "treffer.html");
    fs.writeFileSync(page, pageHtml(MEASURE(lines)));
    const frame = path.join(folder, "frame.html");
    fs.writeFileSync(frame, FRAME(pathToFileURL(page).href, width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files", `--window-size=${Math.max(width, 500)},1200`,
      "--virtual-time-budget=10000", "--dump-dom", pathToFileURL(frame).href], { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

for (const width of WIDTHS) {
  test(`at ${width} px a hit without a grade starts its title where a graded hit does, in de, fr and en (#524)`, { skip: SKIP }, () => {
    const measured = measure(width);
    assert.ok(measured.fonts, "DM Sans is loaded, as in the app");
    assert.ok(measured.pageWidth <= width, `no horizontal scroll at ${width} px (${measured.pageWidth} px)`);
    assert.equal(measured.lists.length, LANGUAGES.length * 2);
    const misses = measured.lists.filter(({ titles: [graded, ungraded] }) => Math.abs(graded - ungraded) > SAME_X)
      .map(({ language, two, titles: [graded, ungraded] }) =>
        `${language}${two ? " (two grades)" : ""}: the ungraded title starts ${(ungraded - graded).toFixed(1)} px off`);
    assert.deepEqual(misses, []);
  });
}
