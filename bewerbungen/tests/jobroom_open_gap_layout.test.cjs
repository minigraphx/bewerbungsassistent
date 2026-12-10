// The Job-Room panel on an application page (#567): «Job-Room öffnen» stands var(--space-3) above the first row of the
// copy list, the panel's other gaps stay var(--space-2). Laid out by a real browser at 1280 and 380 px, with the words of
// de, fr and en, with a copied row and with the RAV row shown or hidden. Rows are built by jobroom-panel.js as the page
// builds them; all data is invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SKIP, measure } = require("./page_layout.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const SPRACHEN = path.join(__dirname, "..", "sprachen");
const SPACE_2_PX = 8;   // --space-2 in stil.css
const SPACE_3_PX = 12;  // --space-3 in stil.css
const SUB_PIXEL = 0.5;
const LANGUAGES = ["de", "fr", "en"];
const WIDTHS = [1280, 380];
const FIELDS = [["Datum", "02.12.2026"], ["Arbeitgeber", "Beispiel Energie AG"], ["Adresse", null], ["Stelle", "Projektleiterin"]];

const catalog = Object.assign({}, ...fs.readdirSync(SPRACHEN).filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(fs.readFileSync(path.join(SPRACHEN, name), "utf8"))));
const say = (german, language) => (language === "de" ? german : catalog[german]?.[language] || german);

/** Builds the panel as bewerbung.js does, shows it, then reports the boxes of its children. */
function script(language, { copied, ravRow }) {
  const words = {
    open: say("Job-Room öffnen", language), copy: say("Kopieren", language), missing: say("fehlt", language),
    state: say("Noch nicht im Job-Room eingetragen.", language), mark: say("Als eingetragen markieren", language),
    rows: FIELDS.map(([name, value]) => [say(name, language), value]),
  };
  return `${fs.readFileSync(path.join(SEITEN, "jobroom-panel.js"), "utf8")}
    const words = ${JSON.stringify(words)};
    const part = document.getElementById("jobroom-teil");
    for (let n = part; n && n !== document.body; n = n.parentElement) n.hidden = false;
    document.getElementById("jobroom-oeffnen").textContent = words.open;
    document.getElementById("jobroom").replaceChildren(...words.rows.map(([name, value], index) => JobroomPanel.row(el,
      { key: "k" + index, name, wert: value ? { text: value, gloss: "" } : null, missing: words.missing, copyLabel: words.copy, onCopy() {} })));
    if (${copied}) document.querySelector("#jobroom .btn").setAttribute("data-copied", "");
    document.getElementById("rav-stand").textContent = ${ravRow} ? words.state : "";
    document.getElementById("rav-umschalten").textContent = words.mark;
    document.getElementById("rav-umschalten").hidden = !${ravRow};
    await document.fonts.ready;
    const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
    const children = [...part.children].filter((child) => getComputedStyle(child).display !== "none" && child.getBoundingClientRect().height > 0);
    report({
      children: children.map((child) => ({ id: child.id || child.querySelector("[id]")?.id || child.tagName, ...box(child) })),
      open: box(document.getElementById("jobroom-oeffnen")),
      firstRow: box(document.querySelector("#jobroom .copy-row")),
      firstLabel: box(document.querySelector("#jobroom .copy-row dt")),
    });`;
}

const STATES = [{ copied: false, ravRow: true }, { copied: true, ravRow: true }, { copied: false, ravRow: false }];

for (const language of LANGUAGES) {
  for (const width of WIDTHS) {
    test(`in ${language} at ${width} px «Job-Room öffnen» stands var(--space-3) above the copy list, the rest keeps var(--space-2)`,
      { skip: SKIP }, () => {
        for (const state of STATES) {
          const found = measure("bewerbung.html", width, script(language, state));
          const name = `${JSON.stringify(state)}`;
          const above = Math.min(found.firstRow.top, found.firstLabel.top) - found.open.bottom;
          assert.ok(Math.abs(above - SPACE_3_PX) <= SUB_PIXEL, `${name}: ${above} px between the button and the first row`);
          const ids = found.children.map((child) => child.id);
          const list = ids.indexOf("jobroom");
          assert.ok(list > 0, `${name}: the list stands in the panel (${ids.join(", ")})`);
          found.children.slice(1).forEach((child, index) => {
            const gap = child.top - found.children[index].bottom;
            const wanted = index + 1 === list ? SPACE_3_PX : SPACE_2_PX;
            assert.ok(Math.abs(gap - wanted) <= SUB_PIXEL, `${name}: ${gap} px above ${child.id}, ${wanted} px wanted`);
          });
        }
      });
  }
}
