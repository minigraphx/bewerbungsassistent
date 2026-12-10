// Meine Angaben says when details also exist in French (#564): with a French text in cv.yaml, the state of the page
// says so (`franzoesisch`), and one quiet line at the top of every step says that the page does not show the French
// yet and that it stays as it is. It speaks in the text set of the setup and the app language; without French, after
// a take-over that left none, and in the file for sharing it is absent. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { findAll } = require("./fake_dom.cjs");
const { fr } = require("./catalog_for.cjs");
const { openPage, settle } = require("./open_page.cjs");

const CHOICE = { track: "job", anrede: "sie", rav: true, gewaehlt: true };
const RESULT = { geschrieben: ["cv.yaml"], unvollstaendig: false, behalten: [], unveraendert: [], nicht_ersetzt: [], hinweis: "" };
const SIE = "Einige Angaben gibt es auch auf Französisch. Die App zeigt sie hier noch nicht; ändern Sie den deutschen Text, bleibt der französische, wie er ist.";
const DU = "Einige Angaben gibt es auch auf Französisch. Die App zeigt sie hier noch nicht; änderst du den deutschen Text, bleibt der französische, wie er ist.";
const FR_SIE = fr("Certaines informations existent aussi en français. L'app ne les affiche pas encore ici~; si vous modifiez le texte allemand, le texte français reste tel quel.");
const FR_DU = fr("Certaines informations existent aussi en français. L'app ne les affiche pas encore ici~; si tu modifies le texte allemand, le texte français reste tel quel.");
const EN = "Some of your details also exist in French. The app does not show them here yet; if you change the German text, the French stays as it is.";

/** The stand-in for the app; each overview() answers the next of `french`, the last one stays. */
function backend({ french = [true], wahl = CHOICE } = {}) {
  let asked = 0;
  return () => ({
    overview: async () => {
      const now = french[Math.min(asked, french.length - 1)];
      asked += 1;
      return { wahl, stand: null, lebenslauf: null, grundlagen: null, unterlagen: [], vorhanden: [], tags: [], franzoesisch: now };
    },
    keep: async () => ({}),
    discard: async () => ({}),
    estimatePrefill: async () => ({ anzahl: 0, kosten: 0, dauer_minuten: 0, waehrung: "USD", guthaben: null, danach: null, nicht_gelesen: [], gekuerzt: [] }),
    takeOver: async () => RESULT,
  });
}

/** The note as shown: its text, or null when it is absent or hidden. */
const note = (main) => {
  const found = findAll(main, (n) => n.id === "french-note")[0];
  return found && !found.hidden ? found.textContent : null;
};

test("with a French text in cv.yaml every step says so at the top, before the step", async () => {
  const opened = await openPage({ backend: backend() });
  for (const step of [0, 1, 2, 6]) {
    const main = opened.at(step);
    assert.equal(note(main), SIE, `step ${step}`);
    const first = main.children[0];
    assert.equal(first.id, "french-note", `step ${step}: the line comes first`);
    assert.equal(first.tagName, "p");
    assert.equal(first.className, "hint", "the page's quiet help text, no new style");
    assert.equal(first.getAttribute("tabindex"), null, "text, not a control");
    assert.equal(first.getAttribute("role"), null, "not announced as a status or an alert");
  }
});

test("without a French text the line is absent", async () => {
  const opened = await openPage({ backend: backend({ french: [false] }) });
  for (const step of [0, 2]) assert.equal(note(opened.at(step)), null);
});

test("the line follows the text set of the setup", async () => {
  const du = { ...CHOICE, anrede: "du" };
  const apprenticeship = { ...CHOICE, track: "apprenticeship", anrede: "du" };
  assert.equal(note((await openPage({ backend: backend({ wahl: du }) })).main), DU);
  assert.equal(note((await openPage({ backend: backend({ wahl: apprenticeship }) })).main), DU);
  assert.equal(note((await openPage({ backend: backend({ wahl: null }) })).main), SIE);
});

test("the line speaks the app language", async () => {
  assert.equal(note((await openPage({ language: "fr", backend: backend() })).main), FR_SIE);
  assert.equal(note((await openPage({ language: "fr", backend: backend({ wahl: { ...CHOICE, anrede: "du" } }) })).main), FR_DU);
  assert.equal(note((await openPage({ language: "en", backend: backend({ wahl: { ...CHOICE, anrede: "du" } }) })).main), EN);
});

test("a take-over that leaves no French takes the line away without opening the page again", async () => {
  const opened = await openPage({ backend: backend({ french: [true, false] }) });
  const main = opened.at(6);
  assert.equal(note(main), SIE);

  await opened.eval("takeOver(null)");
  await settle();

  assert.equal(note(main), null, "gone on the step shown");
  assert.ok(findAll(main, (n) => n.id === "take-over-done")[0].textContent.includes("übernommen"), "the result stays");
  assert.equal(note(opened.at(2)), null, "and on the next step");
});

test("a take-over that keeps French keeps the line", async () => {
  const opened = await openPage({ backend: backend({ french: [true, true] }) });
  const main = opened.at(6);
  await opened.eval("takeOver(null)");
  await settle();
  assert.equal(note(main), SIE);
});

test("the file for sharing has no line", async () => {
  const opened = await openPage();
  assert.equal(note(opened.main), null);
});

test("the line keeps the gap of a step's own note to what follows, in the same rule (UI/UX)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "style.css"), "utf8");
  const rule = css.split("}").map((r) => r.trim()).find((r) => r.startsWith(".group > .hint"));
  assert.match(rule, /^\.group > \.hint, #french-note \{ margin-bottom: 16px;$/);
});
