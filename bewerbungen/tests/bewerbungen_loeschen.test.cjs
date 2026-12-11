// Deleting an application that was not sent, in the list of Bewerbungen (#516, G148, option C): bewerbungen.js itself
// in node:vm, on a stand-in DOM and a stand-in app server. Unsent rows end in a quiet «×»; the first click asks in the
// row, «Löschen» replaces the row with a status line and «Rückgängig» for 8 s, which pauses while the pointer or the
// focus is in it. Sent rows have no «×». Invented data only.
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
const DELETE_ROUTE = "/api/bewerbung/loeschen";
const UNDO_ROUTE = "/api/bewerbung/loeschen/rueckgaengig";
const TOO_LATE = "Rückgängig geht nicht mehr. Die Bewerbung liegt unter Entwürfe.";
const PENDING = "bewerbungen.geloescht";
const HITS_CHANGED = "treffer-geaendert";
const NOW = new Date(2026, 11, 6, 10, 0, 0).getTime();
const VIEWS = ["gemerkt", "beworben", "abgeschlossen", "alle"];
const COLUMNS = ["stelle", "stand", "note", "schritt", "frist", "erfasst", "geaendert"];
// The app's own order of the Gemerkt tab: the one with a deadline first
const ORDER = ["g2", "g1", "g3", "s1"];
// The scripts bewerbungen.html loads that these tests need, in its order; one a branch lacks is left out.
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "heute-logic.js", "bewerbungen-logic.js", "wieder-logik.js",
  "stand-menu-logik.js", "stand-menu.js", "bewerbungen-stand.js", "loeschen-logik.js", "bewerbungen-loeschen.js", "bewerbungen.js"];
const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, "sent_cases.json"), "utf8"));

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
  job("g1", "Gemerkt"),
  job("g2", "Bewerben", { frist: "2026-12-20" }),
  job("g3", "Gemerkt"),
  job("s1", "Gemerkt", { beworben_am: "2026-11-25" }),
  job("a1", "Beworben", { beworben_am: "2026-11-25", stand_geaendert_am: "2026-11-25" }),
  job("z1", "Absage", { beworben_am: "2026-11-02", absage_am: "2026-11-20" }),
];

/** The stand-in app server: it keeps the register, deletes like the route and undoes only while nothing changed. */
function server(entries, { hold = false } = {}) {
  const store = { entries: clone(entries), version: 0 };
  const sent = [];
  const deleted = new Map();
  const waiting = [];  // with `hold`, each delete waits here until the test answers it (#546)
  let tokens = 0;
  const holen = async route => {
    if (route === "/api/bewerbungen") return clone({ bewerbungen: store.entries, status: STAGES });
    if (route === "/api/bewerben/auswahl") return { bewerbungen: [] };
    if (route === "/api/rav/auswahl") return { sichtbar: false, bewerbungen: [] };
    return {};
  };
  const senden = async (route, body = {}) => {
    sent.push(clone([route, body]));
    if (route === DELETE_ROUTE && hold) await new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    if (route === DELETE_ROUTE) {
      const index = store.entries.findIndex(b => b.id === body.id);
      const token = `t${++tokens}`;
      deleted.set(token, { entry: store.entries[index], index, version: ++store.version });
      store.entries = store.entries.filter(b => b.id !== body.id);
      return clone({ token, bewerbung: deleted.get(token).entry });
    }
    if (route === UNDO_ROUTE) {
      const record = deleted.get(body.token);
      if (!record || record.version !== store.version) throw Object.assign(new Error(TOO_LATE), { status: 409 });
      deleted.delete(body.token);
      store.entries = [...store.entries.slice(0, record.index), record.entry, ...store.entries.slice(record.index)];
      store.version = record.version - 1;  // the register is as before that deletion, so an earlier one may be undone too
      return clone({ bewerbung: record.entry });
    }
    return {};
  };
  return { store, sent, holen, senden, waiting };
}

function realConfirm(context) {
  const source = lies("app.js");
  const start = source.indexOf("  function bestaetigen(");
  const end = source.indexOf("\n  }\n", start) + 4;
  return vm.runInContext(`(${source.slice(start, end).trim()})`, context);
}

function frame(doc, el) {
  const tabs = VIEWS.map(view => el("button", { type: "button", class: "tabs__tab", "data-ansicht": view, "aria-pressed": "false" },
    el("span", {}, view), " ", el("span", { class: "num", "data-zahl": view })));
  doc.getElementById("ansichten").append(...tabs);
  const heads = COLUMNS.map(column => el("th", { "data-spalte": column }, el("button", { type: "button", class: "table__sort" }, column)));
  doc.getElementById("kopf").append(...heads);
  doc.getElementById("alle-kopf");
  doc.getElementById("tabelle").append(doc.getElementById("liste"));
  doc.getElementById("stand-wahl").append(el("option", { value: "" }, "Anderer Stand …"));
}

// table-cards.js measures a laid-out page (tests/list_width_layout.test.cjs); this page without layout only calls it
const NO_LAYOUT = { update() {}, watch() {} };

/** bewerbungen.js on its page, after it has loaded the register. */
async function page({ entries = REGISTER, language = "de", hash = "#gemerkt", pending = null, hold = false } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const timers = fakeTimers();
  const app = server(entries, { hold });
  const location = { search: "", hash, href: "http://127.0.0.1:8123/bewerbungen", origin: "http://127.0.0.1:8123" };
  const storage = new Map();
  const session = new Map(pending ? [[PENDING, JSON.stringify(pending)]] : []);
  const events = [];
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
    sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, String(value)),
                      removeItem: key => session.delete(key) },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    SidebarLogic: { HITS_CHANGED },
    TableCards: NO_LAYOUT,
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  doc.addEventListener(HITS_CHANGED, event => events.push(event.type));
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  frame(doc, el);
  sandbox.Meldungen = messages(el);
  sandbox.Pass = { start() {} };
  sandbox.App = {
    holen: app.holen, senden: app.senden, el, beobachten() {}, textsatz: async () => "stelle-sie", bestaetigen: realConfirm(context),
    datum: iso => (iso ? iso.split("-").reverse().join(".") : ""),
  };
  for (const name of SCRIPTS) {
    if (fs.existsSync(path.join(SEITEN, name))) vm.runInContext(lies(name), context, { filename: name });
  }
  await settle();
  return { doc, el, timers, app, location, sandbox, session, events, $: id => doc.getElementById(id) };
}

const rows = p => p.$("liste").children.filter(child => typeof child === "object");
const rowOf = (p, id) => p.$("liste").querySelector(`input[data-id="${id}"]`)?.closest("tr") ?? null;
const shown = p => p.$("liste").querySelectorAll("input[data-id]").map(box => box.dataset.id);
const crossOf = (p, id) => rowOf(p, id)?.querySelector("[data-loeschen]") ?? null;
const called = (node, text) => node.querySelectorAll("button, a").find(b => b.textContent === text);
const groupOf = (p, id) => rowOf(p, id).querySelector('[role="group"]');
const statusLine = p => p.$("liste").querySelector('[role="status"]');
const counts = p => Object.fromEntries(VIEWS.map(view => [view, p.doc.querySelector(`[data-zahl=${view}]`).textContent]));
const nameOf = (p, node) => node.getAttribute("aria-labelledby")
  .split(" ").map(id => p.$(id).textContent).join(" ");

async function confirmDelete(p, id) {
  crossOf(p, id).click();
  await settle();
  called(groupOf(p, id), "Löschen").click();
  await settle();
}

// ---------- the «×» column ----------

test("an unsent row ends in a «×» button named with job and firm; a sent row leaves the cell empty (fails on main)", async () => {
  const p = await page();
  assert.deepEqual(shown(p), ORDER);
  const cross = crossOf(p, "g1");
  assert.ok(cross, "a «×» in the unsent row");
  assert.equal(cross.tagName, "BUTTON");
  assert.equal(cross.type, "button");
  assert.equal(cross.getAttribute("aria-label"), "Bewerbung löschen: Stelle g1, Muster g1 AG");
  assert.equal(cross.dataset.tip, "Bewerbung löschen", "the tooltip, drawn on hover and focus");
  assert.equal(cross.getAttribute("title"), null, "no second, native tooltip");
  const icon = cross.querySelector("svg");
  assert.ok(icon, "an inline SVG");
  assert.equal(icon.getAttribute("aria-hidden"), "true");
  assert.equal(cross.textContent, "", "no visible text beside the icon");
  assert.equal(crossOf(p, "s1"), null, "a row with beworben_am is sent");
  const cells = rowOf(p, "s1").children.filter(child => typeof child === "object");
  assert.equal(cells.length, rowOf(p, "g1").children.filter(child => typeof child === "object").length, "the sent row keeps the empty cell");
  assert.equal(cells.at(-1).children.length, 0);
});

test("the rule for sent is the shared one of the server", async () => {
  const p = await page();
  const logic = p.sandbox.LoeschenLogik;
  assert.ok(logic, "loeschen-logik.js is loaded");
  for (const fields of CASES.sent) assert.equal(logic.isSent(job("x", fields.status, fields)), true, JSON.stringify(fields));
  for (const fields of CASES.unsent) assert.equal(logic.isSent(job("x", fields.status, fields)), false, JSON.stringify(fields));
});

test("the page has the column with a visually hidden heading and no delete in the bulk bar", () => {
  const html = lies("bewerbungen.html");
  assert.match(html, /<th class="table__delete"><span class="visually-hidden">Löschen<\/span><\/th><\/tr><\/thead>/);
  const bulk = html.slice(html.indexOf('id="auswahl-leiste"'), html.indexOf("</div>", html.indexOf('id="auswahl-leiste"')));
  assert.doesNotMatch(bulk, /Löschen/);
  const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map(([, name]) => name);
  assert.ok(scripts.indexOf("loeschen-logik.js") < scripts.indexOf("bewerbungen-loeschen.js"));
  assert.ok(scripts.indexOf("bewerbungen-loeschen.js") < scripts.indexOf("bewerbungen.js"));
});

// ---------- asking in the row ----------

test("«×» asks in the row with the focus on «Behalten»; «Behalten» keeps it and returns the focus to the «×» (fails on main)", async () => {
  const p = await page();
  crossOf(p, "g2").click();
  await settle();
  const group = groupOf(p, "g2");
  assert.ok(group, "a group in the row");
  assert.equal(nameOf(p, group), "Wirklich löschen?");
  assert.match(group.textContent, /Sie verschwindet aus der Liste und den Zahlen und bleibt unter Entwürfe\./);
  assert.ok(rowOf(p, "g2").querySelector("a.table__main"), "job and firm stay at the left");
  assert.equal(p.doc.activeElement, called(group, "Behalten"));
  called(group, "Behalten").click();
  await settle();
  assert.deepEqual(p.app.sent, []);
  assert.equal(groupOf(p, "g2"), null);
  assert.equal(p.doc.activeElement, crossOf(p, "g2"));
});

test("Esc in the question keeps the application and returns the focus to the «×» (fails on main)", async () => {
  const p = await page();
  crossOf(p, "g1").click();
  await settle();
  const event = press(called(groupOf(p, "g1"), "Löschen"), "Escape");
  await settle();
  assert.equal(event.defaultPrevented, true);
  assert.equal(groupOf(p, "g1"), null);
  assert.deepEqual(p.app.sent, []);
  assert.equal(p.doc.activeElement, crossOf(p, "g1"));
});

test("a click outside the question keeps the application", async () => {
  const p = await page();
  crossOf(p, "g1").click();
  await settle();
  p.$("suche").dispatchEvent(new FakeEvent("click"));
  await settle();
  assert.equal(groupOf(p, "g1"), null);
  assert.deepEqual(p.app.sent, []);
  assert.equal(p.doc.activeElement, crossOf(p, "g1"));
});

// ---------- deleting and «Rückgängig» ----------

test("«Löschen» deletes it, leaves a status line with «Rückgängig» in its place, and the counts follow at once (fails on main)", async () => {
  const p = await page();
  assert.deepEqual(counts(p), { gemerkt: "4", beworben: "1", abgeschlossen: "1", alle: "6" });
  await confirmDelete(p, "g1");
  assert.deepEqual(p.app.sent, [[DELETE_ROUTE, { id: "g1" }]]);
  assert.deepEqual(shown(p), ["g2", "g3", "s1"]);
  const line = statusLine(p);
  assert.ok(line, "a role=status line");
  assert.equal(rows(p)[1].contains(line), true, "in the place of the deleted row");
  assert.match(line.textContent, /^Gelöscht: Stelle g1, Muster g1 AG\./);
  assert.equal(p.doc.activeElement, called(line, "Rückgängig"));
  assert.deepEqual(counts(p), { gemerkt: "3", beworben: "1", abgeschlossen: "1", alle: "5" });
  assert.deepEqual(p.events, [HITS_CHANGED], "Heute and the badge count again");
});

test("the line's «Rückgängig» is a text action set a gap apart from the words, the plain space kept (#588)", async () => {
  const p = await page();
  await confirmDelete(p, "g1");
  const undo = called(statusLine(p), "Rückgängig");
  assert.equal(undo.className, "link text-action", "text_action_gap_layout.test.cjs measures the gap of .text-action");
  assert.match(statusLine(p).textContent, /\. Rückgängig$/, "one plain space before it");
});

test("«Rückgängig» puts the application back exactly, in its place, with the focus on its title link (fails on main)", async () => {
  const p = await page();
  await confirmDelete(p, "g2");
  called(statusLine(p), "Rückgängig").click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), [UNDO_ROUTE, { token: "t1" }]);
  assert.deepEqual(p.app.store.entries, REGISTER, "the register as before");
  assert.deepEqual(shown(p), ORDER);
  assert.equal(statusLine(p), null);
  assert.equal(p.$("stand-ansage").textContent, "Wiederhergestellt: Stelle g2, Muster g2 AG.");
  // assert.ok, not equal: a failing equal prints both DOM nodes, which takes minutes in the stand-in DOM
  const title = rowOf(p, "g2").querySelector("a.table__main");
  assert.ok(title && p.doc.activeElement === title, "UI/UX ruling M3: the focus is on the restored row's title link");
  assert.deepEqual(counts(p), { gemerkt: "4", beworben: "1", abgeschlossen: "1", alle: "6" });
  assert.deepEqual(p.events, [HITS_CHANGED, HITS_CHANGED]);
});

test("the line stays 8 s, waits while the pointer is in it, then goes and the focus moves to the next row", async () => {
  const p = await page();
  await confirmDelete(p, "g1");
  const line = statusLine(p);
  const row = line.closest("tr");
  row.dispatchEvent(new FakeEvent("mouseenter"));
  p.doc.activeElement = null;
  p.timers.advance(8000);
  assert.ok(statusLine(p), "the pointer holds it");
  row.dispatchEvent(new FakeEvent("mouseleave"));
  await settle();
  assert.equal(statusLine(p), null, "it goes once the pointer leaves");
  assert.equal(p.doc.activeElement, rowOf(p, "g3").querySelector("a.table__main"), "the next row");
});

test("the line waits while the focus is in it", async () => {
  const p = await page();
  await confirmDelete(p, "g3");
  p.timers.advance(9000);
  assert.ok(statusLine(p), "the focus is on «Rückgängig»");
  p.doc.activeElement = null;
  statusLine(p).closest("tr").dispatchEvent(new FakeEvent("focusout"));
  p.timers.advance(1);
  await settle();
  assert.equal(statusLine(p), null);
  assert.equal(p.doc.activeElement, rowOf(p, "s1").querySelector("a.table__main"));
});

test("after the last row the focus goes to the table", async () => {
  const p = await page({ entries: [job("g1", "Gemerkt"), job("g3", "Gemerkt")] });
  await confirmDelete(p, "g3");
  p.doc.activeElement = null;
  p.timers.advance(8000);
  await settle();
  assert.equal(statusLine(p), null);
  assert.equal(p.doc.activeElement, p.$("tabelle"));
});

test("with no row left the line keeps the table until it closes, then the focus goes to the empty list", async () => {
  const p = await page({ entries: [job("g1", "Gemerkt")] });
  await confirmDelete(p, "g1");
  assert.equal(p.$("tabelle").hidden, false, "the line stays visible");
  assert.equal(p.$("liste-leer").hidden, true);
  p.doc.activeElement = null;
  p.timers.advance(8000);
  await settle();
  assert.equal(p.$("tabelle").hidden, true);
  assert.equal(p.doc.activeElement, p.$("liste-leer"));
});

// ---------- two lines at once (reject of 2a1ed5d) ----------

const FIVE = ["p1", "p2", "p3", "p4", "p5"].map(id => job(id, "Gemerkt"));
// The list as drawn: an application by its id, a «Gelöscht» line as «line:<id>»
const drawn = p => rows(p).map(row => (row.dataset.geloescht ? `line:${row.dataset.geloescht}` : row.querySelector("input[data-id]")?.dataset.id));
const lineOf = (p, id) => p.$("liste").querySelector(`[data-geloescht="${id}"]`);
const undoOf = (p, id) => lineOf(p, id)?.querySelector(`[data-geloescht-rueckgaengig="${id}"]`) ?? null;
const titleOf = (p, id) => rowOf(p, id).querySelector("a.table__main");
// assert.ok, not equal: a failing equal prints both DOM nodes, which takes minutes in the stand-in DOM
const focusIsOn = (p, node, message) => assert.ok(node && p.doc.activeElement === node && node.isConnected, message);

/** Five rows; the second is deleted, 3 s later the fourth, whose «Rückgängig» has the focus. */
async function twoLines() {
  const p = await page({ entries: FIVE });
  const [a, b, c, d, e] = shown(p);
  await confirmDelete(p, b);
  p.timers.advance(3000);
  await confirmDelete(p, d);
  assert.deepEqual(drawn(p), [a, `line:${b}`, c, `line:${d}`, e], "each line in the place of its row");
  focusIsOn(p, undoOf(p, d), "the focus on the second line's «Rückgängig»");
  return { p, a, b, c, d, e };
}

test("when the first of two lines closes, the second stays in the place of its row (fails on 2a1ed5d)", async () => {
  const { p, a, b, c, d, e } = await twoLines();
  p.timers.advance(5000);
  await settle();
  assert.equal(lineOf(p, b), null, "the first line closed");
  assert.deepEqual(drawn(p), [a, c, `line:${d}`, e]);
});

test("when the first of two lines closes, the focus stays on the second's «Rückgängig» and holds it (fails on 2a1ed5d)", async () => {
  const { p, d } = await twoLines();
  p.timers.advance(5000);
  await settle();
  focusIsOn(p, undoOf(p, d), "the focus is where it was");
  p.timers.advance(10000);
  await settle();
  assert.ok(lineOf(p, d), "the focus in it holds the second line past its 8 s");
});

test("the pointer in the second line holds it in its place after the first one closed (fails on 2a1ed5d)", async () => {
  const { p, a, b, c, d, e } = await twoLines();
  lineOf(p, d).dispatchEvent(new FakeEvent("mouseenter"));
  p.doc.activeElement = null;
  p.timers.advance(5000);
  await settle();
  assert.equal(lineOf(p, b), null);
  p.timers.advance(10000);
  await settle();
  assert.deepEqual(drawn(p), [a, c, `line:${d}`, e], "the pointer holds it, in its place");
  p.doc.activeElement = null;
  lineOf(p, d).dispatchEvent(new FakeEvent("mouseleave"));
  await settle();
  assert.equal(lineOf(p, d), null, "it goes once the pointer leaves");
  focusIsOn(p, titleOf(p, e), "the row now in its place");
});

test("after both lines close, the focus goes to the row now in the place of the second (fails on 2a1ed5d)", async () => {
  const { p, b, d, e } = await twoLines();
  p.timers.advance(5000);
  await settle();
  assert.equal(lineOf(p, b), null);
  p.doc.activeElement = null;
  lineOf(p, d).dispatchEvent(new FakeEvent("focusout"));
  p.timers.advance(3001);
  await settle();
  assert.equal(lineOf(p, d), null);
  focusIsOn(p, titleOf(p, e), "the row after the second deleted one, none skipped");
});

// The server undoes only while nothing changed since, so two deletions are undone in reverse order
test("«Rückgängig» on the second of two lines leaves the first in its place, then the first puts its row back", async () => {
  const { p, a, b, c, d, e } = await twoLines();
  called(lineOf(p, d), "Rückgängig").click();
  await settle();
  assert.deepEqual(drawn(p), [a, `line:${b}`, c, d, e]);
  called(lineOf(p, b), "Rückgängig").click();
  await settle();
  assert.deepEqual(drawn(p), [a, b, c, d, e]);
});

// ---------- any order of deletes and undos (reject of 862b9f0) ----------

// «-pN» deletes that row, «undo» clicks «Rückgängig» on the newest open line (the server undoes in reverse order).
// After every step each open line stands exactly where its application stood, among the rows that remain.
const ORDERS = [
  ["-p4", "-p1"],
  ["-p3", "-p2"],
  ["-p5", "-p3", "-p1"],
  ["-p2", "-p4", "-p3", "undo", "-p1"],
  ["-p4", "-p2", "undo", "undo"],
  ["-p3", "-p5", "-p1", "undo", "undo", "-p4"],
  ["-p2", "-p1", "-p3", "undo", "-p5", "-p4"],
  ["-p5", "-p4", "-p3", "-p2", "-p1"],
];
const STEP_MS = 500;

/** The list FIVE should show with these applications deleted: each one's line in its place. */
const expectedWith = gone => FIVE.map(({ id }) => (gone.includes(id) ? `line:${id}` : id));

for (const order of ORDERS) {
  test(`deletes and undos ${order.join(" ")}: every open line stays where its application stood`, async () => {
    const p = await page({ entries: FIVE });
    const gone = [];
    for (const step of order) {
      p.timers.advance(STEP_MS);
      if (step === "undo") {
        called(lineOf(p, gone.pop()), "Rückgängig").click();
        await settle();
      } else {
        await confirmDelete(p, step.slice(1));
        gone.push(step.slice(1));
      }
      assert.deepEqual(drawn(p), expectedWith(gone), `after ${step}`);
    }
  });
}

test("deleting the lower row first, then one above it: the first line keeps its place and closes into the right row", async () => {
  const p = await page({ entries: FIVE });
  await confirmDelete(p, "p4");
  p.timers.advance(3000);
  await confirmDelete(p, "p1");
  assert.deepEqual(drawn(p), ["line:p1", "p2", "p3", "line:p4", "p5"]);
  p.doc.activeElement = null;
  p.timers.advance(5000);
  await settle();
  assert.equal(lineOf(p, "p4"), null, "the first line closed");
  assert.deepEqual(drawn(p), ["line:p1", "p2", "p3", "p5"]);
  focusIsOn(p, titleOf(p, "p5"), "the focus goes to the row now in the place of p4");
});

test("«Rückgängig» after the register changed says it is too late", async () => {
  const p = await page();
  await confirmDelete(p, "g1");
  p.app.store.version += 1;
  called(statusLine(p), "Rückgängig").click();
  await settle();
  assert.equal(statusLine(p).textContent, TOO_LATE);
  assert.equal(called(statusLine(p), "Rückgängig"), undefined);
  assert.deepEqual(shown(p), ["g2", "g3", "s1"]);
});

test("a deletion from the application's page shows the same line on the list", async () => {
  const deletedEntry = job("g2", "Bewerben", { frist: "2026-12-20" });
  const p = await page({ entries: REGISTER.filter(b => b.id !== "g2"), pending: { token: "t9", bewerbung: deletedEntry } });
  const line = statusLine(p);
  assert.ok(line);
  assert.match(line.textContent, /^Gelöscht: Stelle g2, Muster g2 AG\./);
  assert.equal(p.doc.activeElement, called(line, "Rückgängig"));
  assert.equal(p.session.has(PENDING), false, "used once");
});

test("the «×», the question and the line in French and English", async () => {
  const fr = await page({ language: "fr" });
  assert.equal(crossOf(fr, "g1").getAttribute("aria-label"), `Supprimer la candidature${NBSP}: Stelle g1, Muster g1 AG`);
  assert.equal(crossOf(fr, "g1").dataset.tip, "Supprimer la candidature");
  crossOf(fr, "g1").click();
  await settle();
  assert.equal(nameOf(fr, groupOf(fr, "g1")), `Vraiment supprimer${NBSP}?`);
  assert.ok(called(groupOf(fr, "g1"), "Conserver"));
  called(groupOf(fr, "g1"), "Supprimer").click();
  await settle();
  assert.match(statusLine(fr).textContent, new RegExp(`^Supprimée${NBSP}: Stelle g1, Muster g1 AG\\. Annuler$`));
  const en = await page({ language: "en" });
  assert.equal(crossOf(en, "g1").getAttribute("aria-label"), "Delete application: Stelle g1, Muster g1 AG");
  crossOf(en, "g1").click();
  await settle();
  assert.match(groupOf(en, "g1").textContent, /It leaves the list and the counts and stays under Drafts\./);
  called(groupOf(en, "g1"), "Delete").click();
  await settle();
  assert.equal(statusLine(en).textContent, "Deleted: Stelle g1, Muster g1 AG. Undo");
});

// ---------- the line under other tabs (#545) ----------

async function chooseView(p, view) {
  p.doc.querySelector(`[data-ansicht=${view}]`).click();
  await settle();
}

/** The id of the application row right after the open line, or null when the line is last. */
function afterLine(p) {
  const all = rows(p);
  const at = all.findIndex(row => row.contains(statusLine(p)));
  return all.slice(at + 1).map(row => row.querySelector("input[data-id]")?.dataset.id).find(Boolean) ?? null;
}

test("an open line shows only under the tabs that listed its application, at its place under «Alle» (fails on main)", async () => {
  const p = await page();
  await chooseView(p, "alle");
  const allOrder = shown(p);
  await chooseView(p, "gemerkt");
  await confirmDelete(p, "g1");
  await chooseView(p, "beworben");
  assert.equal(statusLine(p), null, "not under Beworben, which never listed g1");
  assert.deepEqual(shown(p), ["a1"]);
  await chooseView(p, "abgeschlossen");
  assert.equal(statusLine(p), null, "not under Abgeschlossen");
  await chooseView(p, "alle");
  assert.ok(statusLine(p), "under Alle, which listed g1");
  assert.equal(afterLine(p), allOrder[allOrder.indexOf("g1") + 1] ?? null, "where g1 stood under Alle");
  await chooseView(p, "gemerkt");
  assert.ok(statusLine(p), "back under Gemerkt");
  assert.equal(afterLine(p), "g3", "where g1 stood under Gemerkt");
});

test("under a tab without the line the table hides when that tab has no rows (fails on main)", async () => {
  const rejected = job("z1", "Absage", { beworben_am: "2026-11-02", absage_am: "2026-11-20" });
  const p = await page({ entries: [job("g1", "Gemerkt"), rejected] });
  await chooseView(p, "gemerkt");
  await confirmDelete(p, "g1");
  await chooseView(p, "beworben");
  assert.equal(statusLine(p), null);
  assert.equal(p.$("tabelle").hidden, true, "no rows and no line of this tab: no table");
  assert.equal(p.$("nichts-gefunden").hidden, false, "the empty view says so");
});

test("switching tabs keeps the line's timer: it closes after 8 s under another tab, without moving the focus there", async () => {
  const p = await page();
  await chooseView(p, "gemerkt");
  await confirmDelete(p, "g1");
  await chooseView(p, "beworben");
  const tab = p.doc.querySelector("[data-ansicht=beworben]");
  p.doc.activeElement = tab;
  p.timers.advance(8000);
  await settle();
  assert.equal(p.doc.activeElement, tab, "the focus stays where the person is");
  await chooseView(p, "gemerkt");
  assert.equal(statusLine(p), null, "the line closed on time while another tab was shown");
});

test("«Rückgängig» still works after switching tabs while the line is open", async () => {
  const p = await page();
  await chooseView(p, "gemerkt");
  await confirmDelete(p, "g1");
  await chooseView(p, "beworben");
  await chooseView(p, "alle");
  called(statusLine(p), "Rückgängig").click();
  await settle();
  assert.deepEqual(p.app.sent.at(-1), [UNDO_ROUTE, { token: "t1" }]);
  assert.deepEqual(p.app.store.entries, REGISTER, "the register as before");
  assert.equal(statusLine(p), null);
  await chooseView(p, "gemerkt");
  assert.deepEqual(shown(p), ORDER, "g1 back in its place under Gemerkt");
});

// ---------- #546: «Löschen» is locked while its request runs ----------

const deleteOf = (p, id) => called(groupOf(p, id), "Löschen");
const keepOf = (p, id) => called(groupOf(p, id), "Behalten");
const lockOf = node => node.getAttribute("aria-disabled");
const errorShown = p => p.$("lauf-status").textContent;

async function askAndDoubleClick(p, id) {
  crossOf(p, id).click();
  await settle();
  deleteOf(p, id).click();
  const sameTask = lockOf(deleteOf(p, id));
  await settle();
  const locked = deleteOf(p, id);
  assert.equal(sameTask, "true", "locked in the same task as the click, before the request");
  locked.click();
  await settle();
  return locked;
}

test("a double click on «Löschen» sends one request and shows no error (fails on main)", async () => {
  const p = await page({ hold: true });
  const locked = await askAndDoubleClick(p, "g1");
  assert.equal(lockOf(locked), "true", "«Löschen» is locked while the request runs");
  assert.equal(lockOf(keepOf(p, "g1")), "true", "«Behalten» is locked with it");
  assert.equal(p.app.waiting.length, 1, "the second click sends nothing");
  p.app.waiting[0].resolve();
  await settle();
  assert.deepEqual(p.app.sent, [[DELETE_ROUTE, { id: "g1" }]]);
  assert.equal(errorShown(p), "", "no error after the deletion");
  assert.match(statusLine(p).textContent, /^Gelöscht: Stelle g1, Muster g1 AG\./);
});

test("both buttons stay locked when the list is drawn anew while the request runs (fails on main)", async () => {
  const p = await page({ hold: true });
  await askAndDoubleClick(p, "g1");
  p.$("kopf").querySelector('[data-spalte="stelle"]').querySelector("button").click();  // sorting draws the list anew
  await settle();
  assert.equal(lockOf(deleteOf(p, "g1")), "true", "still locked in the row drawn anew");
  assert.equal(lockOf(keepOf(p, "g1")), "true", "«Behalten» too");
  deleteOf(p, "g1").click();
  await settle();
  assert.equal(p.app.waiting.length, 1, "a click on the new button sends nothing either");
  p.app.waiting[0].resolve();
  await settle();
});

test("when the deletion fails, the error shows and «Löschen» works again (fails on main)", async () => {
  const p = await page({ hold: true });
  await askAndDoubleClick(p, "g1");
  p.app.waiting[0].reject(Object.assign(new Error("Die App antwortet nicht."), { status: 500 }));
  await settle();
  assert.equal(errorShown(p), "Die App antwortet nicht.");
  assert.deepEqual(shown(p), ["g2", "g1", "g3", "s1"], "the application stays");
  crossOf(p, "g1").click();
  await settle();
  assert.equal(deleteOf(p, "g1").getAttribute("aria-disabled"), null, "asked again, «Löschen» is not locked");
  deleteOf(p, "g1").click();
  await settle();
  assert.equal(p.app.waiting.length, 2, "a new request goes out");
  p.app.waiting[1].resolve();
  await settle();
  assert.equal(statusLine(p) !== null, true, "deleted this time");
});

test("while the request runs, «Behalten», Esc and a click outside leave the question as it is (fails on main)", async () => {
  const p = await page({ hold: true });
  await askAndDoubleClick(p, "g1");
  keepOf(p, "g1").click();
  await settle();
  press(groupOf(p, "g1"), "Escape");
  await settle();
  p.$("ansichten").click();
  await settle();
  assert.equal(lockOf(deleteOf(p, "g1")), "true", "the question still stands, locked");
  assert.equal(lockOf(keepOf(p, "g1")), "true");
  p.app.waiting[0].resolve();
  await settle();
  assert.match(statusLine(p).textContent, /^Gelöscht: Stelle g1, Muster g1 AG\./);
});

test("after a failure a question opened again starts with both buttons unlocked (fails on main)", async () => {
  const p = await page({ hold: true });
  await askAndDoubleClick(p, "g1");
  p.app.waiting.forEach(request => request.reject(Object.assign(new Error("Die App antwortet nicht."), { status: 500 })));
  await settle();
  crossOf(p, "g1").click();
  await settle();
  assert.equal(lockOf(deleteOf(p, "g1")), null, "«Löschen» works");
  assert.equal(lockOf(keepOf(p, "g1")), null, "«Behalten» works");
  keepOf(p, "g1").click();
  await settle();
  assert.equal(groupOf(p, "g1"), null, "«Behalten» keeps it again");
});

/** The declarations of `selector` in a stylesheet, as { property: value }. */
function declarations(css, selector) {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `${selector} is in the stylesheet`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries(body.split(";").map(part => part.trim()).filter(Boolean)
    .map(part => part.split(":").map(side => side.trim())));
}

test("a locked button in the question looks the same under the pointer (fails on main)", () => {
  const style = lies("stil.css");
  const own = lies("loeschen.css");
  const plain = declarations(style, ".btn");
  const keepHover = declarations(own, '.row-ask__buttons .btn[aria-disabled="true"]:hover');
  assert.deepEqual([keepHover.background, keepHover.color, keepHover["text-decoration"]], [plain.background, plain.color, "none"]);
  const danger = declarations(own, ".btn.row-ask__delete");
  const deleteHover = declarations(own, '.row-ask__buttons .btn.row-ask__delete[aria-disabled="true"]:hover');
  for (const property of ["border-color", "background", "color"]) assert.equal(deleteHover[property], danger[property], property);
  assert.equal(deleteHover["text-decoration"], "none", "no underline");
});
