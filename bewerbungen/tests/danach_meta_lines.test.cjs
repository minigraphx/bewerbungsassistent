// The lines under a task in «Danach» on Heute (#526, 0.4.0 design review S6 and the UI/UX check of #525): job and firm
// stand on a line of their own, a full sentence such as «Follow-up due today, if there's still no reply.» too, and no
// line ends in «·». A line that is not a sentence ends in a hidden comma, so a screen reader hears where it ends (WCAG
// 1.3.1). The rest of Heute keeps its line ends clear too: the date line under the title and the card's lines, through
// DotLine.watchLineEnds. The rows come from danach-rows.js as uebersicht.js builds them; the layout runs in a real
// browser at 1280, 760 and 380 px in de, fr and en, uebersicht.html with its own styles and fonts. Every width is laid
// out in a frame, since headless Chrome keeps its window at least 500 px wide. Invented data only.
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
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "danach-rows.js"];
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CHROMES.find((candidate) => candidate && fs.existsSync(candidate));
const SKIP = CHROME ? false : "no Chrome or Chromium on this computer";
const WIDTHS = [1280, 760, 380];
const LANGUAGES = ["de", "fr", "en"];
const MIN_WINDOW_PX = 500;
const ROUNDING_PX = 1;

const read = (name) => fs.readFileSync(path.join(SEITEN, name), "utf8");
const texte = require("../seiten/texte.js");
const L = require("../seiten/uebersicht-logik.js");
const H = require("../seiten/heute-logic.js");
const DanachRows = fs.existsSync(path.join(SEITEN, "danach-rows.js")) ? require("../seiten/danach-rows.js") : null;
const rowsModule = () => {
  assert.ok(DanachRows, "seiten/danach-rows.js builds the rows under Danach");
  return DanachRows;
};

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const entries = Object.assign({}, ...fs.readdirSync(CATALOG).filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) sets[key.slice("texte:".length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

function inLanguage(language, check) {
  if (language !== "de") texte.setzeSprache(language, catalogFor(language));
  try {
    return check();
  } finally {
    texte.setzeSprache();
  }
}

const t = (key, values) => texte.text(key, "stelle-sie", values);
const job = (stelle, firma) => ({ id: `${stelle}-${firma}`, stelle, firma, status: "Beworben" });
const followUp = (faellig) => ({ art: "nachfragen", eintraege: [{ bewerbung: job("Data Analyst", "Muster Versicherung AG"),
  schritt: { art: "nachfragen", zusatz: "2026-11-29", faellig, firma: "Muster Versicherung AG" } }] });

// (a) Which parts share a line
test("job and firm stand alone, a full sentence stands alone, short facts share a line (#526)", () => {
  const { lines } = rowsModule();
  assert.deepEqual(lines(["Data Analyst, Muster AG", "Frist 11.12.2026"], "Data Analyst, Muster AG"),
    [["Data Analyst, Muster AG"], ["Frist 11.12.2026"]]);
  assert.deepEqual(lines(["Frist heute, 05.12.2026", "Data Analyst, Muster AG"], "Data Analyst, Muster AG"),
    [["Frist heute, 05.12.2026"], ["Data Analyst, Muster AG"]], "an urgent Job-Room deadline stays first (#511)");
  assert.deepEqual(lines(["5 gemerkte Stellen", "bewerben oder verwerfen, eine nach der anderen"], ""),
    [["5 gemerkte Stellen", "bewerben oder verwerfen, eine nach der anderen"]]);
  assert.deepEqual(lines(["Frist heute, 05.12.2026", "Muster AG, Beispiel GmbH"], ""),
    [["Frist heute, 05.12.2026", "Muster AG, Beispiel GmbH"]]);
  for (const sentence of ["Follow-up due today, if there's still no reply.", "Wirklich?", "Jetzt!"]) {
    assert.deepEqual(lines(["Frist 11.12.2026", sentence, "fürs RAV"], ""), [["Frist 11.12.2026"], [sentence], ["fürs RAV"]]);
  }
  assert.deepEqual(lines(["", "Suche vom 16.11.2026", null], ""), [["Suche vom 16.11.2026"]]);
  assert.deepEqual(lines([], ""), []);
});

test("a follow-up under Danach is its job line and its sentence, in de, fr and en (#526)", () => {
  const { under, lines } = rowsModule();
  const sentence = (language) => inLanguage(language, () =>
    texte.t("Nachfragen ist seit {datum} fällig, falls noch keine Antwort da ist.", { datum: "29.11.2026" }));
  const expected = Object.fromEntries(LANGUAGES.map((language) => [language, sentence(language)]));
  assert.equal(expected.de, "Nachfragen ist seit 29.11.2026 fällig, falls noch keine Antwort da ist.");
  for (const language of ["fr", "en"]) {
    assert.notEqual(expected[language], expected.de, `the ${language} sentence comes from the catalog`);
    assert.match(expected[language], /29\.11\.2026.*\.$/, `the ${language} sentence ends in a full stop`);
  }
  for (const language of LANGUAGES) {
    const unter = inLanguage(language, () => under(followUp("seit"), t));
    assert.deepEqual(unter, { parts: ["Data Analyst, Muster Versicherung AG", expected[language]], job: "Data Analyst, Muster Versicherung AG" });
    assert.deepEqual(lines(unter.parts, unter.job), [[unter.job], [expected[language]]]);
  }
});

/** A node as App.el builds it, without a DOM: enough to read its text and its classes. */
const nodeEl = (tag, attributes, ...children) => ({ tag, attributes: attributes || {},
  children: children.flat().filter((child) => child !== null && child !== undefined && child !== false) });
const textOf = (node) => (typeof node === "string" ? node : node.children.map(textOf).join(""));
const hidden = (node) => typeof node !== "string" && (node.attributes.class === "visually-hidden" || node.attributes["aria-hidden"] === "true");
const visibleText = (node) => (typeof node === "string" ? node : hidden(node) ? "" : node.children.map(visibleText).join(""));
const metaOf = (row) => row.children.find((child) => child.attributes?.class === "today__task-text")
  .children.find((child) => child.attributes?.class === "today__meta");

test("a screen reader hears a comma after each line that is not a sentence, nobody sees it (#526, WCAG 1.3.1)", () => {
  const { under, row } = rowsModule();
  const meta = metaOf(row("Nachfragen", under(followUp("seit"), t), nodeEl("button", {}, "Öffnen"), nodeEl));
  assert.equal(textOf(meta), "Data Analyst, Muster Versicherung AG, Nachfragen ist seit 29.11.2026 fällig, falls noch keine Antwort da ist.");
  const lines = meta.children.filter((child) => typeof child !== "string");
  assert.equal(lines.length, 2);
  const [jobLine, sentenceLine] = lines;
  const last = jobLine.children[jobLine.children.length - 1];
  assert.deepEqual([last.attributes.class, textOf(last)], ["visually-hidden", ","], "the job line ends in a hidden comma");
  assert.equal(visibleText(jobLine), "Data Analyst, Muster Versicherung AG", "and shows no comma at its end");
  assert.ok(!sentenceLine.children.some((child) => child.attributes?.class === "visually-hidden" && textOf(child) === ","),
    "a sentence ends in its own full stop");
  const facts = metaOf(row("Durchgang", { parts: ["Frist 11.12.2026", "Follow-up due today, if there's still no reply.", "fürs RAV"], job: "" },
    null, nodeEl));
  assert.equal(textOf(facts), "Frist 11.12.2026, Follow-up due today, if there's still no reply. fürs RAV", "the last line has no comma");
});

test("Heute builds its Danach rows with danach-rows.js and keeps their line ends clear (#526)", () => {
  const page = read("uebersicht.js");
  assert.match(page, /DanachRows\.row\(/);
  assert.match(page, /DanachRows\.under\(e, t\)/);
  const watched = /for \(const id of \[([^\]]*)\]\) window\.DotLine\.watchLineEnds\(\$\(id\)\);/.exec(page);
  assert.ok(watched, "uebersicht.js watches its «·» lines with DotLine.watchLineEnds");
  assert.deepEqual(JSON.parse(`[${watched[1]}]`), ["heute-zeile", "karte-zeile", "karte-text", "karte-fuss", "auch-liste"],
    "the date line, the card and Danach");
  assert.match(page, /\$\("heute-zeile"\)\.replaceChildren\(\.\.\.dotLine\(\[H\.todayLine/, "the date line is a «·» line");
  assert.match(page, /\$\("karte-fuss"\)\.replaceChildren\(\.\.\.dotLine\(jobroom\)\)/, "and so is the card's meta line");
  assert.doesNotMatch(page, /function auchUnter/, "one place says what stands under a task");
  const html = read("uebersicht.html");
  const at = (name) => html.indexOf(`<script src="/${name}"></script>`);
  assert.ok(at("danach-rows.js") > at("dot-line.js") && at("danach-rows.js") > at("uebersicht-logik.js"), "loaded after its helpers");
  assert.ok(at("danach-rows.js") < at("uebersicht.js"), "and before the page");
  assert.match(fs.readFileSync(path.join(__dirname, "..", "app.py"), "utf8"), /"\/danach-rows\.js": "danach-rows\.js"/);
  assert.match(read("heute.css"), /\.today__meta-line \{ display: block; \}/);
  assert.match(read("stil.css"), /\.whole-part--line-end > \[aria-hidden="true"\] \{ visibility: hidden; \}/,
    "every page with DotLine can clear its line ends");
});

// (b) The layout in a real browser
/** The rows of one language as the page builds them: title, what stands under it, its job, the sentences in it. */
function rowsOf(language) {
  const { under, isSentence } = rowsModule();
  return inLanguage(language, () => {
    const title = (eintrag) => L.schrittText(eintrag.eintraege[0].schritt, eintrag.eintraege.length, t).titel;
    const saved = Array.from({ length: 5 }, (_, i) => ({ bewerbung: job(`Stelle ${i}`, `Firma ${i}`), schritt: { art: "entscheiden" } }));
    const toDos = [
      followUp("seit"),
      followUp("heute"),
      { art: "abschicken", eintraege: [{ bewerbung: job("Projektleiterin Digitalisierung und Prozessmanagement", "Beispiel Kantonalbank Musterstadt"),
        schritt: { art: "abschicken", frist: "2026-12-11" } }] },
      { art: "rav", eintraege: [{ bewerbung: job("Sachbearbeiterin Debitoren", "Fiktiv Logistik AG"),
        schritt: { art: "rav", bis: "2026-12-05", jobroomDue: "today" } }] },
      { art: "rav", eintraege: ["Muster AG", "Beispiel GmbH"].map((firma) => ({ bewerbung: job("Assistentin", firma),
        schritt: { art: "rav", bis: "2026-12-05", jobroomDue: "tomorrow" } })) },
      { art: "entscheiden", eintraege: saved },
      { art: "abschicken", eintraege: ["Muster AG", "Beispiel GmbH", "Probe SA"].map((firma) => ({ bewerbung: job("Assistentin", firma),
        schritt: { art: "abschicken" } })) },
    ];
    const rows = toDos.map((eintrag) => ({ title: title(eintrag), ...under(eintrag, t) }));
    const hits = { title: texte.t("{anzahl}\u00a0neue Treffer ansehen", { anzahl: 7 }), parts: [texte.t("Suche vom {datum}", { datum: "16.11.2026" })], job: "" };
    return [...rows, hits].map((row) => ({ ...row, language, sentences: row.parts.filter(isSentence) }));
  });
}

/** The other «·» lines of Heute in one language, long as they get: the date line, the card's eyebrow, text and meta line. */
function otherLinesOf(language) {
  return inLanguage(language, () => {
    const waiting = H.waiting(4);
    const jobroom = { art: "rav", eintraege: ["Muster AG", "Beispiel GmbH", "Probe SA"].map((firma) => ({ bewerbung: job("Assistentin", firma),
      schritt: { art: "rav", bis: "2026-12-06", jobroomDue: "tomorrow" } })) };
    return [
      { id: "heute-zeile", parts: [H.todayLine(new Date(2026, 11, 5)), texte.text(waiting.key, "stelle-sie", waiting.values)] },
      { id: "karte-zeile", parts: [texte.t("Nächster Schritt"), "Projektleiterin Digitalisierung und Prozessmanagement, Beispiel Kantonalbank Musterstadt"] },
      { id: "karte-text", parts: [t("heute.durchgang.anzahl", { anzahl: 5 }), t("heute.durchgang.unter")] },
      { id: "karte-fuss", parts: L.jobroomMeta(jobroom, false) },
    ].map((line) => ({ ...line, language }));
  });
}

// Runs in the page: every row in #auch-liste, then each line under a task, each part and each «·» as measured; then
// the date line and the card's lines in each language, drawn anew while DotLine.watchLineEnds watches them.
const MEASURE = (rows, others) => `
  const el = (tag, attributes, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
    for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
  const rows = ${JSON.stringify(rows)};
  const others = ${JSON.stringify(others)};
  for (const id of ["auch", "karte", "karte-fuss"]) {
    for (let node = document.getElementById(id); node; node = node.parentElement) node.hidden = false;
  }
  const list = document.getElementById("auch-liste");
  list.replaceChildren(...rows.map((row) => DanachRows.row(row.title, row, el("button", { type: "button", class: "btn" }, "Bewerbung öffnen"), el)));
  for (const id of ["heute-zeile", "karte-zeile", "karte-text", "karte-fuss", "auch-liste"]) DotLine.watchLineEnds(document.getElementById(id));
  // watchLineEnds clears the line ends again once the fonts are in, before this measures
  await document.fonts.ready;
  const box = (node) => node.getBoundingClientRect();
  const partsOf = (line) => [...line.querySelectorAll(":scope > .whole-part")].map((part) => {
    const dot = part.querySelector(':scope > [aria-hidden="true"]');
    const next = part.nextElementSibling;
    return { text: part.firstChild.textContent, top: box(part).top, bottom: box(part).bottom,
      dot: Boolean(dot) && getComputedStyle(dot).visibility === "visible", nextTop: next ? box(next).top : null };
  });
  const commaOf = (line) => {
    const last = line.lastElementChild;
    return last && last.classList.contains("visually-hidden") ? { text: last.textContent, width: box(last).width } : null;
  };
  const measuredRows = [...list.children].map((task, index) => ({ index, titleBottom: box(task.querySelector("strong")).bottom,
    lines: [...task.querySelectorAll(".today__meta-line")].map((line) => ({ display: getComputedStyle(line).display,
      top: box(line).top, bottom: box(line).bottom, comma: commaOf(line), parts: partsOf(line) })) }));
  const measuredOthers = [];
  for (const other of others) {
    const line = document.getElementById(other.id);
    line.replaceChildren(...DotLine.render(other.parts, el));
    // the watcher's MutationObserver runs before this continues
    await Promise.resolve();
    measuredOthers.push({ id: other.id, language: other.language, wanted: other.parts.length, parts: partsOf(line) });
  }
  const measured = JSON.stringify({ fonts: document.fonts.check("16px 'DM Sans'"), pageWidth: document.documentElement.scrollWidth,
    rows: measuredRows, others: measuredOthers });
  if (parent !== window) parent.postMessage(measured, "*");
  else document.body.append(Object.assign(document.createElement("pre"), { id: "measured", textContent: measured }));`;

/** uebersicht.html as one file: its styles inline with the fonts on disk, only the scripts the rows need, then MEASURE. */
function pageHtml(script) {
  const html = read("uebersicht.html");
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)">/g)].map((found) => read(found[1])).join("\n")
    .replace(/url\("\/fonts\//g, `url("${pathToFileURL(FONTS).href}/`);
  return html.replace(/<link rel="stylesheet"[^>]*>\s*/g, "").replace("</head>", () => `<style>${styles}</style></head>`)
    .replace(/<script\b[\s\S]*?<\/script>\s*/g, "")
    .replace("</body>", () => `<script>${SCRIPTS.map(read).join("\n;\n")}\n(async () => {${script}})();</script></body>`);
}

const FRAME = (page, width) => `<!doctype html><body style="margin:0">
  <iframe src="${page}" style="border:0;width:${width}px;height:3000px"></iframe>
  <script>addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measured";
    out.textContent = e.data; document.body.append(out); });</script></body>`;

function measure(width, rows, others) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "danach-meta-lines-"));
  try {
    const page = path.join(folder, "uebersicht.html");
    fs.writeFileSync(page, pageHtml(MEASURE(rows, others)));
    const frame = path.join(folder, "frame.html");
    fs.writeFileSync(frame, FRAME(pathToFileURL(page).href, width));
    const run = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
      `--user-data-dir=${path.join(folder, "profile")}`, "--allow-file-access-from-files",
      `--window-size=${Math.max(width, MIN_WINDOW_PX)},1200`, "--virtual-time-budget=10000", "--dump-dom", pathToFileURL(frame).href],
    { encoding: "utf8", timeout: 60000 });
    const found = /<pre id="measured">([\s\S]*?)<\/pre>/.exec(run.stdout || "");
    assert.ok(found, `the page measured nothing: ${run.stderr}`);
    return JSON.parse(found[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Each visible «·» in `parts` with nothing after it on its line. */
const dotsAtLineEnds = (name, parts) => parts.filter((part) => part.dot && (part.nextTop === null || part.nextTop >= part.bottom - ROUNDING_PX))
  .map((part) => `${name}: a line ends in «·» after «${part.text}»`);

/** Every way the measured rows break the rules of #526, as sentences; none means the layout holds. */
function breaches(rows, measuredRows) {
  return measuredRows.flatMap(({ index, titleBottom, lines }) => {
    const row = rows[index];
    const name = `${row.language} «${row.title}»`;
    const found = dotsAtLineEnds(name, lines.flatMap((line) => line.parts));
    lines.forEach((line, at) => {
      if (line.display !== "block") found.push(`${name}: a line under the task is ${line.display}, not a line of its own`);
      if (line.top < titleBottom - ROUNDING_PX) found.push(`${name}: a line sits beside the title`);
      const lastText = line.parts.length ? line.parts[line.parts.length - 1].text : "";
      const wantsComma = at < lines.length - 1 && !/[.!?]$/.test(lastText);
      if (wantsComma && line.comma?.text !== ",") found.push(`${name}: no hidden comma after «${lastText}»`);
      if (!wantsComma && line.comma) found.push(`${name}: a hidden comma after «${lastText}», which ends its row or a sentence`);
      if (line.comma && line.comma.width > ROUNDING_PX) found.push(`${name}: the comma after «${lastText}» shows (${line.comma.width} px)`);
    });
    for (const wanted of [row.job, ...row.sentences].filter(Boolean)) {
      const line = lines.find((one) => one.parts.some((part) => part.text === wanted));
      if (!line) found.push(`${name}: «${wanted}» is missing`);
      else if (line.parts.length !== 1) found.push(`${name}: «${wanted}» shares its line with ${line.parts.length - 1} more`);
      else if (lines.some((other) => other !== line && other.top < line.bottom - ROUNDING_PX && other.bottom > line.top + ROUNDING_PX)) {
        found.push(`${name}: «${wanted}» shares its height with another line`);
      }
    }
    return found;
  });
}

for (const width of WIDTHS) {
  test(`at ${width} px job and firm and a follow-up sentence stand on lines of their own, and no line ends in «·», in de, fr and en (#526)`,
    { skip: SKIP }, () => {
      const rows = LANGUAGES.flatMap(rowsOf);
      assert.ok(rows.some((row) => row.sentences.length && row.job), "a row with a follow-up sentence is among them");
      const others = LANGUAGES.flatMap(otherLinesOf);
      const measured = measure(width, rows, others);
      assert.ok(measured.fonts, "DM Sans is loaded, as in the app");
      assert.ok(measured.pageWidth <= width, `no horizontal scroll at ${width} px (${measured.pageWidth} px)`);
      assert.equal(measured.rows.length, rows.length);
      assert.deepEqual(breaches(rows, measured.rows), []);
      assert.equal(measured.others.length, others.length);
      for (const other of measured.others) assert.equal(other.parts.length, other.wanted, `${other.language} #${other.id} is drawn whole`);
      assert.deepEqual(measured.others.flatMap((other) => dotsAtLineEnds(`${other.language} #${other.id}`, other.parts)), [],
        "the date line under the title and the card's lines end no line in «·»");
    });
}
