// «Rückgängig» in the line after a decision on Stellen (#588, G152; UI/UX ruling of 11.12.2026). After «Merken»,
// «Nicht jetzt» or «Passt nicht» the #573 line ends with the text action; it lasts as long as the line, with no timer.
// Success shows the hit back in its tab and week group, chosen, focus on its heading, and the line gets new words a
// moment later. A refused Merken keeps «Bewerbung öffnen» and focuses it; a 409 focuses the line; another error keeps
// «Rückgängig». treffer.js runs on the stand-in DOM of fake_dom.cjs in de, fr and en. Invented hits only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { settle } = require("./fake_dom.cjs");
const { HITS, page } = require("./stellen_page.cjs");
const Texte = require("../seiten/texte.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const UNDO = "/api/suche/entscheid/rueckgaengig";
const NAME = "Data Engineer, Muster Logistik AG";
const LAST_WEEK = "2026-10-21";  // the stand-in app's day is Monday 26.10.2026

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

// The words of the criterion, per language
const WORDS = {
  de: {
    undo: "Rückgängig",
    tabs: { neu: "Neu", archiviert: "Nicht jetzt", verworfen: "Passt nicht" },
    done: (name, tab) => `Rückgängig gemacht: «${name}» steht wieder unter «${tab}».`,
    removed: "Die dafür angelegte Bewerbung ist entfernt.",
    refused: "Die Bewerbung hat sich inzwischen geändert und bleibt darum unter Bewerbungen.",
    tooLate: "Das lässt sich nicht mehr rückgängig machen.",
    lastWeek: "Letzte Woche",
  },
  fr: {
    undo: "Annuler",
    tabs: { neu: "Nouvelles", archiviert: "Pas maintenant", verworfen: "Ne convient pas" },
    done: (name, tab) => `Annulé\u00a0: «\u00a0${name}\u00a0» figure à nouveau sous «\u00a0${tab}\u00a0».`,
    removed: "La candidature créée pour cette offre est retirée.",
    refused: "La candidature a changé entre-temps et reste donc sous Candidatures.",
    tooLate: "Il n'est plus possible d'annuler cela.",
    lastWeek: "La semaine dernière",
  },
  en: {
    undo: "Undo",
    tabs: { neu: "New", archiviert: "Not now", verworfen: "Does not fit" },
    done: (name, tab) => `Undone: “${name}” is back under “${tab}”.`,
    removed: "The application created for it has been removed.",
    refused: "The application has changed in the meantime, so it stays under Applications.",
    tooLate: "This can no longer be undone.",
    lastWeek: "Last week",
  },
};
const LANGUAGES = Object.keys(WORDS);
const DECISIONS = { "Merken": "uebernommen", "Nicht jetzt": "archiviert", "Passt nicht": "verworfen" };

/** The page in `language`; the language goes back to German after the test. */
async function pageIn(t, language, options = {}) {
  Texte.setzeSprache(language, language === "de" ? null : catalogFor(language));
  t.after(() => Texte.setzeSprache());
  return page(options);
}

/** Choose row `index`, then press the detail's button `label` (German, shown in the page's language). */
async function decide(shown, index, label) {
  shown.rows()[index].click();
  await settle();
  const button = shown.decisionButton(Texte.t(label));
  assert.ok(button, `the detail has «${label}»`);
  button.focus();
  button.click();
  await settle();
  await shown.wordsCome();
}

const line = shown => shown.document.querySelector(".search__decision-line");
const undoButton = shown => line(shown)?.querySelector("[data-entscheid-rueckgaengig]") || null;
const undoSent = shown => shown.sent.filter(([pfad]) => pfad === UNDO);

async function pressUndo(shown) {
  const button = undoButton(shown);
  assert.ok(button, "the line has «Rückgängig»");
  button.focus();
  button.click();
  await settle();
  return button;
}

/** The heading of the week group the chosen row stands under. */
function groupOfChosen(shown) {
  const rows = shown.document.getElementById("liste").children;
  const at = rows.indexOf(shown.selected());
  return rows.slice(0, at).filter(child => typeof child === "object" && child.tagName === "H2").at(-1)?.textContent;
}

for (const language of LANGUAGES) {
  const words = WORDS[language];

  for (const [label, target] of Object.entries(DECISIONS)) {
    test(`${language}: «${label}» offers «${words.undo}», and it brings the hit back under «${words.tabs.neu}»`, async t => {
      const shown = await pageIn(t, language);
      await decide(shown, 1, label);
      const button = undoButton(shown);
      assert.equal(button?.tagName, "BUTTON", "a button");
      assert.equal(button.className, "link text-action", "a text action, button.link, set a gap apart (text_action_gap_layout)");
      if (label === "Merken") assert.equal(line(shown).querySelector("a")?.className, "text-action", "so is «Bewerbung öffnen»");
      assert.equal(button.textContent, words.undo);
      const last = line(shown).children.at(-1);
      assert.ok(last === button, "the last thing in the line, after its words and after «Bewerbung öffnen»");
      assert.equal(shown.storedHit("muster-b").zustand, target);

      await pressUndo(shown);

      assert.equal(undoSent(shown).length, 1);
      assert.deepEqual(shown.storedHit("muster-b"), HITS[1], "the hit as it was");
      assert.equal(shown.selected()?.querySelector(".hit__title").textContent, "Data Engineer", "the restored hit is chosen");
      assert.ok(shown.document.activeElement === shown.detailTitle(), "focus is on its heading");
      assert.equal(line(shown)?.textContent, "", "the line stands empty first");
      await shown.wordsCome();
      const expected = words.done(NAME, words.tabs.neu) + (target === "uebernommen" ? ` ${words.removed}` : "");
      assert.equal(line(shown).textContent, expected);
      assert.equal(undoButton(shown), null, "«Rückgängig» went away");
      assert.ok(shown.document.activeElement === shown.detailTitle(), "focus stays on the heading");
    });
  }

  test(`${language}: undoing «Passt nicht» under «Nicht jetzt» puts the hit back under «${words.lastWeek}»`, async t => {
    const archived = HITS.map(hit => ({ ...hit, zustand: "archiviert", entschieden_am: LAST_WEEK }));
    const shown = await pageIn(t, language, { hits: archived });
    shown.location.hash = "#nicht-jetzt";
    await shown.hashChanged();
    const index = shown.rows().findIndex(row => row.querySelector(".hit__title").textContent === "Data Engineer");
    await decide(shown, index, "Passt nicht");
    await pressUndo(shown);
    assert.deepEqual(shown.storedHit("muster-b"), archived[1], "state and day of the decision as before");
    assert.equal(groupOfChosen(shown), words.lastWeek, "back in its week group");
    await shown.wordsCome();
    assert.equal(line(shown).textContent, words.done(NAME, words.tabs.archiviert));
  });

  test(`${language}: a refused Merken keeps «Bewerbung öffnen» and focuses it`, async t => {
    const shown = await pageIn(t, language);
    await decide(shown, 1, "Merken");
    shown.undoAnswers("changed");
    await pressUndo(shown);
    const link = line(shown).querySelector("a");
    assert.equal(link?.getAttribute("href"), "/bewerbung?id=b-muster-b", "«Bewerbung öffnen» stays");
    assert.equal(line(shown).textContent, `${words.refused} ${link.textContent}`);
    assert.equal(line(shown).getAttribute("role"), "status");
    assert.equal(undoButton(shown), null, "«Rückgängig» went away");
    assert.ok(shown.document.activeElement === link, "focus is on «Bewerbung öffnen»");
  });

  test(`${language}: a hit changed meanwhile (409) says it can no longer be undone and focuses the line`, async t => {
    const shown = await pageIn(t, language);
    await decide(shown, 1, "Nicht jetzt");
    shown.undoAnswers(shown.failure(409, words.tooLate));
    await pressUndo(shown);
    assert.equal(line(shown).textContent, words.tooLate);
    assert.equal(undoButton(shown), null, "«Rückgängig» went away");
    assert.equal(line(shown).getAttribute("tabindex"), "-1");
    assert.ok(shown.document.activeElement === line(shown), "focus is on the line");
  });

  test(`${language}: a 409 after Merken keeps «Bewerbung öffnen» and focuses it`, async t => {
    const shown = await pageIn(t, language);
    await decide(shown, 1, "Merken");
    shown.undoAnswers(shown.failure(409, words.tooLate));
    await pressUndo(shown);
    const link = line(shown).querySelector("a");
    assert.equal(link?.getAttribute("href"), "/bewerbung?id=b-muster-b", "«Bewerbung öffnen» stays");
    assert.equal(line(shown).textContent, `${words.tooLate} ${link.textContent}`);
    assert.equal(undoButton(shown), null, "«Rückgängig» went away");
    assert.ok(shown.document.activeElement === link, "focus is on «Bewerbung öffnen»");
  });

  test(`${language}: another error keeps «${words.undo}» with the focus, to try again`, async t => {
    const shown = await pageIn(t, language);
    await decide(shown, 1, "Passt nicht");
    shown.undoAnswers(shown.failure(500, "Die App antwortet nicht."));
    const button = await pressUndo(shown);
    assert.ok(undoButton(shown) === button, "«Rückgängig» stays");
    assert.equal(button.getAttribute("aria-disabled"), null, "and can be pressed again");
    assert.ok(shown.document.activeElement === button, "focus stays on it");
    assert.ok(shown.said.some(entry => entry.element.id === "status" && entry.text === "Die App antwortet nicht." && entry.stufe === "fehler"),
      "the app's usual error sentence");
    shown.undoAnswers("restore");
    await pressUndo(shown);
    assert.equal(shown.storedHit("muster-b").zustand, "neu", "the second try works");
  });
}

test("while the route runs «Rückgängig» waits aria-disabled, keeps focus, and a second click does nothing", async t => {
  const shown = await pageIn(t, "de", { hold: true });
  shown.rows()[1].click();
  await settle();
  shown.decisionButton("Nicht jetzt").click();
  await settle();
  await shown.release();
  await shown.wordsCome();
  const button = undoButton(shown);
  button.focus();
  button.click();
  await settle();
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.disabled, false, "disabled would drop focus to the body");
  assert.ok(shown.document.activeElement === button);
  button.click();
  await settle();
  assert.equal(undoSent(shown).length, 1, "the second click sends nothing");
  await shown.release();
  await shown.wordsCome();
  assert.equal(shown.storedHit("muster-b").zustand, "neu");
});

test("«Zurückholen» to «Neu» offers no «Rückgängig»", async t => {
  const shown = await pageIn(t, "de", { hits: HITS.map(hit => ({ ...hit, zustand: "archiviert", entschieden_am: LAST_WEEK })) });
  shown.location.hash = "#nicht-jetzt";
  await shown.hashChanged();
  await decide(shown, 0, "Zurückholen");
  assert.ok(line(shown)?.textContent, "the line has its words");
  assert.equal(undoButton(shown), null);
});

test("no «Rückgängig» after the next render: it goes with the line, and no timer takes it earlier", async t => {
  const shown = await pageIn(t, "de");
  await decide(shown, 1, "Nicht jetzt");
  const button = undoButton(shown);
  assert.ok(button, "offered after the decision");
  await shown.wordsCome();
  assert.ok(button.isConnected, "still there after every waiting timer ran");
  await shown.hashChanged();
  assert.ok(!button.isConnected, "gone with the next render");
  assert.equal(undoButton(shown), null);
});
