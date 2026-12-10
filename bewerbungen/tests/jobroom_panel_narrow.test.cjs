// The Job-Room panel on the application page in a narrow window (#512): below about 560 px each row stacks, the label
// on its own line and the value box at full width with its Copy button to the right. Values wrap at word boundaries,
// never per letter, and the placeholder for a missing value stays on one line. An e-mail breaks after «@» and an
// address between street and postcode (UI/UX 5.12.2026), while Copy still writes the stored string. In a wide window
// the rows keep their three columns: label, value, Copy. Laid out by a real browser with invented data, each row
// built by jobroom-panel.js as zeigeJobroom in bewerbung.js does, with the words of each language.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const JobroomPanel = require("../seiten/jobroom-panel.js");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const FONTS = path.join(__dirname, "..", "..", "lebenslauf", "fonts");
const STYLES = ["stil.css", "unterlagen.css"];
const SCRIPTS = ["dot-line.js", "bewerbung-texte.js", "jobroom-panel.js"];
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find(candidate => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
// Headless Chrome keeps its window at least 500 px wide, so the narrow page sits in a frame of its width.
const MIN_WINDOW_PX = 500;
const NARROW_PX = 380;
const WIDE_PX = 1280;
const SUB_PIXEL = 0.5;
// The coordinator's bar for #512: no value box narrower than this share of the panel at 380 px.
const MIN_VALUE_SHARE = 0.6;
const EMPLOYER = "Beispiel Energie AG";
const MAX_EMPLOYER_LINES = 2;
// Long enough to need two lines at 380 px in every language, so where it breaks is seen.
const ADDRESS = "Beispielstrasse 112, 3000 Bern";
const EMAIL = "bewerbung@beispiel-energie.example";
// The label column of the wide layout, as stil.css sets it: minmax(120px, 180px).
const LABEL_COLUMN_PX = [120, 180];
const SET_PREFIX = "texte:";
const LANGUAGES = ["de", "fr", "en"];

const read = name => fs.readFileSync(path.join(SEITEN, name), "utf8");

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

// Invented details of one application; the contact person is missing, so one row shows the placeholder.
const DETAILS = {
  datum: "02.12.2026", arbeitgeber: EMPLOYER, adresse: ADDRESS, kontakt: EMAIL,
  stelle: "Projektleiterin Netzplanung und Energieversorgung",
  pensum: "Vollzeit", art: "elektronisch", ergebnis: "offen", vorstellungsgespraech: false, rav_zuweisung: false,
};

// Runs in the page after its words are set: fills #jobroom as zeigeJobroom does, presses every Copy with the
// clipboard recorded, then measures each row.
const MEASURE = `
(async () => {
  const t = (key, values) => Texte.text(key, "stelle-sie", values);
  // As App.el in app.js: on… attributes are listeners, children text nodes or elements.
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) {
      if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value);
    }
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
  const copied = [];
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { copied.push(text); } } });
  // As kopiere in bewerbung.js: what it gets goes to the clipboard as it is.
  const kopiere = inhalt => navigator.clipboard.writeText(inhalt);
  const details = ${JSON.stringify(DETAILS)};
  const BT = BewerbungTexte;
  const panel = document.getElementById("jobroom");
  const stored = [];
  panel.replaceChildren(...BT.jobroomFields(t).map(([key, name]) => {
    const wert = !(key in details) ? null : key === "datum" ? { text: details[key], gloss: "" } : BT.jobroomValue(key, details[key], t);
    stored.push(wert ? wert.text : null);
    return JobroomPanel.row(el, { key, name, wert, missing: t("jobroom.fehlt"), copyLabel: Texte.t("Kopieren"),
      copyName: Texte.t("{feld} kopieren", { feld: name }), onCopy: kopiere });
  }));
  for (let n = panel; n && n !== document.body; n = n.parentElement) n.hidden = false;
  await new Promise(resolve => setTimeout(resolve, 50));
  await document.fonts.ready;
  const box = node => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
  const textNode = node => [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
  // The lines a run of text takes: the distinct tops of its fragments on screen.
  const linesOf = (node, start, end) => { const range = document.createRange(); range.setStart(node, start); range.setEnd(node, end);
    return new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top))).size; };
  // Each word of the value with the lines it takes; a word broken between letters takes more than one.
  const words = node => { const text = node ? node.data : ""; const found = [];
    for (const match of text.matchAll(/\\S+/g)) found.push({ word: match[0], lines: linesOf(node, match.index, match.index + match[0].length) });
    return found; };
  // The text of the box line by line as it stands on screen, each line trimmed.
  const lineTexts = value => {
    const lines = [];
    let top = null;
    const walker = document.createTreeWalker(value, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (let at = 0; at < node.data.length; at += 1) {
        const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + 1);
        const rect = [...range.getClientRects()].find(r => r.width > 0);
        // A new line starts where a character stands clearly below the line before; a space at a break has no box.
        if (!lines.length || (rect && top !== null && rect.top > top + 8)) lines.push("");
        if (rect && (top === null || rect.top > top + 8)) top = rect.top;
        lines[lines.length - 1] += node.data[at];
      }
    }
    return lines.map(line => line.trim());
  };
  const rows = [...panel.querySelectorAll(".copy-row")];
  for (const button of panel.querySelectorAll(".btn")) button.click();
  await new Promise(resolve => setTimeout(resolve, 50));
  let pressed = 0;
  const measured = JSON.stringify({
    pageWidth: document.documentElement.scrollWidth,
    fonts: document.fonts.check("16px 'DM Sans'"),
    panel: box(panel),
    rows: rows.map((row, index) => {
      const [label, value, button, gloss] = ["dt", ".copy-row__value", ".btn", ".copy-row__gloss"].map(s => row.querySelector(s));
      const text = textNode(value);
      return { label: label.textContent, value: value.textContent, missing: value.classList.contains("copy-row__value--missing"),
        stored: stored[index], copied: button ? copied[pressed++] : null, lines: lineTexts(value),
        labelBox: box(label), valueBox: box(value), buttonBox: button ? box(button) : null, glossBox: gloss ? box(gloss) : null,
        glossInside: gloss ? value.contains(gloss) : null, valueLines: text ? linesOf(text, 0, text.data.length) : 0, words: words(text) };
    }),
  });
  if (parent !== window) return parent.postMessage(measured, "*");
  const out = document.createElement("pre");
  out.id = "measured";
  out.textContent = measured;
  document.body.append(out);
})();`;

const FRAME = width => `<!doctype html><body style="margin:0">
  <iframe src="page.html" style="border:0;width:${width}px;height:1400px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

/** bewerbung.html as one file: its styles inline with the fonts on disk, its words in `language`, then the filling. */
function pageHtml(language) {
  const css = STYLES.map(read).join("\n").replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  const words = language === "de" ? "" : `Texte.setzeSprache(${JSON.stringify(language)}, ${JSON.stringify(catalogFor(language))});`;
  const code = ["texte.js", "nobr.js"].map(read).join("\n;\n") + `\n;${words}\n` + SCRIPTS.map(read).join("\n;\n");
  return read("bewerbung.html")
    .replace(/<link rel="stylesheet"[^>]*>\s*/g, "")
    .replace("</head>", () => `<style>${css}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</body>", () => `<script>${code}\n${MEASURE}</script></body>`);
}

function measure(language, width) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "jobroom-panel-"));
  try {
    fs.writeFileSync(path.join(folder, "page.html"), pageHtml(language));
    fs.writeFileSync(path.join(folder, "frame.html"), FRAME(width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},1400`, "--virtual-time-budget=5000", "--dump-dom",
      pathToFileURL(path.join(folder, "frame.html")).href], { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test("the page builds each row with jobroom-panel.js, and Copy writes what it gets", () => {
  const source = read("bewerbung.js");
  assert.ok(source.includes('window.JobroomPanel.row(el, { key, name, wert, missing: t("jobroom.fehlt"), copyLabel: Texte.t("Kopieren"),\n        copyName: Texte.t("{feld} kopieren", { feld: name }), onCopy: kopiere })'),
    "zeigeJobroom builds its rows as this test does");
  assert.match(source, /async function kopiere\(inhalt, knopf, reihe\) \{\s*try \{\s*await navigator\.clipboard\.writeText\(inhalt\);/,
    "kopiere puts its argument on the clipboard as it is");
  const html = read("bewerbung.html");
  assert.ok(html.indexOf('<script src="/jobroom-panel.js"></script>') < html.indexOf('<script src="/bewerbung.js"></script>'),
    "the page loads jobroom-panel.js before bewerbung.js");
  const panel = read("jobroom-panel.js");
  assert.doesNotMatch(panel, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, "rows are built from text nodes and elements");
  assert.match(panel, /onclick: \(\) => onCopy\(wert\.text, copy, line\)/, "Copy gets the stored text, not what the box shows");
});

const joined = parts => parts.map(part => part.text ?? part.whole ?? "").join("");

test("an e-mail breaks after «@» and a web address after its host, the rest kept whole", () => {
  assert.deepEqual(JobroomPanel.breakParts("kontakt", EMAIL), [{ text: "bewerbung@" }, { wbr: true }, { whole: "beispiel-energie.example" }]);
  assert.deepEqual(JobroomPanel.breakParts("kontakt", "https://www.beispiel-energie.example/stellen/4711?quelle=app"),
    [{ text: "https://www.beispiel-energie.example" }, { wbr: true }, { whole: "/stellen/4711?quelle=app" }]);
  for (const plain of ["079 000 00 00", "Erika Beispiel, erika@beispiel.example", "https://beispiel.example", "a@b@c"]) {
    assert.deepEqual(JobroomPanel.breakParts("kontakt", plain), [{ text: plain }], `«${plain}» stays one text`);
  }
});

test("an address keeps a 4 or 5 digit postcode with its town, and nothing else changes", () => {
  assert.deepEqual(JobroomPanel.breakParts("adresse", ADDRESS), [{ text: "Beispielstrasse 112, " }, { whole: "3000 Bern" }]);
  assert.deepEqual(JobroomPanel.breakParts("adresse", "Musterweg 12, 3000 Bern"), [{ text: "Musterweg 12, " }, { whole: "3000 Bern" }]);
  assert.deepEqual(JobroomPanel.breakParts("adresse", "Rue d'Exemple 4, CH-1200 Genève"), [{ text: "Rue d'Exemple 4, " }, { whole: "CH-1200 Genève" }]);
  assert.deepEqual(JobroomPanel.breakParts("adresse", "Beispielstrasse 7, 80331 München"), [{ text: "Beispielstrasse 7, " }, { whole: "80331 München" }]);
  for (const plain of ["Musterweg 12", "Postfach, Bern", "3000 Bern", "Musterweg 12, 300 Bern"]) {
    assert.deepEqual(JobroomPanel.breakParts("adresse", plain), [{ text: plain }], `«${plain}» stays one text`);
  }
  assert.deepEqual(JobroomPanel.breakParts("stelle", "Team Nord, 3000 Bern"), [{ text: "Team Nord, 3000 Bern" }], "only the address");
  for (const value of [EMAIL, ADDRESS, "Rue d'Exemple 4, CH-1200 Genève", "https://www.beispiel.example/a"]) {
    assert.equal(joined(JobroomPanel.breakParts("adresse", value)), value, `the parts give «${value}» back unchanged`);
  }
});

/** Every word on one line, unless the word alone is wider than its box, as an e-mail address may be. */
function assertWordsWhole(row) {
  for (const { word, lines } of row.words) {
    if (word.includes("@")) continue;
    assert.equal(lines, 1, `«${row.label}»: «${word}» does not break between letters («${row.value}»)`);
  }
}

/** Copy writes the stored value byte for byte, and a box without a meaning shows exactly that value. */
function assertCopies(rows) {
  for (const row of rows.filter(found => !found.missing)) {
    assert.equal(row.copied, row.stored, `«${row.label}»: Copy writes «${row.stored}»`);
    if (!row.glossBox) assert.equal(row.value, row.stored, `«${row.label}»: the box shows the stored value, no added characters`);
  }
  assert.equal(rows.find(row => row.stored === EMAIL)?.copied, EMAIL, "the e-mail copies as stored");
  assert.equal(rows.find(row => row.stored === ADDRESS)?.copied, ADDRESS, "the address copies as stored");
}

for (const language of LANGUAGES) {
  test(`in ${language} at ${NARROW_PX} px each row stacks: label above, the value box at full width, Copy to its right`,
    { skip: SKIP }, () => {
      const { rows, panel, pageWidth, fonts } = measure(language, NARROW_PX);
      assert.ok(fonts, "DM Sans is loaded, as in the app");
      assert.ok(pageWidth <= NARROW_PX, `no horizontal scroll (${pageWidth} px)`);
      assert.equal(rows.length, 11, "one row per Job-Room field");
      for (const row of rows) {
        const share = row.valueBox.width / panel.width;
        assert.ok(share >= MIN_VALUE_SHARE, `«${row.label}»: the value box takes ${(share * 100).toFixed(0)} % of the panel, at least 60 %`);
        assert.ok(row.valueBox.top >= row.labelBox.bottom - SUB_PIXEL, `«${row.label}»: the label stands on its own line`);
        assert.ok(Math.abs(row.valueBox.left - row.labelBox.left) <= SUB_PIXEL, `«${row.label}»: the value box starts below the label`);
        if (row.buttonBox) {
          assert.ok(row.buttonBox.left >= row.valueBox.right - SUB_PIXEL, `«${row.label}»: Copy is right of the value box`);
          assert.ok(row.buttonBox.top < row.valueBox.bottom && row.buttonBox.bottom > row.valueBox.top, `«${row.label}»: Copy is beside the value box`);
          assert.ok(Math.abs(row.buttonBox.right - panel.right) <= SUB_PIXEL, `«${row.label}»: Copy ends at the panel's right edge`);
        }
        assertWordsWhole(row);
      }
      const employer = rows.find(row => row.value === EMPLOYER);
      assert.ok(employer, `the panel shows ${EMPLOYER}`);
      assert.ok(employer.valueLines <= MAX_EMPLOYER_LINES, `«${EMPLOYER}» takes ${employer.valueLines} lines, at most ${MAX_EMPLOYER_LINES}`);
      const missing = rows.filter(row => row.missing);
      assert.equal(missing.length, 1, "the contact person is missing");
      assert.equal(missing[0].valueLines, 1, `the placeholder «${missing[0].value}» stays on one line`);
      for (const row of rows.filter(found => found.glossBox)) {
        assert.ok(row.glossInside, `«${row.label}»: the gloss stands in the value box`);
        assert.ok(row.glossBox.left >= row.valueBox.left - SUB_PIXEL && row.glossBox.right <= row.valueBox.right + SUB_PIXEL,
          `«${row.label}»: the gloss stays inside the value box («${row.value}»)`);
      }
      assert.equal(rows.some(row => row.glossBox), language === "en", "only English glosses the Job-Room words (#493)");
      assertCopies(rows);
    });

  test(`in ${language} at ${NARROW_PX} px the e-mail line ends after «@» and the address breaks before the postcode`,
    { skip: SKIP }, () => {
      const { rows } = measure(language, NARROW_PX);
      assert.deepEqual(rows.find(row => row.stored === EMAIL).lines, ["bewerbung@", "beispiel-energie.example"]);
      assert.deepEqual(rows.find(row => row.stored === ADDRESS).lines, ["Beispielstrasse 112,", "3000 Bern"],
        "the address breaks after the comma, postcode and town together");
      assertCopies(rows);
    });
}

/** The box of a missing value is exactly as wide as the filled ones, and nothing stands in its Copy column (#530). */
function assertMissingLinesUp(rows) {
  const filled = rows.find(row => row.buttonBox);
  const missing = rows.filter(row => row.missing);
  assert.equal(missing.length, 1, "the contact person is missing");
  for (const row of missing) {
    assert.ok(Math.abs(row.valueBox.left - filled.valueBox.left) <= SUB_PIXEL, `«${row.label}»: «${row.value}» starts with the filled boxes`);
    assert.ok(Math.abs(row.valueBox.width - filled.valueBox.width) <= SUB_PIXEL,
      `«${row.label}»: «${row.value}» is ${row.valueBox.width} px wide, as the filled boxes (${filled.valueBox.width} px)`);
    assert.ok(row.valueBox.right <= filled.buttonBox.left + SUB_PIXEL, `«${row.label}»: its Copy column stays empty`);
  }
}

for (const language of LANGUAGES) {
  for (const width of [NARROW_PX, WIDE_PX]) {
    test(`in ${language} at ${width} px the missing value is as wide as the filled ones, its Copy column empty`, { skip: SKIP }, () => {
      assertMissingLinesUp(measure(language, width).rows);
    });
  }
}

for (const language of ["de", "en"]) {
  test(`in ${language} at ${WIDE_PX} px the rows keep three aligned columns: label, value, Copy`, { skip: SKIP }, () => {
    const { rows, pageWidth } = measure(language, WIDE_PX);
    assert.ok(pageWidth <= WIDE_PX, `no horizontal scroll (${pageWidth} px)`);
    const [first] = rows;
    const labelWidth = first.valueBox.left - first.labelBox.left;
    assert.ok(first.labelBox.width >= LABEL_COLUMN_PX[0] - SUB_PIXEL && first.labelBox.width <= LABEL_COLUMN_PX[1] + SUB_PIXEL,
      `the label column is between 120 and 180 px wide (${first.labelBox.width} px)`);
    const withButton = rows.filter(row => row.buttonBox);
    for (const row of rows) {
      assert.ok(Math.abs(row.labelBox.left - first.labelBox.left) <= SUB_PIXEL, `«${row.label}»: the label starts in the label column`);
      assert.ok(Math.abs(row.valueBox.left - first.valueBox.left) <= SUB_PIXEL, `«${row.label}»: the value starts in the value column`);
      assert.ok(row.valueBox.left - row.labelBox.left >= labelWidth - SUB_PIXEL, `«${row.label}»: the value is right of the label`);
      assert.ok(row.valueBox.top < row.labelBox.bottom && row.valueBox.bottom > row.labelBox.top, `«${row.label}»: label and value share a line`);
      assertWordsWhole(row);
    }
    for (const row of withButton) {
      assert.ok(Math.abs(row.buttonBox.left - withButton[0].buttonBox.left) <= SUB_PIXEL, `«${row.label}»: Copy stands in its own column`);
      assert.ok(row.buttonBox.left >= row.valueBox.right - SUB_PIXEL, `«${row.label}»: Copy is right of the value`);
      assert.ok(row.buttonBox.top < row.valueBox.bottom && row.buttonBox.bottom > row.valueBox.top, `«${row.label}»: Copy is on the value's line`);
    }
    for (const row of rows.filter(found => found.glossBox)) {
      assert.ok(row.glossInside && row.glossBox.right <= row.valueBox.right + SUB_PIXEL, `«${row.label}»: the gloss stays inside the value box`);
    }
    assert.deepEqual(rows.find(row => row.stored === EMAIL).lines, [EMAIL], "a wide box keeps the e-mail on one line");
    assert.deepEqual(rows.find(row => row.stored === ADDRESS).lines, [ADDRESS], "and the address");
    assertCopies(rows);
  });
}
