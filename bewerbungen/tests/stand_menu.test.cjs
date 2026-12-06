// The stage menu at the top of an application (#486, B1): the pill is a menu button that lists every stage and marks
// the current one; «Gespräch» asks for the date, «Zurückgezogen» and «Verworfen» need two clicks, the keyboard moves
// through it. One component, so the list rows (A2a) can use it too. Its rules without DOM in stand-menu-logik.js.
// Every text word for word in de, fr and en; French puts a no-break space before «:», built in code. Invented data.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const { createDocument, elOf, fakeTimers, press, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const NO_BREAK_HYPHEN = String.fromCharCode(0x2011);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before «:»
const lies = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

async function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return await check();
  } finally {
    texte.setzeSprache();
  }
}
const inAll = async check => ({ de: await check(), fr: await inLanguage("fr", check), en: await inLanguage("en", check) });
const tr = (de, frText, en) => ({ de, fr: fr(frText), en });

/** The two-click confirmation exactly as app.js has it, run on the stand-in timers. */
function realConfirm(context) {
  const source = lies("app.js");
  const start = source.indexOf("  function bestaetigen(");
  const end = source.indexOf("\n  }\n", start) + 4;
  return vm.runInContext(`(${source.slice(start, end).trim()})`, context);
}

/** stand-menu-logik.js and stand-menu.js in a sandbox with the stand-in DOM; `choose` records what was chosen. */
function menuFor({ current = "Beworben", date = "2026-12-11", choose } = {}) {
  const doc = createDocument();
  const timers = fakeTimers();
  const window = { Texte: texte, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout };
  const context = vm.createContext({ window, document: doc, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout });
  vm.runInContext(lies("stand-menu-logik.js"), context);
  vm.runInContext(lies("stand-menu.js"), context);
  const chosen = [];
  const menu = window.StandMenu.create({
    el: elOf(doc), document: doc, id: "stand", stages: STAGES, current,
    name: stage => texte.statusName(stage, "stelle-sie"), date: () => date, bestaetigen: realConfirm(context),
    choose: choose || (async (stage, extra) => { chosen.push(JSON.parse(JSON.stringify([stage, extra]))); }),
  });
  doc.body.append(menu.root);
  return { doc, timers, menu, chosen, window };
}

const items = doc => doc.querySelectorAll('[role="menuitemradio"]');
const item = (doc, name) => items(doc).find(node => node.textContent === name);
const menuList = doc => doc.querySelector('[role="menu"]');
const popover = doc => doc.querySelector(".stage-popover");
const buttonCalled = (root, text) => root.querySelectorAll("button").find(node => node.textContent === text);

// ---------- the rules, without DOM ----------

test("the logic knows the closed stages, which stage asks for a date and which needs a second click", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.deepEqual([...SM.CLOSED], ["Absage", "Zusage", "Verworfen", "Zurückgezogen"]);
  assert.equal(SM.isClosed({ status: "Zurückgezogen" }), true);
  assert.equal(SM.isClosed({ status: "Beworben" }), false);
  assert.deepEqual(STAGES.filter(SM.needsDate), ["Gespräch"]);
  assert.deepEqual(STAGES.filter(stage => SM.confirmQuestion(stage)), ["Verworfen", "Zurückgezogen"]);
  assert.equal(SM.confirmQuestion("Zurückgezogen"), "Wirklich zurückziehen? Nochmals klicken");
  assert.equal(SM.confirmQuestion("Verworfen"), "Wirklich verwerfen? Nochmals klicken");
});

test("a change sends only the stage and what it needs: the interview date, a rejection's day", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  const b = { id: "a1", status: "Beworben", notiz: "eigene Notiz", absage_am: "" };
  assert.deepEqual(SM.stageBody(b, "Zurückgezogen", { today: "2026-12-06" }), { id: "a1", status: "Zurückgezogen" });
  assert.deepEqual(SM.stageBody(b, "Gespräch", { date: "2026-12-11", today: "2026-12-06" }),
    { id: "a1", status: "Gespräch", gespraech_am: "2026-12-11" });
  assert.deepEqual(SM.stageBody(b, "Absage", { today: "2026-12-06" }), { id: "a1", status: "Absage", absage_am: "2026-12-06" });
  assert.deepEqual(SM.stageBody({ ...b, absage_am: "2026-12-01" }, "Absage", { today: "2026-12-06" }), { id: "a1", status: "Absage" });
});

test("reopening goes back to where the application was: an interview, sent, or not sent yet", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.equal(SM.reopenStage({ status: "Zurückgezogen", beworben_am: "2026-11-25" }), "Beworben");
  assert.equal(SM.reopenStage({ status: "Absage", beworben_am: "2026-11-25", gespraech_am: "2026-12-01" }), "Gespräch");
  assert.equal(SM.reopenStage({ status: "Verworfen" }), "Bewerben");
});

test("the closed line takes the day of the last change of stage, a rejection's day before G135", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.equal(SM.closedDate({ status: "Zurückgezogen", stand_geaendert_am: "2026-12-06" }), "2026-12-06");
  assert.equal(SM.closedDate({ status: "Absage", absage_am: "2026-12-02" }), "2026-12-02");
  assert.equal(SM.closedDate({ status: "Verworfen" }), "");
});

test("the arrow keys move through the menu and wrap; Home and End go to the ends", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.equal(SM.nextIndex(0, "ArrowDown", 8), 1);
  assert.equal(SM.nextIndex(7, "ArrowDown", 8), 0);
  assert.equal(SM.nextIndex(0, "ArrowUp", 8), 7);
  assert.equal(SM.nextIndex(4, "Home", 8), 0);
  assert.equal(SM.nextIndex(4, "End", 8), 7);
  assert.equal(SM.nextIndex(4, "a", 8), null);
});

test("the menu and the popover open above the pill when there is less room below than they need, else below (#497)", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  const pill = { top: 700, bottom: 732 };
  assert.equal(SM.placement(pill, 300, 768), "above", "36 px below, 696 above");
  assert.equal(SM.placement({ top: 200, bottom: 232 }, 300, 768), "below", "room below");
  assert.equal(SM.placement({ top: 400, bottom: 432 }, 332, 768), "below", "exactly enough below");
  assert.equal(SM.placement({ top: 400, bottom: 432 }, 333, 768), "above", "one pixel short below");
  assert.equal(SM.placement({ top: 100, bottom: 132 }, 700, 768), "below", "short on both sides: the larger room, below");
  assert.equal(SM.placement(pill, 300, 0), "below", "no viewport known: below as before");
});

test("near the bottom of the window the menu and the date popover open above the pill, inside the window (#497)", async () => {
  const { doc, menu, window } = menuFor();
  window.innerHeight = 768;
  menu.button.rect = { top: 700, bottom: 732, height: 32 };
  menuList(doc).rect = { height: 300 };
  popover(doc).rect = { height: 130 };
  menu.button.click();
  assert.equal(menuList(doc).dataset.place, "above");
  assert.equal(doc.activeElement, item(doc, "Beworben"), "the focus goes to the current stage as before");
  press(doc.activeElement, "ArrowDown");
  assert.equal(doc.activeElement, item(doc, "Gespräch"), "the arrows move as before");
  item(doc, "Gespräch").click();
  await settle();
  assert.equal(popover(doc).dataset.place, "above");
  press(doc.activeElement, "Escape");
  menu.button.rect = { top: 100, bottom: 132, height: 32 };
  menu.button.click();
  assert.equal(menuList(doc).dataset.place, "below", "with room below it opens below again");
});

test("above the pill the list and the popover keep the gap of below, with their bottom edge at the pill", () => {
  const css = lies("stand-menu.css");
  const below = css.match(/\.stage-menu__list, \.stage-popover \{[^}]*top: (calc\(100% \+ var\(--space-1\)\))/);
  assert.ok(below, "below: under the pill with a gap");
  const above = css.match(/\.stage-menu__list\[data-place="above"\], \.stage-popover\[data-place="above"\] \{([^}]*)\}/);
  assert.ok(above, "a rule for opening above");
  assert.match(above[1], /top: auto/);
  assert.ok(above[1].includes(`bottom: ${below[1]}`));
});

test("the Job-Room line shows once the application is sent and the person reports to an RAV", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.equal(SM.jobroomShown({ beworben_am: "2026-11-25" }, true), true);
  assert.equal(SM.jobroomShown({ beworben_am: "2026-11-25" }, false), false);
  assert.equal(SM.jobroomShown({ beworben_am: "" }, true), false);
  assert.equal(SM.UNDO_MS, 8000);
});

// ---------- the texts ----------

test("the texts of the menu and the closed card word for word in de, fr and en", async () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.deepEqual(await inAll(() => texte.t("Stand ändern")), tr("Stand ändern", "Modifier le statut", "Change status"));
  assert.deepEqual(await inAll(() => texte.t("Gespräch am")), tr("Gespräch am", "Entretien le", "Interview on"));
  assert.deepEqual(await inAll(() => texte.t("Wieder aufnehmen")), tr("Wieder aufnehmen", "Reprendre", "Reopen"));
});

// UI/UX ruling 6.12.2026 (A): one sentence per closed stage, the stage word in sentence case.
const CLOSED_LINES = {
  Absage: [tr("Abgeschlossen: Absage am 06.12.2026.", "Terminée~: refus le 06.12.2026.", "Closed: rejection on 06.12.2026."),
    tr("Abgeschlossen: Absage.", "Terminée~: refus.", "Closed: rejection.")],
  Zusage: [tr("Abgeschlossen: Zusage am 06.12.2026.", "Terminée~: réponse positive le 06.12.2026.", "Closed: offer on 06.12.2026."),
    tr("Abgeschlossen: Zusage.", "Terminée~: réponse positive.", "Closed: offer.")],
  Verworfen: [tr("Abgeschlossen: verworfen am 06.12.2026.", "Terminée~: écartée le 06.12.2026.", "Closed: discarded on 06.12.2026."),
    tr("Abgeschlossen: verworfen.", "Terminée~: écartée.", "Closed: discarded.")],
  "Zurückgezogen": [tr("Abgeschlossen: zurückgezogen am 06.12.2026.", "Terminée~: retirée le 06.12.2026.", "Closed: withdrawn on 06.12.2026."),
    tr("Abgeschlossen: zurückgezogen.", "Terminée~: retirée.", "Closed: withdrawn.")],
};

for (const [stage, [dated, undated]] of Object.entries(CLOSED_LINES)) {
  test(`the closed line of «${stage}» word for word in de, fr and en, with and without its day`, async () => {
    const SM = require("../seiten/stand-menu-logik.js");
    assert.deepEqual(await inAll(() => SM.closedLine(stage, "06.12.2026")), dated);
    assert.deepEqual(await inAll(() => SM.closedLine(stage, "")), undated);
  });
}

test("the Job-Room line and its buttons word for word in de, fr and en", async () => {
  const SM = require("../seiten/stand-menu-logik.js");
  assert.deepEqual(await inAll(() => SM.jobroomLine("")),
    tr("Job-Room: noch nicht eingetragen", "Job-Room~: pas encore saisie", "Job-Room: not entered yet"));
  assert.deepEqual(await inAll(() => SM.jobroomLine("06.12.2026")),
    tr("Job-Room: eingetragen am 06.12.2026", "Job-Room~: saisie le 06.12.2026", "Job-Room: entered on 06.12.2026"));
  // A set of its own: the catalog's plain «Eintragen» adds a word elsewhere («Ajouter», «Add»).
  for (const satz of ["stelle-sie", "stelle-du"]) {
    assert.deepEqual(await inAll(() => texte.text("bewerbung.jobroom-eintragen", satz)), tr("Eintragen", "Saisir", "Enter"));
  }
  assert.deepEqual(await inAll(() => texte.t("Rückgängig")), tr("Rückgängig", "Annuler", "Undo"));
});

test("French builds its no-break spaces in code: the catalog holds no raw one and no U+2011", () => {
  const catalog = fs.readFileSync(path.join(CATALOG, "bewerbung_skript.json"), "utf8");
  assert.equal(catalog.includes(NBSP), false);
  assert.equal(catalog.includes(NO_BREAK_HYPHEN), false);
  assert.match(catalog, /"Job-Room: noch nicht eingetragen": \{"fr": "Job-Room\\u00a0: pas encore saisie"/);
});

// ---------- the component ----------

test("the pill is a menu button: it names the stage, says what it does and lists every stage with the current marked", async () => {
  const { doc, menu } = menuFor();
  const pill = doc.querySelector('[aria-haspopup="menu"]');
  assert.equal(pill, menu.button);
  assert.equal(pill.tagName, "BUTTON");
  assert.equal(pill.getAttribute("aria-expanded"), "false");
  assert.equal(pill.dataset.status, "Beworben");
  assert.equal(pill.querySelector(".stage-menu__caret").getAttribute("aria-hidden"), "true");
  assert.match(pill.textContent, /^Beworben ?Stand ändern$/);
  assert.equal(menuList(doc).hidden, true);
  assert.equal(menuList(doc).getAttribute("aria-label"), "Stand ändern");
  assert.equal(pill.getAttribute("aria-controls"), menuList(doc).id);
  assert.deepEqual(items(doc).map(node => node.textContent), STAGES);
  assert.deepEqual(items(doc).map(node => node.getAttribute("aria-checked")), STAGES.map(stage => String(stage === "Beworben")));
  pill.click();
  assert.equal(menuList(doc).hidden, false);
  assert.equal(pill.getAttribute("aria-expanded"), "true");
  assert.equal(doc.activeElement, item(doc, "Beworben"), "the focus goes to the current stage");
});

test("the caret is a 14 px chevron-down with a 2 px stroke, 4 px after the label; the whole pill is the button, 32 px high", () => {
  const { menu } = menuFor();
  const caret = menu.button.querySelector(".stage-menu__caret");
  assert.equal(caret.tagName.toLowerCase(), "svg");
  assert.deepEqual(["width", "height", "viewBox", "fill", "stroke", "stroke-width"].map(name => caret.getAttribute(name)),
    ["14", "14", "0 0 14 14", "none", "currentColor", "2"]);
  assert.match(caret.querySelector("path").getAttribute("d"), /^M3\.5 5\.25 ?L?7 8\.75 ?[Ll]/, "a chevron pointing down");
  assert.equal(menu.root.querySelectorAll("button")[0], menu.button, "the pill itself is the button");
  const css = lies("stand-menu.css");
  const badgeGap = Number(lies("stil.css").match(/\.marke-status \{[^}]*?gap: (\d+)px/)[1]);
  const caretRule = css.match(/\.stage-menu__caret \{([^}]*)\}/)[1];
  assert.match(caretRule, /width: 14px; height: 14px/);
  assert.equal(badgeGap + Number(caretRule.match(/margin-inline-start: (-?\d+)px/)[1]), 4, "4 px between label and caret");
  assert.match(css, /\.stage-menu__button \{[^}]*min-height: 32px/);
});

test("«Rückgängig» keeps the stage, its dates and the day of the change from before, and offers itself only for a change", () => {
  const SM = require("../seiten/stand-menu-logik.js");
  const before = { id: "a1", status: "Beworben", beworben_am: "2026-11-25", stand_geaendert_am: "2026-11-25", notiz: "x" };
  const after = { ...before, status: "Absage", absage_am: "2026-12-06", stand_geaendert_am: "2026-12-06" };
  assert.deepEqual(SM.stageSnapshot(before), { status: "Beworben", gespraech_am: "", absage_am: "", gespraech_offen_am: "",
    stand_geaendert_am: "2026-11-25" });
  assert.deepEqual(SM.undoBody(before, after), { id: "a1", vorher: SM.stageSnapshot(before), nachher: SM.stageSnapshot(after) });
  assert.equal(SM.stageChanged(before, after), true);
  assert.equal(SM.stageChanged(before, { ...before, notiz: "y" }), false, "another field is no change of stage");
  assert.equal(SM.UNDO_ROUTE, "/api/bewerbung/stand/rueckgaengig");
});

test("choosing a stage hands it over and closes the menu; the current one closes it without a change", async () => {
  const { doc, menu, chosen } = menuFor();
  menu.button.click();
  item(doc, "Beworben").click();
  await settle();
  assert.deepEqual(chosen, []);
  assert.equal(menuList(doc).hidden, true);
  menu.button.click();
  item(doc, "Absage").click();
  await settle();
  assert.deepEqual(chosen, [["Absage", {}]]);
  assert.equal(menuList(doc).hidden, true);
  assert.equal(doc.activeElement, menu.button, "after a change the focus is back on the pill");
});

test("«Gespräch» asks for the date in a small popover with a date field and «Speichern»", async () => {
  const { doc, menu, chosen } = menuFor({ date: "2026-12-11" });
  menu.button.click();
  item(doc, "Gespräch").click();
  await settle();
  assert.deepEqual(chosen, [], "nothing is saved before the date");
  const box = popover(doc);
  assert.equal(box.hidden, false);
  assert.equal(menuList(doc).hidden, true);
  const field = box.querySelector('input[type="date"]');
  assert.equal(field.value, "2026-12-11");
  assert.equal(box.querySelector("label").textContent, "Gespräch am");
  assert.equal(box.querySelector("label").getAttribute("for"), field.id);
  assert.equal(doc.activeElement, field);
  field.value = "2026-12-15";
  buttonCalled(box, "Speichern").click();
  await settle();
  assert.deepEqual(chosen, [["Gespräch", { gespraech_am: "2026-12-15" }]]);
  assert.equal(box.hidden, true);
  assert.equal(doc.activeElement, menu.button);
});

test("the popover without a date saves nothing and keeps the focus in the field; Esc closes it", async () => {
  const { doc, menu, chosen } = menuFor({ date: "" });
  menu.openDate(menu.button);
  const box = popover(doc);
  const field = box.querySelector('input[type="date"]');
  buttonCalled(box, "Speichern").click();
  await settle();
  assert.deepEqual(chosen, []);
  assert.equal(box.hidden, false);
  assert.equal(doc.activeElement, field);
  press(field, "Escape");
  assert.equal(box.hidden, true);
  assert.equal(doc.activeElement, menu.button, "Esc returns the focus to what opened it");
});

test("the popover opened from another button returns the focus there on Esc", () => {
  const { doc, menu } = menuFor();
  const opener = elOf(doc)("button", { type: "button" }, "Gespräch");
  doc.body.append(opener);
  menu.openDate(opener);
  press(popover(doc).querySelector('input[type="date"]'), "Escape");
  assert.equal(doc.activeElement, opener);
});

for (const [stage, question] of [["Zurückgezogen", "Wirklich zurückziehen? Nochmals klicken"], ["Verworfen", "Wirklich verwerfen? Nochmals klicken"]]) {
  test(`«${stage}» needs two clicks with the existing pattern («${question}»)`, async () => {
    const { doc, menu, chosen, timers } = menuFor();
    menu.button.click();
    item(doc, stage).click();
    await settle();
    assert.deepEqual(chosen, []);
    assert.equal(item(doc, question) !== undefined, true, "the item asks");
    assert.equal(menuList(doc).hidden, false, "the menu stays open for the second click");
    timers.advance(4000);
    assert.equal(item(doc, stage) !== undefined, true, "after four seconds it says the stage again");
    item(doc, stage).click();
    item(doc, question).click();
    await settle();
    assert.deepEqual(chosen, [[stage, {}]]);
  });
}

test("the keyboard: arrows move, Home and End jump, Esc closes and returns the focus to the pill", () => {
  const { doc, menu } = menuFor();
  menu.button.click();
  const list = menuList(doc);
  assert.equal(doc.activeElement.textContent, "Beworben");
  assert.equal(press(doc.activeElement, "ArrowDown").defaultPrevented, true);
  assert.equal(doc.activeElement.textContent, "Gespräch");
  press(doc.activeElement, "ArrowUp");
  press(doc.activeElement, "ArrowUp");
  assert.equal(doc.activeElement.textContent, "Bewerben");
  press(doc.activeElement, "End");
  assert.equal(doc.activeElement.textContent, "Zurückgezogen");
  press(doc.activeElement, "ArrowDown");
  assert.equal(doc.activeElement.textContent, "Gemerkt", "it wraps");
  press(doc.activeElement, "Home");
  assert.equal(doc.activeElement.textContent, "Gemerkt");
  press(doc.activeElement, "Escape");
  assert.equal(list.hidden, true);
  assert.equal(menu.button.getAttribute("aria-expanded"), "false");
  assert.equal(doc.activeElement, menu.button);
});

test("ArrowDown and ArrowUp on the closed pill open the menu; Tab and a click elsewhere close it", () => {
  const { doc, menu } = menuFor();
  press(menu.button, "ArrowDown");
  assert.equal(menuList(doc).hidden, false);
  assert.equal(doc.activeElement.textContent, "Beworben");
  press(doc.activeElement, "Tab");
  assert.equal(menuList(doc).hidden, true);
  press(menu.button, "ArrowUp");
  assert.equal(menuList(doc).hidden, false);
  const elsewhere = elOf(doc)("p", {}, "anderswo");
  doc.body.append(elsewhere);
  elsewhere.click();
  assert.equal(menuList(doc).hidden, true);
});

test("only the items are in the menu's own focus order: one tab stop, the pill", () => {
  const { doc } = menuFor();
  assert.deepEqual(items(doc).map(node => node.getAttribute("tabindex")), STAGES.map(() => "-1"));
  assert.equal(items(doc).every(node => node.parentElement.getAttribute("role") === "none"), true);
});

test("update redraws the pill and the mark in place, so the focus stays on it", () => {
  const { doc, menu } = menuFor();
  menu.button.focus();
  menu.update("Zurückgezogen");
  assert.equal(doc.activeElement, menu.button);
  assert.equal(menu.button.dataset.status, "Zurückgezogen");
  assert.match(menu.button.textContent, /^Zurückgezogen/);
  assert.doesNotMatch(menu.button.textContent, /▾/);
  assert.deepEqual(items(doc).filter(node => node.getAttribute("aria-checked") === "true").map(node => node.textContent), ["Zurückgezogen"]);
});

test("in French and English the pill and the menu speak the app language", async () => {
  const words = await inAll(() => {
    const { doc, menu } = menuFor();
    menu.openDate(menu.button);
    return [menuList(doc).getAttribute("aria-label"), popover(doc).querySelector("label").textContent,
      buttonCalled(popover(doc), texte.t("Speichern")).textContent, items(doc).map(node => node.textContent)[3]];
  });
  assert.deepEqual(words.de, ["Stand ändern", "Gespräch am", "Speichern", "Gespräch"]);
  assert.deepEqual(words.fr.slice(0, 3), ["Modifier le statut", "Entretien le", "Enregistrer"]);
  assert.deepEqual(words.en.slice(0, 3), ["Change status", "Interview on", "Save"]);
});

test("a failed change keeps the stage and still returns the focus to the pill", async () => {
  const { doc, menu } = menuFor({ choose: async () => { throw new Error("Server weg"); } });
  menu.button.click();
  item(doc, "Absage").click();
  await settle();
  assert.equal(doc.activeElement, menu.button);
  assert.equal(menu.button.dataset.status, "Beworben");
});
