// Status messages behave the same on every page (#215): warnings and errors can be closed and stay until then,
// other messages fade after about eight seconds unless the pointer or the focus is on them.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const meldungen = require("../seiten/meldungen.js");

const SEITEN = path.join(__dirname, "..", "seiten");

// A small fake DOM: only what the helper may use.
class FakeText {
  constructor(text) { this.textContent = String(text); this.parentNode = null; }
}

class FakeElement {
  constructor(document, tag) {
    this.ownerDocument = document;
    this.tagName = tag.toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach(n => this.classes.add(n)),
      remove: (...names) => names.forEach(n => this.classes.delete(n)),
      contains: name => this.classes.has(name),
      toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)),
    };
  }
  get className() { return [...this.classes].join(" "); }
  set className(value) { this.classes = new Set(String(value).split(/\s+/).filter(Boolean)); }
  get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value) { this.replaceChildren(...(value === "" ? [] : [new FakeText(value)])); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...nodes) {
    for (const node of nodes) {
      const child = typeof node === "string" ? new FakeText(node) : node;
      child.parentNode = this;
      this.childNodes.push(child);
    }
  }
  replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this);
    this.parentNode = null;
  }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  fire(type, init = {}) {
    for (let n = this; n; n = n.parentNode) for (const h of n.listeners?.[type] || []) h({ type, target: this, ...init });
  }
  find(tag) {
    for (const child of this.childNodes) {
      if (child.tagName === tag) return child;
      const inner = child.find?.(tag);
      if (inner) return inner;
    }
    return null;
  }
}

function fakeDocument() {
  const document = { activeElement: null };
  document.createElement = tag => new FakeElement(document, tag);
  document.createTextNode = text => new FakeText(text);
  return document;
}

const zeile = (klasse = "status-line") => {
  const element = fakeDocument().createElement("p");
  element.className = klasse;
  return element;
};
const knopf = element => element.find("BUTTON");
const SCHLIESSEN = "Meldung schliessen";

test.beforeEach(context => context.mock.timers.enable({ apis: ["setTimeout"] }));

test("an error shows a close button and stays until it is used", context => {
  const element = zeile();

  meldungen.zeige(element, "Speichern fehlgeschlagen", "fehler");
  context.mock.timers.tick(60_000);

  assert.equal(element.dataset.level, "danger");
  assert.match(element.textContent, /Speichern fehlgeschlagen/);
  const schliessen = knopf(element);
  assert.equal(schliessen.getAttribute("aria-label"), SCHLIESSEN);
  assert.equal(schliessen.getAttribute("type"), "button");
  assert.equal(schliessen.getAttribute("tabindex"), null);  // a button: reachable with the keyboard
  schliessen.fire("click");
  assert.equal(element.textContent, "");
  assert.equal(element.dataset.level, undefined);
});

test("a warning can be closed as well and keeps its level", context => {
  const element = zeile();

  meldungen.zeige(element, "Nicht gespeichert", "hinweis");
  context.mock.timers.tick(60_000);

  assert.equal(element.dataset.level, "warning");
  assert.equal(knopf(element).getAttribute("aria-label"), SCHLIESSEN);
});

for (const [stufe, level] of [["ok", "success"], ["success", "success"], ["", undefined]]) {
  test(`a ${stufe || "neutral"} message fades after about eight seconds and has nothing to close`, context => {
    const element = zeile();

    meldungen.zeige(element, "Gespeichert", stufe);
    assert.equal(knopf(element), null);
    assert.equal(element.dataset.level, level);
    context.mock.timers.tick(meldungen.AUSBLENDEN_MS - 100);
    assert.equal(element.textContent, "Gespeichert");
    context.mock.timers.tick(100);

    assert.equal(element.textContent, "");
  });
}

test("the pointer on a message keeps it until the pointer leaves", context => {
  const element = zeile();
  meldungen.zeige(element, "Gespeichert", "ok");

  element.fire("mouseenter");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS * 3);
  assert.equal(element.textContent, "Gespeichert");
  element.fire("mouseleave");

  assert.equal(element.textContent, "");
});

test("the focus inside a message keeps it until the focus leaves", context => {
  const element = zeile();
  meldungen.zeige(element, "Gespeichert", "ok");

  element.fire("focusin");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS * 3);
  assert.equal(element.textContent, "Gespeichert");
  element.fire("focusout", { relatedTarget: null });

  assert.equal(element.textContent, "");
});

test("a focused button that is removed takes the focus with it, so the next message fades", context => {
  const element = zeile();
  meldungen.zeige(element, "Fehler", "fehler");
  const schliessen = knopf(element);

  schliessen.fire("focusin");
  schliessen.fire("click");  // the button is gone; browsers send no focusout the line can rely on
  meldungen.zeige(element, "Gespeichert", "ok");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS);

  assert.equal(element.textContent, "");
});

test("an action used with the keyboard lets its own success fade", context => {
  const element = zeile();
  meldungen.zeige(element, "Der Browser lädt die Sicherung herunter.", "", {
    aktion: { text: "Datei ist gespeichert", ausfuehren: () => meldungen.zeige(element, "Danke, vermerkt.", "ok") },
  });
  const aktion = element.childNodes.find(n => n.textContent === "Datei ist gespeichert");

  aktion.fire("focusin");
  aktion.fire("click");
  assert.equal(element.textContent, "Danke, vermerkt.");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS);

  assert.equal(element.textContent, "");
});

test("the pointer that leaves before the time is up leaves the message its time", context => {
  const element = zeile();
  meldungen.zeige(element, "Gespeichert", "ok");

  element.fire("mouseenter");
  element.fire("mouseleave");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS - 100);

  assert.equal(element.textContent, "Gespeichert");
});

test("a newer message replaces the older one and gets its own time", context => {
  const element = zeile();
  meldungen.zeige(element, "Erste", "ok");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS - 1000);

  meldungen.zeige(element, "Zweite", "ok");
  context.mock.timers.tick(2000);
  assert.equal(element.textContent, "Zweite");

  meldungen.zeige(element, "Fehler danach", "fehler");
  context.mock.timers.tick(meldungen.AUSBLENDEN_MS * 2);
  assert.match(element.textContent, /Fehler danach/);
});

test("a success after an error takes the close button away", () => {
  const element = zeile();
  meldungen.zeige(element, "Fehler", "fehler");

  meldungen.zeige(element, "Gespeichert", "ok");

  assert.equal(knopf(element), null);
  assert.equal(element.dataset.level, "success");
});

test("a message with an action stays until the action is used", context => {
  const element = zeile();
  let used = 0;

  meldungen.zeige(element, "Der Browser lädt die Sicherung herunter.", "", { aktion: { text: "Datei ist gespeichert", ausfuehren: () => { used += 1; } } });
  context.mock.timers.tick(60_000);
  assert.match(element.textContent, /Datei ist gespeichert/);
  const buttons = element.childNodes.filter(n => n.tagName === "BUTTON");
  assert.equal(buttons.length, 2);  // the action and the close button
  buttons.find(b => b.textContent === "Datei ist gespeichert").fire("click");

  assert.equal(used, 1);
  assert.equal(element.textContent, "");
});

test("a message with an action can be closed without using it", () => {
  const element = zeile();
  let used = 0;
  meldungen.zeige(element, "Bitte bestätigen", "", { aktion: { text: "Ja", ausfuehren: () => { used += 1; } } });

  element.childNodes.find(n => n.getAttribute?.("aria-label") === SCHLIESSEN).fire("click");

  assert.equal(used, 0);
  assert.equal(element.textContent, "");
});

test("an empty text clears the message", () => {
  const element = zeile();
  meldungen.zeige(element, "Fehler", "fehler");

  meldungen.zeige(element, "");

  assert.equal(element.textContent, "");
  assert.equal(element.dataset.level, undefined);
});

test("a message can be a node as well as a text", () => {
  const element = zeile();
  const link = element.ownerDocument.createElement("a");
  link.append("Anleitung");

  meldungen.zeige(element, ["Siehe ", link], "hinweis");

  assert.match(element.textContent, /^Siehe Anleitung/);
});

test("lines of the older kind keep their class for the look", () => {
  const element = zeile("status");

  meldungen.zeige(element, "Fehler", "fehler");
  assert.ok(element.classList.contains("fehler") && element.classList.contains("status"));
  meldungen.zeige(element, "Gut", "ok");
  assert.ok(element.classList.contains("ok") && !element.classList.contains("fehler"));
});

// Lines in a list of findings (the search page's problems and hints, the import result): the same close button

const liste = () => fakeDocument().createElement("ul");

for (const [stufe, level] of [["fehler", "danger"], ["hinweis", "warning"]]) {
  test(`a ${stufe} line in a list can be closed and leaves the other lines`, () => {
    const ul = liste();
    const geschlossen = [];
    const zeile = meldungen.listenZeile(ul.ownerDocument, "jobs.ch: 36 Suchen ausgelassen (höchstens 30).", stufe,
      { beiSchliessen: () => geschlossen.push(stufe) });
    const andere = meldungen.listenZeile(ul.ownerDocument, "Andere Zeile", stufe);
    ul.append(zeile, andere);

    assert.equal(zeile.tagName, "LI");
    assert.equal(zeile.dataset.stufe, stufe);  // keeps the look of `.befunde` lines
    assert.equal(zeile.dataset.level, level);
    assert.ok(zeile.classList.contains("status--closable"));
    const schliessen = knopf(zeile);
    assert.equal(schliessen.getAttribute("aria-label"), SCHLIESSEN);
    assert.equal(schliessen.getAttribute("type"), "button");
    schliessen.fire("click");
    assert.deepEqual(ul.childNodes, [andere]);
    assert.deepEqual(geschlossen, [stufe]);
  });
}

test("a success line in a list has nothing to close", () => {
  const zeile = meldungen.listenZeile(fakeDocument(), "Angelegt: cv.yaml", "ok");
  assert.equal(zeile.dataset.stufe, "ok");
  assert.equal(knopf(zeile), null);
  assert.match(zeile.textContent, /Angelegt: cv.yaml/);
});

test("a list line that must stay has no close button (G92: the cuts of a CV over its limit)", () => {
  const zeile = meldungen.listenZeile(fakeDocument(), "Lebenslauf: 3 Seiten, erlaubt sind höchstens 2.", "hinweis",
    { schliessbar: false });
  assert.equal(zeile.dataset.level, "warning");
  assert.equal(knopf(zeile), null);
  assert.ok(!zeile.classList.contains("status--closable"));
});

test("a message shown again unchanged is not written anew, so a live region does not say it twice", () => {
  const element = zeile();
  meldungen.zeigeNeu(element, "Noch nicht freigegeben.", "hinweis");
  const first = element.childNodes[0];

  meldungen.zeigeNeu(element, "Noch nicht freigegeben.", "hinweis");
  assert.equal(element.childNodes[0], first);

  meldungen.zeigeNeu(element, "Noch nicht freigegeben.", "ok");
  assert.notEqual(element.childNodes[0], first, "another level is another message");
  const second = element.childNodes[0];
  meldungen.zeigeNeu(element, "Freigegeben am 16.11.2026.", "ok");
  assert.notEqual(element.childNodes[0], second);
  assert.match(element.textContent, /Freigegeben am/);
  meldungen.zeigeNeu(element, "", "");
  assert.equal(element.textContent, "");
});

test("a list line can hold a link", () => {
  const document = fakeDocument();
  const link = document.createElement("a");
  link.append("Wohnort fehlt");
  const zeile = meldungen.listenZeile(document, link, "hinweis");
  assert.equal(zeile.find("A"), link);
  assert.ok(knopf(zeile));
});

// Every page uses the one helper

const scripts = fs.readdirSync(SEITEN).filter(name => name.endsWith(".js") && name !== "meldungen.js");
const pages = fs.readdirSync(SEITEN).filter(name => name.endsWith(".html"));

test("no page sets the level or the class of a message itself", () => {
  for (const name of scripts) {
    const code = fs.readFileSync(path.join(SEITEN, name), "utf8");
    assert.doesNotMatch(code, /\.dataset\.level\s*=(?!=)|delete [^;]*\.dataset\.level|className\s*=\s*["'`]status/, name);
  }
});

test("no page builds a warning or error line without the close button", () => {
  for (const name of scripts) {
    const code = fs.readFileSync(path.join(SEITEN, name), "utf8");
    // Any level set by hand, literal or computed, would skip the close button for a warning or an error.
    assert.doesNotMatch(code, /["']data-stufe["']\s*:/, name);
  }
});

test("every page loads the helper before app.js", () => {
  for (const name of pages) {
    const html = fs.readFileSync(path.join(SEITEN, name), "utf8");
    const helper = html.indexOf('<script src="/meldungen.js"></script>');
    assert.ok(helper >= 0 && helper < html.indexOf('<script src="/app.js"></script>'), name);
  }
});

// At phone width a closable line keeps its text readable (#335)

/** The bodies of every `@media <query> {…}` block in `css`, and the css without any media block. */
function mediaBlocks(css, query) {
  const bodies = [];
  let outside = "";
  let rest = css;
  for (let start = rest.indexOf("@media"); start >= 0; start = rest.indexOf("@media")) {
    const open = rest.indexOf("{", start);
    let depth = 1;
    let end = open + 1;
    for (; depth > 0 && end < rest.length; end += 1) depth += rest[end] === "{" ? 1 : rest[end] === "}" ? -1 : 0;
    if (rest.slice(start, open).includes(query)) bodies.push(rest.slice(open + 1, end - 1));
    outside += rest.slice(0, start);
    rest = rest.slice(end);
  }
  return { bodies, outside: outside + rest };
}

test("at 375 px a closable line with an action puts its text on its own row, the action and close below", () => {
  const { bodies } = mediaBlocks(fs.readFileSync(path.join(SEITEN, "stil.css"), "utf8"), "(max-width: 600px)");
  const phone = bodies.join("\n");
  assert.match(phone, /(^|[\s}])\.status--closable:has\(\.status__action\) \{ flex-wrap: wrap; \}/);
  assert.match(phone, /(^|[\s}])\.status--closable:has\(\.status__action\) \.status__text \{ flex-basis: 100%; \}/);
});

test("a closable line with only the close button keeps it beside its text at every width", () => {
  const css = fs.readFileSync(path.join(SEITEN, "stil.css"), "utf8");
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/flex-wrap:\s*wrap|flex-basis:\s*100%/.test(body)) continue;
    for (const selector of selectors.split(",").filter(part => /status--closable|status__text/.test(part))) {
      assert.match(selector, /\.status--closable:has\(\.status__action\)/, selector.trim());
    }
  }
});

test("at 1280 px a closable line stays one row: text, buttons, close", () => {
  const { outside } = mediaBlocks(fs.readFileSync(path.join(SEITEN, "stil.css"), "utf8"), "(max-width: 600px)");
  assert.match(outside, /\.status--closable \{ display: flex; align-items: center; gap: var\(--space-2\); \}/);
  assert.match(outside, /\.status--closable \.status__text \{ flex: 1; min-width: 0; \}/);
  assert.doesNotMatch(outside, /status--closable[^{]*\{[^}]*flex-wrap/);
  assert.doesNotMatch(outside, /status__text[^{]*\{[^}]*flex-basis/);
});

test("no page styles a closable line by its id", () => {
  for (const name of fs.readdirSync(SEITEN).filter(file => file.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(SEITEN, name), "utf8");
    assert.doesNotMatch(css, /#[\w-]+(\.status--closable| \.status__text)/, name);
  }
});

test("an ok message asked to stay does not fade, and can be closed (#570: a copy line that fades makes the rows jump)", context => {
  const element = zeile();

  meldungen.zeige(element, "Kopiert: 20.11.2026", "ok", { bleiben: true });
  context.mock.timers.tick(60_000);

  assert.equal(element.dataset.level, "success");
  assert.match(element.textContent, /Kopiert: 20\.11\.2026/);
  knopf(element).fire("click");
  assert.equal(element.textContent, "");
});

test("closing a message hands the focus back to the button it is about (#570), so it does not drop to the page", context => {
  const element = zeile();
  const focused = [];
  const zurueck = { focus: () => focused.push("trigger") };

  meldungen.zeige(element, "Kopiert: 20.11.2026", "ok", { bleiben: true, zurueck });
  knopf(element).fire("click");

  assert.equal(element.textContent, "");
  assert.deepEqual(focused, ["trigger"]);
});

test("a message asked to stay without a close button keeps its words and has no button (#573)", context => {
  const element = zeile();

  meldungen.zeige(element, "Erfunden: «Data Engineer» steht jetzt unter «Nicht jetzt».", "", { bleiben: true, schliessbar: false });
  context.mock.timers.tick(60_000);

  assert.match(element.textContent, /steht jetzt unter/);
  assert.equal(knopf(element), null, "no close button");
  assert.ok(!element.classList.contains("status--closable"));
});
