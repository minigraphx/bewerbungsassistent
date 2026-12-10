// The application page (#570, defect 2 of the #532 keyboard walk; UI/UX ruling of 10.12.2026): a failure of «Job-Room
// öffnen» or «Formular öffnen» stands as an alert directly after the row of that button, not in #status-oben. The
// feedback of each «Kopieren» in the Job-Room panel goes to one status line under the pressed row, placed empty first
// and filled after, without a fade; copied buttons keep their mark. Each copy button is named by its field («Datum
// kopieren») while it still shows «Kopieren». While it waits a button is aria-disabled, so the focus stays on it. The page
// runs with all its own scripts; fetch answers with invented applications, and the extension is missing, silent or
// answers as the test says. Whether a screen reader reads it is not tested: VoiceOver cannot run headless.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SKIP, measure } = require("./page_layout.cjs");
const { word, startPage } = require("./page_scripts.cjs");

const LANGUAGES = ["de", "fr", "en"];
const WIDTH = 1280;
const NEAR_PX = 48;           // the error starts at most this far below the row of its button
const ROW_NEAR_PX = 24;       // the copy feedback starts at most this far below its row
const SUB_PIXEL = 1;
const ANSWER_WAIT_MS = 70000; // past the 60 s the page waits for the extension
const ID = "fiktiv-medien-ag-data-analyst";
const NO_EXTENSION = "Zum Ausfüllen im Browser braucht es die Erweiterung (siehe Einrichtung).";
const SILENT = "Die Erweiterung antwortet nicht. Bitte sie neu laden und es nochmals versuchen.";
const COPIED = "Kopiert: {inhalt}";
const NOT_COPIED = "Kopieren nicht möglich, bitte von Hand markieren";

const APPLICATION = {
  bewerbung: { id: ID, status: "Beworben", firma: "Fiktiv Medien AG", stelle: "Data Analyst", ort: "Bern", pensum: "80–100 %",
    eingetragen_am: "2026-11-18", beworben_am: "2026-11-20" },
  jobroom: { datum: "2026-11-20", arbeitgeber: "Fiktiv Medien AG", stelle: "Data Analyst", pensum: "Teilzeit", art: "elektronisch",
    ergebnis: "offen", rav_zuweisung: false, vorstellungsgespraech: false },
  stellentext: "", text_fehlt: null, pdfs: { lebenslauf: false, anschreiben: false }, pdf_stand: { lebenslauf: null, anschreiben: null },
  seiten: {}, eigener_lebenslauf: false, eigener_lebenslauf_da: false, eigenes_anschreiben: false, hat_anschreiben: false,
  anschreiben_text: null, anschreiben_freigabe: { noetig: false, freigegeben: false, am: null }, ki_pruefung: null,
  kuerzungen: { weggelassen: [], drei_seiten: false }, formular_abweichend: [], max_datei: 15000000, varianten: [],
  status: ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"],
  portal_namen: { "job-room": "Job-Room" },
  unterlagen_sprache: { sprache: "de", gewaehlt: false, angebot: ["de", "en"], inserat: null, fehlende_angaben: ["en"], anschreiben: null, veraltet: false },
};
// Ready to send through the company's form: «Formular öffnen» shows in «Abschicken»
const TO_SEND = { ...APPLICATION, bewerbung: { ...APPLICATION.bewerbung, status: "Bewerben", beworben_am: undefined,
  link: "https://stellen.example.invalid/data-analyst" }, pdfs: { lebenslauf: true, anschreiben: true }, hat_anschreiben: true,
  stellentext: "Erfundenes Inserat." };
const answersFor = (application) => ({
  "/api/bewerbung": application,
  "/api/zertifikate": { verfuegbar: [], vorschlag: [], gewaehlt: null },
  "/api/firmen/ausgeschlossen": { firma: { schluessel: "fiktiv-medien", ausgeschlossen: false }, firmen: [] },
  "/api/einrichtung/wahl": { gesucht: "stelle", anrede: "sie", rav: true, gewaehlt: true, textsatz: "stelle-sie" },
});
const FADE_WAIT_MS = 10000;    // past the eight seconds after which a message would fade (meldungen.js)

// The buttons that ask the extension: how to find each, the application that shows it and its question
const TRIGGERS = {
  panel: { find: 'document.getElementById("jobroom-oeffnen")', application: APPLICATION, frage: "rav-starten" },
  card: { find: '[...document.querySelectorAll("#naechster .btn-row button")].find((node) => node.textContent.includes("Job-Room"))',
    application: APPLICATION, frage: "rav-starten" },
  form: { find: 'document.getElementById("formular-oeffnen")', application: TO_SEND, frage: "bewerben-starten" },
};

/** Runs in the page: the application loaded, then `steps` with `button` (the trigger), `click`, `look` and the copy rows. */
const script = (language, { trigger = TRIGGERS.panel, extension = false, clipboard = "works", steps }) => `
  ${startPage("bewerbung.html", { language, answers: answersFor(trigger.application), extension, search: `?id=${ID}` })}
  const copied = [];
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => {
    if (${JSON.stringify(clipboard)} !== "works") throw new Error("Erfunden: kein Zugriff");
    copied.push(text);
  } } });
  for (let tries = 0; tries < 80 && !document.querySelector("#jobroom .btn"); tries++) await wait(50);
  await wait(200);
  const button = ${trigger.find};
  if (!button || !button.offsetParent) return report({ button: null });
  button.scrollIntoView({ block: "center" });
  button.focus();
  const click = async () => { button.click(); await wait(300); };
  const footer = (id) => { const line = document.getElementById(id); return line.querySelector(".status__text")?.textContent.trim() ?? ""; };
  const copyRows = () => [...document.querySelectorAll("#jobroom .copy-row")].filter((row) => row.querySelector(".btn"));
  const look = () => ({
    asked: asked.length, copied, button: true,
    row: box(button.closest(".btn-row") || button),
    disabled: button.disabled, ariaDisabled: button.getAttribute("aria-disabled"), focusOnButton: document.activeElement === button,
    alerts: [...document.querySelectorAll('[role="alert"], [aria-live="assertive"]')].filter((node) => said(node))
      .map((node) => ({ text: said(node), inLiveRegion: inLiveRegion(node),
        rightAfterRow: node.previousElementSibling === (button.closest(".btn-row") || button), ...box(node) })),
    top: footer("status-oben"), bottom: footer("status"),
  });
  ${steps}`;

function assertUnderButton(seen, expected, where) {
  assert.ok(seen.button, `${where}: the page shows the button`);
  assert.equal(seen.alerts.length, 1, `${where}: one alert says what failed (${JSON.stringify(seen.alerts)})`);
  const [alert] = seen.alerts;
  assert.equal(alert.text, expected, `${where}: the wording is unchanged`);
  assert.ok(alert.rightAfterRow, `${where}: the alert comes directly after the row of the button`);
  assert.ok(!alert.inLiveRegion, `${where}: the alert stands in no other live region`);
  assert.ok(alert.top >= seen.row.bottom - SUB_PIXEL && alert.top - seen.row.bottom <= NEAR_PX,
    `${where}: it starts right below the button (${alert.top} after ${seen.row.bottom})`);
  assert.equal(seen.top, "", `${where}: #status-oben stays empty`);
  assert.equal(seen.bottom, "", `${where}: #status stays empty`);
  assert.ok(seen.focusOnButton, `${where}: the focus stays on the button`);
  assert.ok(!seen.disabled && seen.ariaDisabled !== "true", `${where}: the button can be pressed again`);
}

for (const [name, trigger] of Object.entries(TRIGGERS)) {
  for (const language of LANGUAGES) {
    test(`${name} in ${language} without the extension: the error stands after the row of the button as an alert`, { skip: SKIP }, () => {
      const found = measure("bewerbung.html", WIDTH, script(language, { trigger, steps: `
        await click();
        const seen = look();
        const close = document.querySelector('[role="alert"] .status__close');
        close?.focus();
        close?.click();
        await wait(100);
        report({ ...seen, closed: !close?.isConnected && look().alerts.length === 0, focusAfterClose: document.activeElement === button });` }));
      assertUnderButton(found, word(NO_EXTENSION, language), `${name}, ${language}`);
      assert.ok(found.closed, "× closes the line");
      assert.ok(found.focusAfterClose, "after × the focus is back on the button, not on the page");
    });
  }

  test(`${name}: while the extension is silent the button stays focused and aria-disabled, then the timeout stands under it`,
    { skip: SKIP }, () => {
      const found = measure("bewerbung.html", WIDTH, script("de", { trigger, extension: true, steps: `
        await click();
        const waiting = look();
        await click();
        const again = look();
        await wait(${ANSWER_WAIT_MS - 1000});
        report({ waiting, again, after: look() });` }), { budget: ANSWER_WAIT_MS + 10000 });
      assert.ok(found.waiting.button, "the page shows the button");
      assert.equal(found.waiting.ariaDisabled, "true", "aria-disabled while it waits");
      assert.equal(found.waiting.disabled, false, "not disabled, so the focus is not dropped");
      assert.ok(found.waiting.focusOnButton, "the focus stays on the waiting button");
      assert.equal(found.again.asked, 1, "a second press while it waits asks nothing more");
      assertUnderButton(found.after, SILENT, `${name} after the timeout`);
    });

  test(`${name}: an error from the extension stands under it; a new try removes it first; a success removes it`, { skip: SKIP }, () => {
    const fehler = "Erfunden: das Portal ist gerade nicht erreichbar.";
    const frage = JSON.stringify(trigger.frage);
    const found = measure("bewerbung.html", WIDTH, script("de", { trigger, extension: true, steps: `
      await click();
      await answer(${frage}, { fehler: ${JSON.stringify(fehler)} });
      const failed = look();
      await click();
      const retrying = look();
      await answer(${frage}, { fehler: ${JSON.stringify(fehler)} });
      const failedAgain = look();
      await click();
      await answer(${frage}, { abgelehnt: [{ firma: "Fiktiv Medien AG", grund: "Erfunden: kein Link" }] });
      const refused = look();
      await click();
      await answer(${frage}, { geoeffnet: 1 });
      report({ failed, retrying, failedAgain, refused, opened: look() });` }));
    assertUnderButton(found.failed, fehler, "an error");
    assert.equal(found.retrying.alerts.length, 0, "pressing again removes the old line before the answer");
    assertUnderButton(found.failedAgain, fehler, "the same error again");
    assertUnderButton(found.refused, "Erfunden: kein Link", "a refusal");
    assert.equal(found.opened.alerts.length, 0, "a success removes the line");
    assert.notEqual(found.opened.top, "", "the success text stays in #status-oben");
  });
}

for (const language of LANGUAGES) {
  test(`in ${language} each copy button is named «{field} kopieren» with the label as shown, and still shows «Kopieren»`,
    { skip: SKIP }, () => {
      const found = measure("bewerbung.html", WIDTH, script(language, { steps: `
        report(copyRows().map((row) => {
          const copy = row.querySelector(".btn");
          return { field: row.querySelector("dt").textContent.trim(), shown: copy.textContent.trim(),
            name: (copy.getAttribute("aria-label") || copy.textContent).trim() };
        }));` }));
      const visible = word("Kopieren", language);
      assert.ok(found.length >= 5, `the invented application fills several fields (${found.length})`);
      for (const { field, shown, name } of found) {
        assert.equal(shown, visible, `${field}: the button shows «${visible}»`);
        assert.equal(name, word("{feld} kopieren", language).replace("{feld}", field), `${field}: the name`);
      }
    });

  for (const clipboard of ["works", "refused"]) {
    test(`in ${language} a copy that ${clipboard === "works" ? "works" : "the browser refuses"} says so in one line under its row: placed empty, filled after, no fade`,
      { skip: SKIP }, () => {
        const found = measure("bewerbung.html", WIDTH, script(language, { clipboard, steps: `
          const rows = copyRows();
          const steps = [];
          new MutationObserver(() => {
            const line = document.querySelector('#jobroom [role="status"]');
            steps.push(line ? { row: rows.indexOf(line.closest(".copy-row")), text: said(line) } : null);
          }).observe(document.getElementById("jobroom"), { subtree: true, childList: true, characterData: true });
          const press = async (index) => { const copy = rows[index].querySelector(".btn"); copy.focus(); copy.click(); await wait(300); };
          const lineNow = () => {
            const lines = [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')]
              .filter((node) => node.id !== "status-oben" && node.id !== "status" && said(node));
            return lines.map((node) => ({ text: said(node), level: node.dataset.level || "", inLiveRegion: inLiveRegion(node),
              row: rows.indexOf(node.closest(".copy-row")), ...box(node) }));
          };
          await press(0);
          await press(1);
          await press(2);
          const third = rows[2].querySelector(".btn");
          const afterThird = { lines: lineNow(), button: box(third), list: box(document.getElementById("jobroom")),
            marked: rows.map((row) => row.querySelector(".btn").hasAttribute("data-copied")), focusOnCopy: document.activeElement === third };
          const before = steps.length;
          await press(2);
          const repeat = steps.slice(before);
          await wait(${FADE_WAIT_MS});
          const later = lineNow();
          const close = document.querySelector('#jobroom [role="status"] .status__close');
          close?.focus();
          close?.click();
          await wait(100);
          report({ ...look(), afterThird, steps, repeat, later, closed: lineNow().length === 0, focusAfterClose: document.activeElement === third });` }), { budget: FADE_WAIT_MS + 8000 });
        const expected = (index) => (clipboard === "works" ? word(COPIED, language).replace("{inhalt}", found.copied[index]) : word(NOT_COPIED, language));
        const { lines, button, list, marked } = found.afterThird;
        assert.equal(lines.length, 1, `one line for the panel (${JSON.stringify(lines)})`);
        const [line] = lines;
        assert.equal(line.row, 2, "it stands in the row pressed last");
        assert.equal(line.text, expected(2), "the wording is unchanged");
        assert.equal(line.level, clipboard === "works" ? "success" : "warning", "ok for a copy, hinweis when it failed");
        assert.ok(!line.inLiveRegion, "it stands in no other live region");
        assert.ok(line.top >= button.bottom - SUB_PIXEL && line.top - button.bottom <= ROW_NEAR_PX,
          `it starts right under the row (${line.top} after ${button.bottom})`);
        assert.ok(Math.abs(line.left - list.left) <= SUB_PIXEL && Math.abs(line.right - list.right) <= SUB_PIXEL,
          `it spans the copy grid (${line.left}–${line.right} in ${list.left}–${list.right})`);
        assert.ok(found.afterThird.focusOnCopy, "the focus stays on the copy button");
        const placed = found.steps.filter((step) => step && step.text === "");
        for (const row of [0, 1, 2]) {
          const firstInRow = found.steps.find((step) => step && step.row === row);
          assert.deepEqual(firstInRow, { row, text: "" }, `in row ${row + 1} the line is there empty before its text`);
        }
        assert.ok(placed.length >= 3, "placed empty each time");
        const emptied = found.repeat.findIndex((step) => step && step.text === "");
        assert.ok(emptied >= 0 && found.repeat.slice(emptied).some((step) => step && step.text === expected(clipboard === "works" ? 3 : 2)),
          `a repeat press empties the line and sets it again (${JSON.stringify(found.repeat)})`);
        assert.equal(found.later.length, 1, "after ten seconds the line is still there: no fade");
        assert.deepEqual(marked.slice(0, 3), clipboard === "works" ? [true, true, true] : [false, false, false],
          "every button copied since the panel was drawn keeps its mark, none when the copy failed");
        assert.ok(marked.slice(3).every((mark) => !mark), "buttons not copied have no mark");
        assert.equal(found.bottom, "", "#status at the foot of the page stays empty");
        assert.equal(found.top, "", "#status-oben stays empty");
        assert.ok(found.closed, "× closes the line");
        assert.ok(found.focusAfterClose, "after × the focus is back on the copy button, not on the page");
      });
  }
}
