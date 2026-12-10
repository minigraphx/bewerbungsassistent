// Errors of the extension on Heute (#569, defect 1 of the #532 keyboard walk; UI/UX ruling of 10.12.2026): when the
// Job-Room entry («Jetzt eintragen» on the card or a «Danach» row, «Im Job-Room eintragen» in the «Fürs RAV» notice) or
// sending («Formular öffnen») fails, the error stands directly under that button, left-aligned with the text, as an
// alert, in view at 200 % zoom without scrolling, and not in #lauf-status at the foot of the page. While it waits the
// button is aria-disabled, not disabled, so the focus stays on it. A new try removes the old line first, a success
// removes it. The page runs with all its own scripts; fetch answers with invented applications, and the extension is
// missing, silent or answers as the test says.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");
const L = require("../seiten/uebersicht-logik.js");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const ZOOMED_WIDTH = 640;     // 1280 px at 200 %
const ZOOMED_HEIGHT = 400;    // 800 px at 200 %
const NEAR_PX = 48;           // the error starts at most this far below what comes before it
const SUB_PIXEL = 1;
const ANSWER_WAIT_MS = 70000; // past the 60 s the page waits for the extension
const SCRIPTS = [...fs.readFileSync(path.join(SEITEN, "uebersicht.html"), "utf8").matchAll(/<script src="\/([^"]+)"><\/script>/g)]
  .map((found) => found[1]);
const SOURCES = SCRIPTS.map((name) => fs.readFileSync(path.join(SEITEN, name), "utf8"));

const entries = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
/** What translation_catalog.for_page hands a page of one language. */
function catalogFor(language) {
  const texte = {};
  const saetze = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith("texte:")) saetze[key.slice("texte:".length)] = entry[language];
    else texte[key] = entry[language];
  }
  return { sprache: language, texte, saetze };
}
// Data put into the page's inline script: a «</script>» in a text must not end that script.
const inline = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const word = (german, language) => (language === "de" ? german : entries[german][language]);
const NO_EXTENSION = "Zum Ausfüllen im Browser braucht es die Erweiterung (siehe Einrichtung).";
const SILENT = "Die Erweiterung antwortet nicht. Bitte sie neu laden und es nochmals versuchen.";

const today = L.todayIso();
const daysFrom = (iso, days) => {
  const day = new Date(`${iso}T12:00:00`);
  day.setDate(day.getDate() + days);
  return day.toISOString().slice(0, 10);
};
const TO_ENTER = { id: "rav-a", firma: "Muster Velo AG", stelle: "Sachbearbeiter", status: "Beworben", beworben_am: today,
  eingetragen_am: today };
const INTERVIEW = { id: "talk-b", firma: "Beispiel Druck AG", stelle: "Disponentin", status: "Gespräch",
  beworben_am: daysFrom(today, -20), rav_eingetragen_am: daysFrom(today, -20), eingetragen_am: daysFrom(today, -25),
  gespraech_am: daysFrom(today, 4) };
const TO_SEND = { id: "send-c", firma: "Probe Garten AG", stelle: "Gärtnerin", status: "Bewerben", frist: daysFrom(today, 10),
  eingetragen_am: today };
const REMINDER = { ids: ["rav-n"], monat: "November 2026", monat_iso: "2026-11", frist: "05.12.2026" };

// Each trigger: the applications behind it, where its button stands, its label, the text it lines up with, its question.
const TRIGGERS = {
  card: { jobs: [TO_ENTER], holder: "#karte-knoepfe", label: "Jetzt eintragen", text: "#karte-titel", frage: "rav-starten" },
  danach: { jobs: [TO_ENTER, INTERVIEW], holder: "#auch-liste", label: "Jetzt eintragen", text: ".today__task-text",
    frage: "rav-starten" },
  // Static in the page, translated by the server, which the test leaves out: found by its id
  notice: { jobs: [TO_SEND], holder: "#rav-hinweis", id: "rav-hinweis-knopf", label: "Im Job-Room eintragen",
    text: "#rav-hinweis p", frage: "rav-starten", reminder: true },
  send: { jobs: [TO_SEND], holder: "#karte-knoepfe", label: "Formular öffnen", text: "#karte-titel", frage: "bewerben-starten" },
};

const answers = ({ jobs, reminder }) => ({
  "/api/bewerbungen": { bewerbungen: jobs },
  "/api/bewerben/auswahl": { bewerbungen: jobs.filter((job) => job.id === TO_SEND.id).map((job) => ({ id: job.id, grund: null })),
    hoechstens: 5 },
  "/api/rav/auswahl": { sichtbar: true, hoechstens: 5, erinnerung: reminder ? REMINDER : null,
    bewerbungen: [...jobs.map((job) => ({ id: job.id, grund: job.id === TO_ENTER.id ? null : "Schon im Job-Room eingetragen." })),
      ...(reminder ? [{ id: "rav-n", grund: null }] : [])] },
  "/api/grundlagen": { lebenslauf: true },
});

/**
 * Runs in the page: the language, fetch from the invented answers, the extension present or not, the page's scripts
 * in their order; then `steps`, which can use `button`, `click`, `answer`, `look` and `wait`, and report.
 */
const script = (trigger, language, { extension = false, steps }) => `
  document.documentElement.lang = ${JSON.stringify(language)};
  if (${JSON.stringify(language)} !== "de") window.Uebersetzung = ${inline(catalogFor(language))};
  const answers = ${inline(answers(trigger))};
  window.fetch = async (input) => {
    const answer = answers[new URL(String(input), "http://app.invalid/").pathname];
    return new Response(JSON.stringify(answer || { fehler: "Erfunden: nicht da" }), { status: answer ? 200 : 404,
      headers: { "Content-Type": "application/json" } });
  };
  const asked = [];
  window.postMessage = (message) => { asked.push(message); };  // the extension never answers on its own
  if (${extension}) document.documentElement.dataset.bewerbungsbegleiterErweiterung = "1";
  for (const source of ${inline(SOURCES)}) {
    const node = document.createElement("script");
    node.textContent = source;
    document.body.append(node);
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const label = ${JSON.stringify(word(trigger.label, language))};
  let button = null;
  for (let tries = 0; tries < 60 && !button; tries++) {
    await wait(50);
    button = ${trigger.id ? `document.getElementById(${JSON.stringify(trigger.id)})` : "null"}
      || [...document.querySelectorAll(${JSON.stringify(`${trigger.holder} button`)})].find((node) => node.textContent.trim() === label) || null;
    if (button && button.closest("[hidden]")) button = null;
  }
  if (!button) return report({ button: null });
  // #587: the fonts load from disk in real time while the virtual clock runs ahead, so on a busy machine DM Sans could
  // swap in after the alert was scrolled into view; scroll anchoring then moved the page 2 px and the alert out of view.
  // A person never clicks before the fonts are in, so the page is measured as it stands then.
  await document.fonts.ready;
  button.scrollIntoView({ block: "end" });
  await wait(50);
  button.focus();
  const click = async () => { button.click(); await wait(300); };
  const answer = async (antwort) => {
    window.dispatchEvent(new MessageEvent("message", { source: window, origin: location.origin,
      data: { quelle: "bewerbungsbegleiter-erweiterung", art: "antwort", frage: ${JSON.stringify(trigger.frage)}, antwort } }));
    await wait(300);
  };
  const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const text = button.closest("li, section, div.today__rav")?.querySelector(${JSON.stringify(trigger.text)})
    || document.querySelector(${JSON.stringify(trigger.text)});
  const look = () => ({
    innerHeight, innerWidth, asked: asked.length,
    button: box(button), textLeft: box(text).left,
    disabled: button.disabled, ariaDisabled: button.getAttribute("aria-disabled"),
    focusOnButton: document.activeElement === button,
    alerts: [...document.querySelectorAll('[role="alert"], [aria-live="assertive"]')].filter((node) => node.textContent.trim())
      .map((node) => ({ text: node.querySelector(".status__text")?.textContent.trim() ?? node.textContent.trim(),
        // the lowest edge of what comes before the line in its box: the buttons, and beside them the text
        above: Math.max(...[...node.parentElement.children].slice(0, [...node.parentElement.children].indexOf(node))
          .map((sibling) => box(sibling).bottom)),
        afterButton: Boolean(button.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING),
        inLiveRegion: Boolean(node.parentElement.closest('[role="status"], [role="alert"], [role="log"], [aria-live]')), ...box(node) })),
    footer: document.getElementById("lauf-status").querySelector(".status__text")?.textContent.trim() ?? "",
  });
  ${steps}`;

function assertUnderButton(seen, expected, where) {
  assert.equal(seen.alerts.length, 1, `${where}: one alert says what failed (${JSON.stringify(seen.alerts)})`);
  const [alert] = seen.alerts;
  assert.equal(alert.text, expected, `${where}: the wording is unchanged`);
  assert.ok(alert.afterButton, `${where}: the alert comes after the button`);
  assert.ok(!alert.inLiveRegion, `${where}: the alert stands in no other live region, which could read it a second time`);
  // The line follows its buttons in their box, where the text can stand beside them; nothing comes between (UI/UX)
  assert.ok(alert.top >= seen.button.bottom - SUB_PIXEL, `${where}: it stands below the button (${alert.top}, ${seen.button.bottom})`);
  assert.ok(alert.top >= alert.above - SUB_PIXEL && alert.top - alert.above <= NEAR_PX,
    `${where}: it starts right below what comes before it (${alert.top} after ${alert.above})`);
  assert.ok(Math.abs(alert.left - seen.textLeft) <= SUB_PIXEL, `${where}: it lines up with the text (${alert.left} and ${seen.textLeft})`);
  assert.ok(alert.top >= -SUB_PIXEL && alert.bottom <= seen.innerHeight + SUB_PIXEL,
    `${where}: it is in view without scrolling (${alert.top}–${alert.bottom} of ${seen.innerHeight})`);
  assert.equal(seen.footer, "", `${where}: #lauf-status at the foot of the page stays empty`);
  assert.ok(seen.focusOnButton, `${where}: the focus stays on the button`);
  assert.ok(!seen.disabled && seen.ariaDisabled !== "true", `${where}: the button can be pressed again`);
}

const zoomed = (page, code, options = {}) => measure(page, ZOOMED_WIDTH, code, { height: ZOOMED_HEIGHT, ...options });

for (const [name, trigger] of Object.entries(TRIGGERS)) {
  for (const language of ["de", "fr"]) {
    test(`${name} in ${language} without the extension: the error stands under the button as an alert, in view at 200 %`,
      { skip: SKIP }, () => {
        const found = zoomed("uebersicht.html", script(trigger, language, { steps: "await click(); report(look());" }));
        assert.ok(found.button, `Heute shows «${trigger.label}»`);
        assert.equal(found.innerWidth, ZOOMED_WIDTH, "the window is as wide as 1280 px at 200 %");
        // Headless Chrome keeps part of the window height for itself, so the view is lower than 400 px: stricter still
        assert.ok(found.innerHeight <= ZOOMED_HEIGHT, `the view is no taller than 800 px at 200 % (${found.innerHeight})`);
        assertUnderButton(found, word(NO_EXTENSION, language), name);
      });
  }
}

for (const [name, trigger] of Object.entries(TRIGGERS)) {
  test(`${name}: while the extension is silent the button stays focused and aria-disabled, then the timeout stands under it`,
    { skip: SKIP }, () => {
      const found = zoomed("uebersicht.html", script(trigger, "de", { extension: true, steps: `
        await click();
        const waiting = look();
        await click();
        const again = look();
        await wait(${ANSWER_WAIT_MS - 1000});
        report({ waiting, again, after: look() });` }), { budget: ANSWER_WAIT_MS + 10000 });
      assert.equal(found.waiting.ariaDisabled, "true", "aria-disabled while it waits");
      assert.equal(found.waiting.disabled, false, "not disabled, so the focus is not dropped");
      assert.ok(found.waiting.focusOnButton, "the focus stays on the waiting button");
      assert.equal(found.again.asked, 1, "a second press while it waits asks nothing more");
      assertUnderButton(found.after, SILENT, `${name} after the timeout`);
    });
}

test("an error from the extension stands under its button; a new try removes it first; a success removes it", { skip: SKIP }, () => {
  const fehler = "Erfunden: Job-Room ist gerade nicht erreichbar.";
  const found = zoomed("uebersicht.html", script(TRIGGERS.danach, "de", { extension: true, steps: `
    await click();
    await answer({ fehler: ${JSON.stringify(fehler)} });
    const failed = look();
    await click();
    const retrying = look();
    await answer({ fehler: ${JSON.stringify(fehler)} });
    const failedAgain = look();
    await click();
    await answer({ abgelehnt: [{ firma: "Muster Velo AG", grund: "Erfunden: kein Link" }] });
    const refused = look();
    await click();
    await answer({ geoeffnet: 1 });
    report({ failed, retrying, failedAgain, refused, opened: look() });` }));
  assertUnderButton(found.failed, fehler, "an error");
  assert.equal(found.retrying.alerts.length, 0, "pressing again removes the old line before the answer");
  assertUnderButton(found.failedAgain, fehler, "the same error again");
  assertUnderButton(found.refused, "Muster Velo AG: Erfunden: kein Link", "a refusal");
  assert.equal(found.opened.alerts.length, 0, "a success removes the line");
  assert.notEqual(found.opened.footer, "", "the success text stays in #lauf-status");
});
