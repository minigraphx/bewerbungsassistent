// The box with the code to connect the extension (#470, UI/UX ruling), with a small stand-in DOM and clock: one code box
// per page, «Kopiert.» as a status that turns back, the connected line in the success style, and a double use that
// takes the deleted pairing off the page at the moment its text shows. Codes and numbers invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const logik = require("../seiten/verbindungscode-logik.js");

const SCRIPT = fs.readFileSync(path.join(__dirname, "..", "seiten", "verbindungscode.js"), "utf8");
const CODES = ["ACD4F7KMXQ", "HJK2M3NPQR", "TVW4X5Y6AC"];
const words = logik.words("stelle-sie");

class FakeText {
  constructor(text) { this.data = String(text); this.parent = null; }
  get textContent() { return this.data; }
}

class FakeElement {
  constructor(tag) {
    Object.assign(this, { tagName: tag.toUpperCase(), attrs: new Map(), children: [], parent: null, listeners: {},
      className: "", dataset: {} });
  }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  get hidden() { return this.attrs.has("hidden"); }
  set hidden(value) { if (value) this.attrs.set("hidden", ""); else this.attrs.delete("hidden"); }
  append(...nodes) {
    for (const given of nodes) {
      const node = given instanceof FakeElement || given instanceof FakeText ? given : new FakeText(given);
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  get textContent() { return this.children.map(child => child.textContent).join(""); }
  set textContent(text) { this.replaceChildren(String(text)); }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  click() { for (const handler of this.listeners.click || []) handler({ type: "click", target: this }); }
  scrollIntoView() {}
  all() { return this.children.filter(c => c instanceof FakeElement).flatMap(c => [c, ...c.all()]); }
  shown() {
    for (let node = this; node; node = node.parent) if (node.hidden) return false;
    return true;
  }
  button(text) { return this.all().find(e => e.tagName === "BUTTON" && e.textContent === text && e.shown()) || null; }
  byClass(name) { return this.all().find(e => e.className.split(/\s+/).includes(name)) || null; }
}

function el(tag, attributes = {}, ...children) {
  const element = new FakeElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "class") element.className = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) element.append(child);
  return element;
}

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };

/** A page with `count` boxes; `stand` answers /api/erweiterung/stand, set per test. */
function page(count = 1) {
  const clock = { now: 1_000_000, timers: [], next: 1 };
  const state = { codes: [], issued: [], clipboard: null, changed: 0 };
  const timer = repeat => (fn, ms) => {
    const id = clock.next++;
    clock.timers.push({ id, fn, ms, at: clock.now + ms, repeat });
    return id;
  };
  const clear = id => { clock.timers = clock.timers.filter(t => t.id !== id); };
  const window = {
    VerbindungscodeLogik: logik,
    App: {
      el,
      holen: async route => {
        assert.equal(route, "/api/erweiterung/stand");
        return { codes: state.codes };
      },
      senden: async route => {
        assert.equal(route, "/api/erweiterung/code");
        const nummer = `n${state.issued.length + 1}`;
        state.issued.push(nummer);
        return { code: CODES[(state.issued.length - 1) % CODES.length], nummer };
      },
    },
  };
  const context = {
    window,
    navigator: { clipboard: { writeText: async text => { state.clipboard = text; } } },
    setInterval: timer(true), clearInterval: clear, setTimeout: timer(false), clearTimeout: clear,
    Date: { now: () => clock.now },
  };
  vm.runInNewContext(SCRIPT, context);
  const hosts = Array.from({ length: count }, () => el("div"));
  for (const host of hosts) window.Verbindungscode.mount(host, { satz: "stelle-sie", onPairingsChanged: () => { state.changed += 1; } });
  async function tick(ms) {
    const end = clock.now + ms;
    for (;;) {
      const due = clock.timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      clock.now = due.at;
      if (due.repeat) due.at += due.ms;
      else clear(due.id);
      due.fn();
      await flush();
    }
    clock.now = end;
  }
  const setStand = (nummer, stand, extra = {}) => { state.codes = [{ nummer, stand, ...extra }]; };
  return { hosts, state, tick, setStand };
}

const showIn = async host => { host.button(words.show).click(); await flush(); };

test("while one box shows a code, no other box of the page offers «Code zum Verbinden anzeigen»", async () => {
  const { hosts: [first, second], tick, setStand } = page(2);
  assert.ok(first.button(words.show) && second.button(words.show), "both boxes offer a code at first");
  await showIn(first);
  assert.ok(first.byClass("connect-code__value"), "the first box shows its code");
  assert.equal(second.button(words.show), null, "a second click elsewhere cannot void the code");
  setStand("n1", "abgelaufen");
  await tick(logik.FOLLOW_MS);
  assert.ok(first.button(words.show) && second.button(words.show), "with the code run out, both offer one again");
});

test("«Kopiert.» shows as a status without the look of a link and turns back to «Kopieren» after two seconds", async () => {
  const { hosts: [box], state, tick, setStand } = page();
  await showIn(box);
  setStand("n1", "offen");
  box.button(words.copy).click();
  await flush();
  assert.equal(state.clipboard, CODES[0]);
  const copied = box.button(words.copied);
  assert.ok(copied, "the button says «Kopiert.»");
  assert.ok("copied" in copied.dataset, "styled as a status: no underline");
  assert.equal(box.all().find(e => e.getAttribute("role") === "status" && e.textContent === words.copied)?.tagName, "SPAN",
               "screen readers hear «Kopiert.»");
  await tick(logik.COPIED_MS);
  const back = box.button(words.copy);
  assert.ok(back && !("copied" in back.dataset), "back to «Kopieren»");
});

test("the connected line has the success style and the box still catches a double use of the same code", async () => {
  const { hosts: [box], state, tick, setStand } = page();
  await showIn(box);
  setStand("n1", "verbunden", { browser: "chrome" });
  await tick(logik.FOLLOW_MS);
  const line = box.byClass("connect-code__ok");
  assert.equal(line?.textContent, words.connected("Chrome"));
  assert.equal(state.changed, 1, "the card loads its pairings");
  setStand("n1", "doppelt");
  await tick(logik.FOLLOW_MS);
  assert.equal(state.changed, 2, "the deleted pairing leaves the card with the double-use text");
  assert.ok(box.textContent.includes(words.twice));
  assert.deepEqual(state.issued, ["n1", "n2"], "and a new code shows at once");
  assert.ok(box.byClass("connect-code__value"));
});

test("a double use straight from the open code takes the pairing off the card at the same moment", async () => {
  const { hosts: [box], state, tick, setStand } = page();
  await showIn(box);
  setStand("n1", "doppelt");
  await tick(logik.FOLLOW_MS);
  assert.equal(state.changed, 1);
  assert.ok(box.textContent.includes(words.twice));
  assert.equal(state.issued.length, 2);
});

test("a connected box stays connected when another page replaces the code, and stops asking once it ran out", async () => {
  const { hosts: [box], tick, setStand } = page();
  await showIn(box);
  setStand("n1", "verbunden", { browser: "edge" });
  await tick(logik.FOLLOW_MS);
  setStand("n1", "ersetzt");
  await tick(logik.FOLLOW_MS);
  assert.equal(box.byClass("connect-code__ok")?.textContent, words.connected("Edge"), "no «abgelaufen» over it");
  assert.ok(!box.textContent.includes(words.expired));
});

test("after ten minutes a connected box stops asking", async () => {
  const { hosts: [box], state, tick, setStand } = page();
  await showIn(box);
  setStand("n1", "verbunden", { browser: "chrome" });
  await tick(logik.FOLLOW_MS);
  await tick(logik.CODE_MS + logik.FOLLOW_MS);
  setStand("n1", "doppelt");
  await tick(logik.FOLLOW_MS * 3);
  assert.equal(state.changed, 1, "the box no longer follows a code that cannot be used again");
});
