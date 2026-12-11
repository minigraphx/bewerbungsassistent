// «Fragen an die KI» opened directly while the feature is off (G134, #599): the sidebar has no link (#598), and the
// page shows the line with its way to the settings, in place of the form and the line on setting up the AI, and asks
// nothing more. fragen.js runs on the stand-in DOM of fake_dom.cjs. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runPage } = require("./ki_aus_page.cjs");
const { aiState, inLanguage, LINK, spotText, pageText, LANGUAGES, SETS } = require("./ki_aus_cases.cjs");

const STAND = { eingerichtet: true, erlaubt: true, hinweis: "", uebrig: 3, grenze: 20 };
const open = (ki, satz = "stelle-sie") => runPage(["fragen.js"], { ki, satz, routes: { "/api/fragen/stand": STAND } });

test("with the feature on, the page asks for its state and shows the form without a line", async () => {
  const page = await open(aiState("an"));
  assert.ok(page.asked.includes("/api/fragen/stand"));
  assert.equal(page.$("fragen-an").hidden, false);
  assert.equal(page.$("ki-aus-fragen").hidden, true);
  assert.equal(page.$("ki-aus-seite").hidden, true);
});

for (const language of LANGUAGES) {
  for (const satz of SETS) {
    test(`with «Fragen an die KI» off the page shows its line and no form (${language}, ${satz})`, () =>
      inLanguage(language, async () => {
        const page = await open(aiState("benutzerdefiniert", ["fragen"]), satz);
        const line = page.$("ki-aus-fragen").querySelector("p.ki-aus--spot");
        assert.equal(page.$("ki-aus-fragen").hidden, false);
        assert.equal(line.textContent, `${spotText(language, "fragen")} ${LINK[language]}`);
        assert.equal(line.getAttribute("role"), null);
        assert.equal(line.querySelector("a").getAttribute("href"), "/einstellungen#ki-funktion-fragen");
        assert.equal(page.$("fragen-an").hidden, true, "no form, so no «Senden»");
        assert.equal(page.$("fragen-aus").hidden, true, "no line on setting up the AI");
        assert.deepEqual(page.asked, ["/api/ki/status"], "nothing asked beyond the state of the AI");
        assert.deepEqual(page.sent, []);
        assert.equal(page.$("ki-aus-seite").hidden, true);
      }));

    test(`under «Aus» the page has the one page line and no spot line (${language}, ${satz})`, () =>
      inLanguage(language, async () => {
        const page = await open(aiState("aus"), satz);
        const top = page.$("ki-aus-seite");
        assert.equal(top.hidden, false);
        assert.equal(top.textContent, `${pageText(language, ["fragen"])} ${LINK[language]}`);
        assert.equal(top.querySelector("a").getAttribute("href"), "/einstellungen#ki-verwenden");
        assert.equal(page.$("ki-aus-fragen").hidden, true);
        assert.equal(page.$("fragen-an").hidden, true);
        assert.equal(page.$("fragen-aus").hidden, true);
        assert.deepEqual(page.asked, ["/api/ki/status"]);
        assert.deepEqual(page.sent, []);
      }));
  }
}
