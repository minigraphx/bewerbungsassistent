// Stellen without a switched-off AI feature (G134, #599): under «Benutzerdefiniert» with «Stellen bewerten» off the
// detail's «Einschätzung der KI» says so in place of «Bewerten», stored grades stay, and the box «Alle prüfen» and the
// hint on search terms are gone; under «Aus» one line near the top names the page's features. treffer.js runs on the
// stand-in DOM of stellen_page.cjs. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { settle } = require("./fake_dom.cjs");
const { HITS, page } = require("./stellen_page.cjs");
const { aiState, inLanguage, LINK, spotText, pageText, LANGUAGES, SETS } = require("./ki_aus_cases.cjs");

const RATED = { ...HITS[0], bewertung: { note: 4.5, zusammenfassung: "Passt gut zum Profil.", passt: ["SQL"], haken: [] } };
const UNRATED = HITS[1];
const ESTIMATE = "/api/suche/alle-pruefen";
const RATE_LABELS = new Set(["Bewerten", "Neu bewerten", "Évaluer", "Évaluer à nouveau", "Rate", "Rate again"]);

async function open(state, { hit = UNRATED, satz = "stelle-sie", art = "stelle" } = {}) {
  const shown = await page({ ki: state, hits: [RATED, UNRATED], satz, art });
  shown.rows().find(row => row.textContent.includes(hit.stelle)).click();
  await settle();
  const detail = shown.document.getElementById("detail");
  return {
    shown, detail,
    rateButtons: () => detail.querySelectorAll("button").filter(button => RATE_LABELS.has(button.textContent)),
    spot: () => detail.querySelector("p.ki-aus--spot"),
    pageLine: () => shown.document.getElementById("ki-aus-seite"),
  };
}

test("with every feature on, Stellen shows «Bewerten», asks for the estimate and the hint, and has no line", async () => {
  const view = await open(aiState("an"));
  assert.equal(view.rateButtons().length, 1, "«Bewerten» for the hit without a grade");
  assert.ok(view.shown.asked.includes(ESTIMATE), "the estimate of «Alle prüfen» is asked for");
  assert.equal(view.shown.termHints.length, 1, "the hint on search terms is asked for");
  assert.equal(view.spot(), null);
  assert.equal(view.pageLine().hidden, true);
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    test(`with «Stellen bewerten» off, the detail says so in place of «Bewerten» (${language}, ${satz})`, () =>
      inLanguage(language, async () => {
        const view = await open(aiState("benutzerdefiniert", ["bewerten"]), { satz });
        assert.equal(view.rateButtons().length, 0, "no «Bewerten»");
        const line = view.spot();
        assert.ok(line, "the line is in the detail");
        assert.equal(line.getAttribute("role"), null, "a quiet hint, not a status");
        assert.ok(line.classList.contains("field__hint"));
        const link = line.querySelector("a");
        assert.equal(line.textContent, `${spotText(language, "bewerten")} ${LINK[language]}`);
        assert.equal(link.textContent, LINK[language]);
        assert.equal(link.getAttribute("href"), "/einstellungen#ki-funktion-bewerten");
        assert.ok(!view.shown.asked.includes(ESTIMATE), "no estimate is asked for");
        assert.equal(view.shown.document.getElementById("offen-box").hidden, true, "no box «Alle prüfen»");
        assert.equal(view.shown.sent.length, 0, "nothing sent");
        assert.equal(view.pageLine().hidden, true, "no page line under «Benutzerdefiniert»");
      }));
  }
}

test("with «Stellen bewerten» off, a stored grade stays visible without «Neu bewerten»", async () => {
  const view = await open(aiState("benutzerdefiniert", ["bewerten"]), { hit: RATED });
  assert.match(view.detail.textContent, /Passt gut zum Profil\./);
  assert.equal(view.rateButtons().length, 0);
  assert.ok(view.spot(), "the line stands at the spot of «Neu bewerten»");
});

test("with «Suche verbessern» off, the hint on search terms goes without a line, «Bewerten» stays", async () => {
  const view = await open(aiState("benutzerdefiniert", ["suche"]));
  assert.equal(view.shown.termHints.length, 0, "the hint is not asked for");
  assert.equal(view.shown.document.getElementById("begriff-hinweis").hidden, true);
  assert.equal(view.rateButtons().length, 1);
  assert.equal(view.spot(), null);
  assert.equal(view.pageLine().hidden, true);
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    test(`under «Aus» Stellen has one line at the top and no spot shows anything (${language}, ${satz})`, () =>
      inLanguage(language, async () => {
        const view = await open(aiState("aus"), { satz });
        const top = view.pageLine();
        assert.equal(top.hidden, false);
        const link = top.querySelector("a");
        assert.equal(top.textContent, `${pageText(language, ["bewerten", "suche"])} ${LINK[language]}`);
        assert.equal(link.getAttribute("href"), "/einstellungen#ki-verwenden");
        assert.equal(view.spot(), null, "no line in the detail");
        assert.equal(view.rateButtons().length, 0, "no «Bewerten»");
        assert.ok(!view.shown.asked.includes(ESTIMATE), "no estimate");
        assert.equal(view.shown.termHints.length, 0, "no hint on search terms");
        assert.equal(view.shown.sent.length, 0);
      }));
  }
}

test("under «Aus» an apprenticeship search names only rating, for it has no search terms to check", async () => {
  const view = await open(aiState("aus"), { art: "lehrstelle", satz: "lehrstelle-du" });
  assert.equal(view.pageLine().textContent, `${pageText("de", ["bewerten"])} ${LINK.de}`);
});
