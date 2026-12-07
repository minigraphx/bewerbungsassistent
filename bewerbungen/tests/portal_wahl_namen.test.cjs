// Suche einstellen › Portale names a portal as the app does (#524, 0.4.0 design review S3): «Job-Room», not the stored
// key «job-room», which the boxes still send back. portal-wahl.js in a small stand-in page. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const CODE = fs.readFileSync(path.join(__dirname, "..", "seiten", "portal-wahl.js"), "utf8");

function element(tag, attrs = {}, children = []) {
  const handlers = {};
  return { tag, attrs, children, checked: false, textContent: "",
    addEventListener(type, handler) { handlers[type] = handler; }, fire(type) { return handlers[type](); },
    replaceChildren(...items) { this.children = items; } };
}

const textOf = node => (node && typeof node === "object"
  ? (node.children || []).flat().map(textOf).join("") || node.textContent || "" : String(node ?? ""));
const nodes = node => (node && typeof node === "object" ? [node, ...(node.children || []).flat().flatMap(nodes)] : []);

function shown(wahl) {
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, element("div")); return elements.get(id); };
  const sent = [];
  const window = {
    App: { senden: async (pfad, daten) => { sent.push(daten); }, el: (tag, attrs, ...children) => element(tag, attrs || {}, children),
      status() {}, fragenLink: (anker, text) => element("a", {}, [text]), textsatz: async () => "stelle-sie" },
    Texte: { t: text => text, text: () => "" },
  };
  vm.runInNewContext(CODE, { window, document: { getElementById: $ } });
  window.PortalWahl.zeige(wahl, () => {});
  return { list: $("portale-liste"), sent };
}

const WAHL = [
  { name: "job-room", anzeige: "Job-Room", hinweis: "Stellen der RAV, alle Berufe", an: true },
  { name: "jobs.ch", anzeige: "jobs.ch", hinweis: "alle Berufe", an: false },
];

test("the boxes name job-room as Job-Room and send the stored key back (#524)", async () => {
  const { list, sent } = shown(WAHL);
  const labels = list.children.map(textOf);
  assert.match(labels[0], /^ Job-Room \(Stellen der RAV, alle Berufe\)/);
  assert.doesNotMatch(labels[0], /job-room/);
  const box = nodes(list.children[0]).find(node => node.tag === "input");
  box.checked = false;
  await box.fire("change");
  // through JSON, as the app gets it: the page's arrays come from another realm
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ portale_aus: ["job-room", "jobs.ch"] }]);
});

test("a portal without a name of its own from an older app keeps its key (#524)", () => {
  const { list } = shown([{ name: "jobscout24", hinweis: "alle Berufe", an: true }]);
  assert.match(textOf(list.children[0]), /^ jobscout24 \(alle Berufe\)/);
});
