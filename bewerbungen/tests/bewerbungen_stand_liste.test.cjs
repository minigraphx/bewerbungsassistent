// The stage in each row of Bewerbungen (#497, A2a, G146): bewerbungen.js itself in node:vm, on a stand-in DOM and a
// stand-in app server. The badge of a row is the menu of an application's page (#486); after a change the row stays
// where it is, says under which tab it is now, offers «Rückgängig» for 8 s, and the tab counts follow at once. The
// row leaves only when the view or the sort changes. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, fakeTimers, press, settle, FakeEvent } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const lies = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const STAGES = ["Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen"];
const STAGE_FIELDS = ["status", "gespraech_am", "absage_am", "gespraech_offen_am", "stand_geaendert_am"];
const UNDO_ROUTE = "/api/bewerbung/stand/rueckgaengig";
const TODAY = "2026-12-06";
const NOW = new Date(2026, 11, 6, 10, 0, 0).getTime();
const VIEWS = ["gemerkt", "beworben", "abgeschlossen", "alle"];
// The app's own order of the Beworben tab: the interview to come first
const ORDER = ["a3", "a1", "a2"];
const COLUMNS = ["stelle", "stand", "note", "schritt", "frist", "erfasst", "geaendert"];
// The scripts bewerbungen.html loads that these tests need, in its order; one a branch lacks is left out.
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "heute-logic.js", "bewerbungen-logic.js", "wieder-logik.js",
  "stand-menu-logik.js", "stand-menu.js", "bewerbungen-stand.js", "loeschen-logik.js", "bewerbungen-loeschen.js", "bewerbungen.js"];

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

/** What Meldungen does that the tests read: the text in the line. */
function messages(el) {
  const leere = element => element.replaceChildren();
  const zeige = (element, inhalt, stufe = "") => {
    leere(element);
    const parts = (Array.isArray(inhalt) ? inhalt : [inhalt]).filter(part => part !== null && part !== undefined && part !== "");
    if (!parts.length) return;
    element.dataset.level = stufe;
    element.append(el("span", { class: "status__text" }, ...parts));
  };
  return new Proxy({ zeige, leere }, { get: (known, key) => known[key] || (() => undefined) });
}

const clone = value => JSON.parse(JSON.stringify(value));
const job = (id, status, fields = {}) => ({ id, firma: `Muster ${id} AG`, stelle: `Stelle ${id}`, ort: "Bern", status,
  eingetragen_am: "2026-11-20", ...fields });
const REGISTER = [
  job("a1", "Beworben", { beworben_am: "2026-11-25", stand_geaendert_am: "2026-11-25" }),
  job("a2", "Beworben", { beworben_am: "2026-11-27", stand_geaendert_am: "2026-11-27" }),
  job("a3", "Gespräch", { beworben_am: "2026-11-21", gespraech_am: "2026-12-10", stand_geaendert_am: "2026-12-01" }),
  job("g1", "Gemerkt"),
  job("z1", "Absage", { beworben_am: "2026-11-02", absage_am: "2026-11-20", stand_geaendert_am: "2026-11-20" }),
];

/** The stand-in app server: it keeps the register and answers the routes the page uses. */
function server(entries) {
  const store = { entries: clone(entries) };
  const sent = [];
  const staged = (before, after) => (before.status !== after.status ? { ...after, stand_geaendert_am: TODAY } : after);
  const replace = (id, change) => { store.entries = store.entries.map(b => (b.id === id ? change(b) : b)); };
  const find = id => store.entries.find(b => b.id === id);
  const holen = async route => {
    if (route === "/api/bewerbungen") return clone({ bewerbungen: store.entries, status: STAGES });
    if (route === "/api/bewerben/auswahl") return { bewerbungen: [] };
    if (route === "/api/rav/auswahl") return { sichtbar: false, bewerbungen: [] };
    return {};
  };
  const senden = async (route, body = {}) => {
    sent.push(clone([route, body]));
    if (route === "/api/bewerbung") {
      const { id, ...fields } = body;
      replace(id, b => staged(b, { ...b, ...fields }));
      return clone(find(id));
    }
    if (route === "/api/bewerbungen/stand") {
      for (const id of body.ids) replace(id, b => staged(b, { ...b, status: body.status }));
      return { bewerbungen: clone(body.ids.map(find)) };
    }
    if (route === UNDO_ROUTE) {
      const now = find(body.id);
      if (STAGE_FIELDS.some(field => (now[field] || "") !== body.nachher[field])) {
        throw Object.assign(new Error("Die Bewerbung hat sich inzwischen geändert."), { status: 409 });
      }
      replace(body.id, b => ({ ...Object.fromEntries(Object.entries(b).filter(([field]) => !STAGE_FIELDS.includes(field))),
        ...Object.fromEntries(Object.entries(body.vorher).filter(([, value]) => value)) }));
      return clone(find(body.id));
    }
    return {};
  };
  return { store, sent, holen, senden, find };
}

/** The two-click confirmation exactly as app.js has it. */
function realConfirm(context) {
  const source = lies("app.js");
  const start = source.indexOf("  function bestaetigen(");
  const end = source.indexOf("\n  }\n", start) + 4;
  return vm.runInContext(`(${source.slice(start, end).trim()})`, context);
}

/** The tabs and the column headings as bewerbungen.html has them, so the page finds them by their data attributes. */
function frame(doc, el) {
  const tabs = VIEWS.map(view => el("button", { type: "button", class: "tabs__tab", "data-ansicht": view, "aria-pressed": "false" },
    el("span", {}, view), " ", el("span", { class: "num", "data-zahl": view })));
  doc.getElementById("ansichten").append(...tabs);
  const heads = COLUMNS.map(column => el("th", { "data-spalte": column }, el("button", { type: "button", class: "table__sort" }, column)));
  doc.getElementById("kopf").append(...heads);
  doc.getElementById("alle-kopf");
  doc.getElementById("stand-wahl").append(el("option", { value: "" }, "Anderer Stand …"));
}

// table-cards.js measures a laid-out page (tests/list_width_layout.test.cjs); this page without layout only calls it
const NO_LAYOUT = { update() {}, watch() {} };

/** bewerbungen.js on its page, after it has loaded the register. */
async function page({ entries = REGISTER, language = "de", satz = "stelle-sie", hash = "" } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const timers = fakeTimers();
  const app = server(entries);
  const location = { search: "", hash, href: "http://127.0.0.1:8123/bewerbungen", origin: "http://127.0.0.1:8123" };
  const storage = new Map();
  class FixedDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(NOW); }
    static now() { return NOW; }
  }
  const sandbox = {
    document: doc, location, URLSearchParams, Date: FixedDate, console,
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, addEventListener() {}, scrollTo() {}, scrollY: 0,
    requestAnimationFrame: callback => callback(),
    history: { scrollRestoration: "auto", replaceState: (_state, _title, url) => { location.hash = url; } },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
    TableCards: NO_LAYOUT,
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  frame(doc, el);
  sandbox.Meldungen = messages(el);
  sandbox.Pass = { start() {} };
  sandbox.App = {
    holen: app.holen, senden: app.senden, el, beobachten() {}, textsatz: async () => satz, bestaetigen: realConfirm(context),
    datum: iso => (iso ? iso.split("-").reverse().join(".") : ""),
  };
  for (const name of SCRIPTS) {
    if (fs.existsSync(path.join(SEITEN, name))) vm.runInContext(lies(name), context, { filename: name });
  }
  await settle();
  return { doc, el, timers, app, location, sandbox, $: id => doc.getElementById(id) };
}

const shown = p => p.$("liste").querySelectorAll("input[data-id]").map(box => box.dataset.id);
const rowOf = (p, id) => p.$("liste").querySelector(`input[data-id="${id}"]`).closest("tr");
const pillOf = (p, id) => rowOf(p, id).querySelector('[aria-haspopup="menu"]');
const itemOf = (p, id, name) => rowOf(p, id).querySelectorAll('[role="menuitemradio"]').find(node => node.textContent === name);
const captionOf = (p, id) => rowOf(p, id).querySelector(".stage-moved")?.textContent ?? "";
const called = (node, text) => node.querySelectorAll("button, a").find(b => b.textContent === text);
const counts = p => Object.fromEntries(VIEWS.map(view => [view, p.doc.querySelector(`[data-zahl=${view}]`).textContent]));
const announced = p => p.$("stand-ansage").textContent;
const visibleLine = p => p.$("lauf-status").textContent;
const tab = (p, view) => p.doc.querySelector(`[data-ansicht=${view}]`);

/** Choose a stage from a row's pill as the person does: a date for «Gespräch», two clicks to withdraw or discard. */
async function chooseInRow(p, id, stage, date = "2026-12-11") {
  pillOf(p, id).click();
  const item = itemOf(p, id, p.sandbox.Texte.statusName(stage, "stelle-sie"));
  item.click();
  await settle();
  if (stage === "Gespräch") {
    const box = rowOf(p, id).querySelector(".stage-popover");
    box.querySelector('input[type="date"]').value = date;
    called(box, p.sandbox.Texte.t("Speichern")).click();
  }
  if (stage === "Verworfen" || stage === "Zurückgezogen") item.click();
  await settle();
}

// ---------- a change keeps the row ----------

test("a row's stage is the menu button of an application's page, with every stage", async () => {
  const p = await page();
  assert.deepEqual(shown(p), ORDER);
  const pill = pillOf(p, "a1");
  assert.ok(pill, "the badge is a menu button");
  assert.equal(pill.dataset.status, "Beworben");
  assert.match(pill.textContent, /^Beworben/);
  assert.deepEqual(rowOf(p, "a1").querySelectorAll('[role="menuitemradio"]').map(node => node.textContent), STAGES);
  assert.equal(pill.getAttribute("tabindex"), null, "in the row's tab order");
});

test("Beworben → Absage keeps the row in Beworben with «Jetzt unter „Abgeschlossen“», and the counts update at once (fails on main)", async () => {
  const p = await page();
  assert.deepEqual(counts(p), { gemerkt: "1", beworben: "3", abgeschlossen: "1", alle: "5" });
  await chooseInRow(p, "a1", "Absage");
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a1", status: "Absage", absage_am: TODAY }]]);
  assert.deepEqual(shown(p), ORDER, "the row stays where it was");
  assert.equal(pillOf(p, "a1").dataset.status, "Absage", "with the new badge");
  assert.equal(captionOf(p, "a1"), "Jetzt unter „Abgeschlossen“");
  assert.deepEqual(counts(p), { gemerkt: "1", beworben: "2", abgeschlossen: "2", alle: "5" });
  assert.equal(tab(p, "beworben").getAttribute("aria-pressed"), "true", "still the Beworben tab");
  assert.equal(p.doc.activeElement, pillOf(p, "a1"), "the focus is back on the row's pill");
});

test("Beworben → Gespräch shows the new badge and «Rückgängig», no caption", async () => {
  const p = await page();
  await chooseInRow(p, "a2", "Gespräch");
  assert.deepEqual(p.app.sent, [["/api/bewerbung", { id: "a2", status: "Gespräch", gespraech_am: "2026-12-11" }]]);
  assert.deepEqual(shown(p), ORDER, "an interview would go up in the app's order; held, it stays");
  assert.equal(pillOf(p, "a2").dataset.status, "Gespräch");
  assert.equal(captionOf(p, "a2"), "", "Gespräch is a stage of the Beworben tab");
  assert.equal(rowOf(p, "a2").querySelector(".stage-moved"), null, "no empty caption line either");
  assert.deepEqual(counts(p), { gemerkt: "1", beworben: "3", abgeschlossen: "1", alle: "5" });
  const undo = called(rowOf(p, "a2"), "Rückgängig");
  assert.ok(undo, "«Rückgängig» for every change, also without a change of tab");
  undo.click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1)[0], UNDO_ROUTE);
});

test("with the last row near the bottom edge of the window, the opened menu lies fully inside the viewport", async () => {
  const p = await page();
  const VIEWPORT = 768;
  const GAP = 4;
  p.sandbox.innerHeight = VIEWPORT;
  const last = ORDER.at(-1);
  const pill = pillOf(p, last);
  pill.rect = { top: 712, bottom: 744, height: 32 };
  const list = rowOf(p, last).querySelector('[role="menu"]');
  list.rect = { height: 8 * 36 + 8 };
  pill.click();
  assert.equal(list.hidden, false);
  const top = list.dataset.place === "above" ? pill.rect.top - GAP - list.rect.height : pill.rect.bottom + GAP;
  assert.ok(top >= 0 && top + list.rect.height <= VIEWPORT, `the menu from ${top} to ${top + list.rect.height}`);
  assert.equal(p.doc.activeElement, itemOf(p, last, "Beworben"), "the focus on the current stage as before");
});

test("the held row stays through a reload of the register, and leaves when the view changes", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Zusage");
  p.doc.listeners.visibilitychange.forEach(handler => handler());
  await settle();
  assert.deepEqual(shown(p), ORDER, "a reload keeps it");
  tab(p, "abgeschlossen").click();
  await settle();
  assert.deepEqual([...shown(p)].sort(), ["a1", "z1"], "it is under Abgeschlossen now");
  assert.equal(captionOf(p, "a1"), "", "where it belongs, without the caption");
  tab(p, "beworben").click();
  await settle();
  assert.deepEqual(shown(p), ["a3", "a2"], "back in Beworben it is gone");
});

test("the held row leaves when the sort changes", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  p.doc.querySelector("th[data-spalte=erfasst]").querySelector("button").click();
  await settle();
  assert.deepEqual([...shown(p)].sort(), ["a2", "a3"]);
});

test("the change is announced in the hidden role=status line, never in the visible line", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  assert.equal(announced(p), "Stand: Absage. Jetzt unter „Abgeschlossen“");
  assert.equal(visibleLine(p), "");
  await chooseInRow(p, "a2", "Gespräch");
  assert.equal(announced(p), "Stand: Gespräch");
});

// ---------- «Rückgängig» in the row ----------

test("«Rückgängig» in the row puts back the stage and stand_geaendert_am through the undo route of #486", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  assert.equal(p.app.find("a1").stand_geaendert_am, TODAY);
  called(rowOf(p, "a1"), "Rückgängig").click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), [UNDO_ROUTE, { id: "a1",
    vorher: { status: "Beworben", gespraech_am: "", absage_am: "", gespraech_offen_am: "", stand_geaendert_am: "2026-11-25" },
    nachher: { status: "Absage", gespraech_am: "", absage_am: TODAY, gespraech_offen_am: "", stand_geaendert_am: TODAY } }]);
  assert.equal(p.app.find("a1").status, "Beworben");
  assert.equal(p.app.find("a1").stand_geaendert_am, "2026-11-25");
  assert.equal("absage_am" in p.app.find("a1"), false);
  assert.equal(pillOf(p, "a1").dataset.status, "Beworben");
  assert.equal(captionOf(p, "a1"), "");
  assert.equal(called(rowOf(p, "a1"), "Rückgängig"), undefined, "used once, it goes");
  assert.deepEqual(counts(p), { gemerkt: "1", beworben: "3", abgeschlossen: "1", alle: "5" });
  assert.equal(announced(p), "Stand: Beworben");
  assert.equal(p.doc.activeElement, pillOf(p, "a1"));
});

test("«Rückgängig» in the row goes after 8 s, the caption stays, and the focus goes to the row's pill", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  called(rowOf(p, "a1"), "Rückgängig").focus();
  p.timers.advance(7999);
  assert.ok(called(rowOf(p, "a1"), "Rückgängig"));
  p.timers.advance(1);
  assert.equal(called(rowOf(p, "a1"), "Rückgängig"), undefined);
  assert.equal(captionOf(p, "a1"), "Jetzt unter „Abgeschlossen“");
  assert.equal(p.doc.activeElement, pillOf(p, "a1"));
});

test("an undo the register refuses, as the stage changed meanwhile, says so in the visible line", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  p.app.store.entries = p.app.store.entries.map(b => (b.id === "a1" ? { ...b, status: "Zusage" } : b));
  called(rowOf(p, "a1"), "Rückgängig").click();
  await settle();
  assert.match(visibleLine(p), /Die Bewerbung hat sich inzwischen geändert/);
  assert.equal(p.app.find("a1").status, "Zusage");
});

// ---------- the menu in a row ----------

test("«Gespräch» in a row asks for the date in the popover; «Verworfen» and «Zurückgezogen» take two clicks", async () => {
  const p = await page();
  pillOf(p, "a1").click();
  itemOf(p, "a1", "Gespräch").click();
  await settle();
  assert.deepEqual(p.app.sent, [], "nothing before the date");
  const box = rowOf(p, "a1").querySelector(".stage-popover");
  assert.equal(box.hidden, false);
  assert.equal(p.doc.activeElement, box.querySelector('input[type="date"]'));
  press(p.doc.activeElement, "Escape");
  assert.equal(box.hidden, true);
  assert.equal(p.doc.activeElement, pillOf(p, "a1"));
  for (const stage of ["Verworfen", "Zurückgezogen"]) {
    pillOf(p, "a2").click();
    itemOf(p, "a2", stage).click();
    await settle();
    assert.deepEqual(p.app.sent, [], stage);
  }
});

test("the row's pill follows the keys of B1: arrows open and move, Home and End, Esc back to the pill", async () => {
  const p = await page();
  const pill = pillOf(p, "a2");
  pill.focus();
  press(pill, "ArrowDown");
  const list = rowOf(p, "a2").querySelector('[role="menu"]');
  assert.equal(list.hidden, false);
  assert.equal(p.doc.activeElement.textContent, "Beworben", "the current stage first");
  press(p.doc.activeElement, "End");
  assert.equal(p.doc.activeElement.textContent, "Zurückgezogen");
  press(p.doc.activeElement, "Home");
  assert.equal(p.doc.activeElement.textContent, "Gemerkt");
  press(p.doc.activeElement, "Escape");
  assert.equal(list.hidden, true);
  assert.equal(p.doc.activeElement, pill);
  const ids = new Set(p.doc.querySelectorAll('[role="menu"]').map(node => node.id));
  assert.equal(ids.size, 3, "each row's menu has its own id");
});

test("the menu neither ticks the row nor opens it, and ticked rows stay ticked", async () => {
  const p = await page();
  const box = rowOf(p, "a2").querySelector("input[data-id]");
  box.checked = true;
  box.dispatchEvent(new FakeEvent("change"));
  await chooseInRow(p, "a1", "Absage");
  assert.equal(rowOf(p, "a1").querySelector("input[data-id]").checked, false, "the changed row is not ticked");
  assert.equal(rowOf(p, "a2").querySelector("input[data-id]").checked, true, "the ticked one stays ticked");
  assert.equal(p.location.href, "http://127.0.0.1:8123/bewerbungen", "the row did not open");
  assert.equal(p.$("auswahl-zahl").textContent, "1 angehakt");
});

test("«Angehakte verwerfen» still works beside a held row, and lets it go", async () => {
  const p = await page();
  await chooseInRow(p, "a1", "Absage");
  const box = rowOf(p, "a2").querySelector("input[data-id]");
  box.checked = true;
  box.dispatchEvent(new FakeEvent("change"));
  p.$("verwerfen").click();
  assert.equal(p.$("stand-dialog").open, true);
  p.$("stand-ok").click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), ["/api/bewerbungen/stand", { ids: ["a2"], status: "Zurückgezogen" }]);
  assert.deepEqual(shown(p), ["a3"], "the bulk change lets the held row go, as before");
});

// ---------- the languages ----------

test("the caption, «Rückgängig» and the stage word for word in French and English", async () => {
  const fr = await page({ language: "fr" });
  await chooseInRow(fr, "a1", "Absage");
  assert.equal(captionOf(fr, "a1"), `Maintenant dans «${NBSP}Terminées${NBSP}»`);
  assert.ok(called(rowOf(fr, "a1"), "Annuler"));
  assert.match(pillOf(fr, "a1").textContent, /^Refus/);
  assert.equal(announced(fr), `Statut${NBSP}: Refus. Maintenant dans «${NBSP}Terminées${NBSP}»`);
  const en = await page({ language: "en" });
  await chooseInRow(en, "a1", "Absage");
  assert.equal(captionOf(en, "a1"), "Now under “Closed”");
  assert.ok(called(rowOf(en, "a1"), "Undo"));
  assert.match(pillOf(en, "a1").textContent, /^Rejection/);
  const saved = await page({ language: "en", hash: "#gemerkt" });
  await chooseInRow(saved, "g1", "Beworben");
  assert.equal(captionOf(saved, "g1"), "Now under “Applied”");
});

// ---------- the view «Alle» and the column Bis wann (#515) ----------

test("in the view «Alle» a changed row never shows «Jetzt unter …», though the change is announced", async () => {
  const p = await page({ hash: "#alle" });
  assert.equal(tab(p, "alle").getAttribute("aria-pressed"), "true");
  await chooseInRow(p, "a1", "Absage");
  assert.match(pillOf(p, "a1").textContent, /^Absage/);
  assert.equal(captionOf(p, "a1"), "");
  assert.equal(rowOf(p, "a1").querySelector(".stage-moved"), null);
  assert.equal(announced(p), "Stand: Absage");
  await chooseInRow(p, "g1", "Verworfen");
  assert.equal(captionOf(p, "g1"), "");
});

const dueCell = (p, id) => rowOf(p, id).querySelectorAll("td")
  .find(cell => cell.getAttribute("data-label") === p.sandbox.Texte.t("Bis wann")).textContent;
// The words before the date stay together in the column, which breaks only before the date (UI/UX ruling on #515)
const NB = "\u00a0";
// Beside a3 (interview on 10.12., four days ahead): a past interview, a plain deadline and follow-ups keep their wording
const DUE_REGISTER = [...REGISTER, job("p1", "Gespräch", { beworben_am: "2026-11-10", gespraech_am: "2026-12-02" }),
  job("g2", "Gemerkt", { frist: "2026-12-10" }), job("w1", "Beworben", { beworben_am: "2026-11-30" })];

test("an interview four days ahead reads «Gespräch am …» in Bis wann, in German, French and English (fails on main)", async () => {
  const said = async (language, satz = "stelle-sie") => dueCell(await page({ entries: DUE_REGISTER, language, satz, hash: "#alle" }), "a3");
  assert.equal(await said("de"), `Gespräch${NB}am 10.12.2026`);
  assert.equal(await said("de", "stelle-du"), `Gespräch${NB}am 10.12.2026`);
  assert.equal(await said("fr"), `Entretien${NB}le 10.12.2026`);
  assert.equal(await said("en"), `Interview${NB}on 10.12.2026`);
  assert.equal(await said("de", "lehrstelle-du"), `Einladung${NB}am 10.12.2026`);
  assert.equal(await said("fr", "lehrstelle-du"), `Invitation${NB}le 10.12.2026`);
  assert.equal(await said("en", "lehrstelle-du"), `Invitation${NB}on 10.12.2026`);
});

test("a past interview, a plain deadline and a follow-up keep their wording in Bis wann", async () => {
  const p = await page({ entries: DUE_REGISTER, hash: "#alle" });
  assert.deepEqual(["p1", "g2", "a1", "w1"].map(id => dueCell(p, id)),
    [`Gespräch${NB}am 02.12.2026`, "10.12.2026", `nachfragen${NB}ab 09.12.2026`, `nachfragen${NB}ab 14.12.2026`]);
});

test("every cell of Bis wann breaks only before the date, in German, French and English (#515)", async () => {
  for (const language of ["de", "fr", "en"]) {
    const p = await page({ entries: DUE_REGISTER, language, hash: "#alle" });
    for (const id of ["a1", "a3", "p1", "w1"]) {
      const cell = dueCell(p, id);
      const [before, date] = cell.split(" ");
      assert.match(date, /^\d\d\.\d\d\.\d{4}$/, `${language} ${id}: one plain space, right before the date: ${cell}`);
      assert.ok(before.includes(NB) && !/\s/.test(before.replaceAll(NB, "")), `${language} ${id}: ${cell}`);
    }
  }
});

// ---------- the page ----------

test("the page loads the menu, its rules and style, and has a hidden role=status line for the changes", () => {
  const html = lies("bewerbungen.html");
  assert.match(html, /<p id="stand-ansage" class="visually-hidden" role="status" aria-live="polite"><\/p>/);
  assert.match(html, /<link rel="stylesheet" href="\/stand-menu.css">/);
  const order = ["/app.js", "/stand-menu-logik.js", "/stand-menu.js", "/bewerbungen-stand.js", "/bewerbungen.js"]
    .map(name => html.indexOf(`<script src="${name}"></script>`));
  assert.equal(order.every(at => at > 0), true, String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const app = fs.readFileSync(path.join(__dirname, "..", "app.py"), "utf8");
  assert.ok(app.includes('"/bewerbungen-stand.js": "bewerbungen-stand.js"'));
});
