// The link to the next application in the same stage (#505, G147, UI/UX ruling N): naechste-bewerbung.js on the page of
// an application, in node:vm on the stand-in DOM, with a stand-in app server and the storage of one tab. The order is the
// list's last stored sort and search, limited to the starting stage; the sequence is kept per tab and never reshuffles.
// Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDocument, elOf, settle } = require("./fake_dom.cjs");

const SEITEN = path.join(__dirname, "..", "seiten");
const CATALOG = path.join(__dirname, "..", "sprachen");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts inside « »
const lies = name => fs.readFileSync(path.join(SEITEN, name), "utf8");
const SCRIPTS = ["texte.js", "dot-line.js", "uebersicht-logik.js", "naechste-bewerbung-logik.js", "naechste-bewerbung.js"];
const LIST_VIEW = "uebersicht.ansicht";
const BY_GRADE = JSON.stringify({ ansicht: "gemerkt", suche: "", scroll: 0, sortierung: { spalte: "note", richtung: "ab" } });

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

const clone = value => JSON.parse(JSON.stringify(value));
const job = (id, status, passung, fields = {}) => ({ id, firma: `Muster ${id} AG`, stelle: `Stelle ${id}`, ort: "Bern", status,
  passung, eingetragen_am: "2026-11-20", ...fields });
// Three in «Bewerben»: by grade b2 (5.5), b3 (5), b1 (4); the others are in other stages
const REGISTER = [
  job("b1", "Bewerben", 4), job("g1", "Gemerkt", 6), job("b2", "Bewerben", 5.5), job("w1", "Beworben", 5.8),
  job("b3", "Bewerben", 5), job("z1", "Absage", 5.9), job("s1", "Gespräch", 5),
];

/** One tab: its sessionStorage lives across the pages it opens, as in the browser. */
function tab({ entries = REGISTER, listView = BY_GRADE } = {}) {
  const local = new Map(listView === null ? [] : [[LIST_VIEW, listView]]);
  const session = new Map();
  const store = { entries: clone(entries) };
  const storage = map => ({ getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)) });
  return { local: storage(local), session: storage(session), sessionMap: session, store };
}

/** naechste-bewerbung.js on the page `/bewerbung?…` of that tab, after it has drawn its link. */
async function open(browserTab, search, { language = "de", satz = "stelle-sie" } = {}) {
  const doc = createDocument();
  const el = elOf(doc);
  const location = { search, hash: "", pathname: "/bewerbung", href: `http://127.0.0.1:8123/bewerbung${search}` };
  const replaced = [];
  const holen = async route => {
    if (route === "/api/bewerbungen") return clone({ bewerbungen: browserTab.store.entries });
    if (route === "/api/bewerben/auswahl") return { bewerbungen: [] };
    if (route === "/api/rav/auswahl") return { sichtbar: false, bewerbungen: [] };
    throw new Error(`unexpected route ${route}`);
  };
  const sandbox = {
    document: doc, location, URLSearchParams, console, localStorage: browserTab.local, sessionStorage: browserTab.session,
    history: { state: null, replaceState: (_state, _title, url) => replaced.push(url) },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  doc.documentElement.lang = language;
  if (language !== "de") sandbox.Uebersetzung = catalogFor(language);
  const crumbs = el("nav", { class: "crumbs", "aria-label": "Pfad" }, el("a", { href: "/bewerbungen" }, "Bewerbungen"));
  doc.body.append(crumbs, el("p", { id: "naechste-bewerbung", hidden: true }));
  sandbox.App = { holen, el, textsatz: async () => satz };
  for (const name of SCRIPTS) vm.runInContext(lies(name), context, { filename: name });
  await settle();
  const box = doc.getElementById("naechste-bewerbung");
  const links = box.querySelectorAll("a");
  return { box, links, text: box.textContent, replaced, doc, sandbox };
}

/** The page the link leads to, as the browser opens it from its href. */
const follow = (browserTab, link, options) => open(browserTab, link.getAttribute("href").replace("/bewerbung", ""), options);
const visible = node => node.textContent.replaceAll(",", "");  // the dot line adds a comma for screen readers only
/** What a screen reader reads of a node: its text without the parts marked aria-hidden. */
const spoken = node => node.children
  .map(child => (typeof child === "string" ? child : child.getAttribute("aria-hidden") === "true" ? "" : spoken(child))).join("");
const setStage = (browserTab, id, status) => {
  browserTab.store.entries = browserTab.store.entries.map(b => (b.id === id ? { ...b, status } : b));
};

// ---------- the order and the starting stage ----------

test("with three in «Bewerben» sorted by grade, «Nächste» follows the grade order (fails on main)", async () => {
  const browserTab = tab();
  const first = await open(browserTab, "?id=b2");
  assert.equal(first.box.hidden, false);
  assert.equal(first.links.length, 1);
  assert.equal(first.links[0].getAttribute("href"), "/bewerbung?id=b3&folge=Bewerben");
  assert.equal(visible(first.box), `1 von 3${NBSP}· Nächste in „Bewerben“${NBSP}›`);
  const second = await follow(browserTab, first.links[0]);
  assert.match(visible(second.box), /^2 von 3/);
  assert.equal(second.links[0].getAttribute("href"), "/bewerbung?id=b1&folge=Bewerben");
});

test("after the second is set to «Beworben» in the pill, «Nächste» still leads to the third «Bewerben» (fails on main)", async () => {
  const browserTab = tab();
  const first = await open(browserTab, "?id=b2");
  const second = await follow(browserTab, first.links[0]);
  setStage(browserTab, "b3", "Beworben");  // changed in the pill; the page reloads with the same address
  const again = await open(browserTab, "?id=b3&folge=Bewerben");
  assert.match(visible(again.box), /^2 von 3 · Nächste in „Bewerben“/);
  assert.equal(again.links[0].getAttribute("href"), second.links[0].getAttribute("href"));
  assert.equal(again.links[0].getAttribute("href"), "/bewerbung?id=b1&folge=Bewerben");
  const back = await open(browserTab, "?id=b2&folge=Bewerben");  // the back button: the sequence never reshuffles
  assert.match(visible(back.box), /^1 von 3/);
  assert.equal(back.links[0].getAttribute("href"), "/bewerbung?id=b1&folge=Bewerben", "skips the one no longer in «Bewerben»");
});

test("on the third, «Keine weitere in „Bewerben“» shows with the link «Zur Liste» (fails on main)", async () => {
  const browserTab = tab();
  await open(browserTab, "?id=b2");
  const last = await open(browserTab, "?id=b1&folge=Bewerben");
  assert.equal(visible(last.box), `3 von 3${NBSP}· Keine weitere in „Bewerben“${NBSP}· Zur Liste`);
  assert.deepEqual(last.links.map(link => [link.textContent, link.getAttribute("href")]), [["Zur Liste", "/bewerbungen"]]);
});

test("opened from the list, the stage of the application starts the sequence and the address keeps it (fails on main)", async () => {
  const browserTab = tab();
  const page = await open(browserTab, "?id=w1");
  assert.deepEqual(page.replaced, ["/bewerbung?id=w1&folge=Beworben"]);
  assert.deepEqual(JSON.parse(browserTab.sessionMap.get("bewerbung.folge")), { stand: "Beworben", ids: ["w1"] });
  assert.equal(page.box.hidden, true, "alone in its stage, nothing shows");
  const second = await open(browserTab, "?id=b2");
  assert.deepEqual(second.replaced, ["/bewerbung?id=b2&folge=Bewerben"]);
  assert.match(visible(second.box), /^1 von 3/);
});

test("a single application in «Gespräch» shows no #naechste-bewerbung (UI/UX ruling 6.12.2026)", async () => {
  const page = await open(tab(), "?id=s1");
  assert.equal(page.box.hidden, true);
  assert.equal(page.box.textContent, "");
  assert.equal(page.links.length, 0);
});

test("the list's stored search limits the sequence, and without a stored view the list's default order applies (fails on main)", async () => {
  const partTime = REGISTER.map(b => (b.id === "b1" || b.id === "b3" ? { ...b, notiz: "Teilzeit möglich" } : b));
  const view = { ansicht: "beworben", suche: "teilzeit", sortierung: { spalte: "note", richtung: "auf" } };
  const searched = tab({ entries: partTime, listView: JSON.stringify(view) });
  const page = await open(searched, "?id=b1");
  assert.equal(page.links[0].getAttribute("href"), "/bewerbung?id=b3&folge=Bewerben");
  assert.match(visible(page.box), /^1 von 2/);
  const plain = tab({ listView: null });
  const L = require("../seiten/uebersicht-logik.js");
  const order = L.mitSchritten(REGISTER, new Map(), new Map(), new Map(), L.todayIso())
    .map(row => row.bewerbung).filter(b => b.status === "Bewerben").map(b => b.id);
  const first = await open(plain, `?id=${order[0]}`);
  assert.equal(first.links[0].getAttribute("href"), `/bewerbung?id=${order[1]}&folge=Bewerben`);
});

test("a closed stage shows no link (fails on main)", async () => {
  const page = await open(tab(), "?id=z1");
  assert.equal(page.box.hidden, true);
  assert.equal(page.links.length, 0);
});

// ---------- the link itself ----------

test("the link's visible text is its name, with no «Vorherige» and no keyboard shortcut (UI/UX ruling 6.12.2026)", async () => {
  const page = await open(tab(), "?id=b2");
  assert.equal(page.links[0].hasAttribute("aria-label"), false);
  assert.equal(spoken(page.links[0]), "Nächste in „Bewerben“");
  assert.equal(page.box.querySelectorAll("a, button").length, 1);
  assert.equal((page.doc.listeners.keydown || []).length, 0);
});

test("the link comes right after the breadcrumb, on its row (fails on main)", () => {
  const html = lies("bewerbung.html");
  assert.match(html, /<\/span><\/nav>\s*<p class="[^"]*" id="naechste-bewerbung" hidden><\/p>/);
  const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map(match => match[1]);
  assert.ok(scripts.indexOf("naechste-bewerbung.js") > scripts.indexOf("naechste-bewerbung-logik.js"));
  assert.ok(scripts.indexOf("naechste-bewerbung-logik.js") > scripts.indexOf("uebersicht-logik.js"));
});

// ---------- the texts word for word ----------

test("the texts in German, French and English, with the stage's catalog name (fails on main)", async () => {
  const shown = {};
  for (const language of ["de", "fr", "en"]) {
    const browserTab = tab();
    const first = await open(browserTab, "?id=b2", { language });
    const last = await open(browserTab, "?id=b1&folge=Bewerben", { language });
    shown[language] = [visible(first.box), spoken(first.links[0]), first.links[0].hasAttribute("aria-label"), visible(last.box)];
  }
  assert.deepEqual(shown.de, [`1 von 3${NBSP}· Nächste in „Bewerben“${NBSP}›`, "Nächste in „Bewerben“", false,
    `3 von 3${NBSP}· Keine weitere in „Bewerben“${NBSP}· Zur Liste`]);
  assert.deepEqual(shown.fr, [fr("1 sur 3~· Suivante dans «~À postuler~»~›"), fr("Suivante dans «~À postuler~»"), false,
    fr("3 sur 3~· Plus aucune dans «~À postuler~»~· Vers la liste")]);
  assert.deepEqual(shown.en, [`1 of 3${NBSP}· Next in “To apply”${NBSP}›`, "Next in “To apply”", false,
    `3 of 3${NBSP}· No more in “To apply”${NBSP}· Back to the list`]);
});

test("the catalog no longer holds the link's former aria-label (UI/UX ruling 6.12.2026)", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(CATALOG, "bewerbung.json"), "utf8"));
  assert.equal(Object.hasOwn(catalog, "Nächste Bewerbung im Stand „{stand}“"), false);
  const logic = lies("naechste-bewerbung-logik.js");
  assert.doesNotMatch(logic, /Nächste Bewerbung im Stand/);
});
