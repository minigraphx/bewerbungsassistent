// A small stand-in DOM for page tests that run a page's scripts in node:vm (#486): elements with children, attributes,
// listeners that bubble to the document, focus, simple selectors and timers the test moves forward by hand.
// Not a test file itself (no .test.cjs), so the runner only loads it through the tests that require it.
"use strict";

class FakeEvent {
  constructor(type, init = {}) {
    Object.assign(this, init);
    this.type = type;
    this.defaultPrevented = false;
    this.stopped = false;
  }

  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
}

const camel = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

// One compound selector such as button[role="menuitemradio"].x#y:checked; a list is split at commas.
// An attribute value may stand without quotes, as in [data-zahl=gemerkt].
const PART = /([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)"|=([\w-]+))?\]|:(checked)/g;
function parse(selector) {
  return selector.split(",").map(one => [...one.trim().matchAll(PART)].map(([, tag, id, cls, attr, quoted, bare, pseudo]) =>
    ({ tag, id, cls, attr, value: quoted ?? bare, pseudo })));
}

function createDocument() {
  const ids = new Map();
  const doc = { activeElement: null, title: "", documentElement: { dataset: {}, lang: "de" }, listeners: {} };

  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentElement = null;
      this.attrs = new Map();
      this.dataset = {};
      this.listeners = {};
      this.hidden = false;
      this.isDisabled = false;
      this.value = "";
      this.checked = false;
      this.open = false;
      this.style = {};
      this.ownerDocument = doc;
    }

    get id() { return this.attrs.get("id") || ""; }
    set id(value) { this.setAttribute("id", value); }
    get className() { return this.attrs.get("class") || ""; }
    set className(value) { this.attrs.set("class", String(value)); }
    // As Chrome does (focus fixup, #573): a control disabled while it has focus loses it to the body.
    get disabled() { return this.isDisabled; }
    set disabled(value) {
      this.isDisabled = Boolean(value);
      if (this.isDisabled && doc.activeElement === this) doc.activeElement = doc.body;
    }
    get type() { return this.attrs.get("type") || ""; }
    set type(value) { this.attrs.set("type", String(value)); }

    get classList() {
      const names = () => this.className.split(/\s+/).filter(Boolean);
      return {
        add: (...more) => { this.className = [...new Set([...names(), ...more])].join(" "); },
        remove: (...less) => { this.className = names().filter(name => !less.includes(name)).join(" "); },
        contains: name => names().includes(name),
        toggle: (name, on) => {
          const wanted = on === undefined ? !names().includes(name) : on;
          if (wanted) this.classList.add(name); else this.classList.remove(name);
          return wanted;
        },
      };
    }

    setAttribute(name, value) {
      const text = String(value);
      if (name === "hidden") this.hidden = true;
      else if (name === "disabled") this.disabled = true;
      else if (name === "value") this.value = text;
      else if (name === "checked") this.checked = true;
      else if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = text;
      else this.attrs.set(name, text);
      if (name === "id") ids.set(text, this);
    }

    getAttribute(name) {
      if (name === "hidden") return this.hidden ? "" : null;
      if (name === "disabled") return this.disabled ? "" : null;
      if (name.startsWith("data-")) return this.dataset[camel(name.slice(5))] ?? null;
      return this.attrs.has(name) ? this.attrs.get(name) : null;
    }

    hasAttribute(name) { return this.getAttribute(name) !== null; }

    toggleAttribute(name, force) {
      const wanted = force === undefined ? !this.hasAttribute(name) : Boolean(force);
      if (wanted) this.setAttribute(name, "");
      else this.removeAttribute(name);
      return wanted;
    }

    removeAttribute(name) {
      if (name === "hidden") this.hidden = false;
      else if (name === "disabled") this.disabled = false;
      else if (name.startsWith("data-")) delete this.dataset[camel(name.slice(5))];
      else this.attrs.delete(name);
    }

    get textContent() {
      return this.children.map(child => (typeof child === "string" ? child : child.textContent)).join("");
    }

    set textContent(value) {
      this.replaceChildren(...(value === "" || value === null || value === undefined ? [] : [String(value)]));
    }

    get isConnected() {
      let node = this;
      while (node.parentElement) node = node.parentElement;
      return node === doc.body;
    }

    // As the browser: append(null) writes «null», only App.el leaves empty children out.
    append(...nodes) {
      for (const node of nodes.flat()) {
        if (node !== null && typeof node === "object") {
          node.remove();
          node.parentElement = this;
          this.children.push(node);
        } else {
          this.children.push(String(node));
        }
      }
    }

    replaceChildren(...nodes) {
      for (const child of this.children) if (typeof child === "object") child.parentElement = null;
      this.children = [];
      this.append(...nodes);
    }

    remove() {
      if (!this.parentElement) return;
      const siblings = this.parentElement.children;
      siblings.splice(siblings.indexOf(this), 1);
      this.parentElement = null;
    }

    after(...nodes) {
      const parent = this.parentElement;
      const place = parent.children.indexOf(this) + 1;
      const tail = parent.children.splice(place);
      parent.append(...nodes);
      parent.children.push(...tail);
    }

    before(...nodes) {
      const parent = this.parentElement;
      const tail = parent.children.splice(parent.children.indexOf(this));
      parent.append(...nodes);
      parent.children.push(...tail);
    }

    prepend(...nodes) {
      const tail = this.children.splice(0);
      this.append(...nodes);
      this.children.push(...tail);
    }

    get firstElementChild() { return this.children.find(child => typeof child === "object") || null; }

    contains(node) {
      for (let at = node; at; at = at.parentElement) if (at === this) return true;
      return false;
    }

    focus() { doc.activeElement = this; }
    blur() { if (doc.activeElement === this) doc.activeElement = null; }
    scrollIntoView() {}
    // No layout here: a test sets `rect` to say where an element is and how tall it is.
    getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, ...this.rect }; }
    showModal() { this.open = true; }
    close() { this.open = false; }

    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    removeEventListener(type, handler) { this.listeners[type] = (this.listeners[type] || []).filter(h => h !== handler); }

    dispatchEvent(event) {
      event.target ||= this;
      for (let node = this; node && !event.stopped; node = node.parentElement) {
        event.currentTarget = node;
        for (const handler of [...(node.listeners[event.type] || [])]) handler.call(node, event);
      }
      if (!event.stopped) for (const handler of [...(doc.listeners[event.type] || [])]) handler.call(doc, event);
      return !event.defaultPrevented;
    }

    /** As a browser clicks: nothing on a disabled control, a submit button submits its form. */
    click() {
      if (this.disabled) return;
      const allowed = this.dispatchEvent(new FakeEvent("click"));
      const form = this.closest("form");
      if (allowed && this.tagName === "BUTTON" && this.type === "submit" && form) form.dispatchEvent(new FakeEvent("submit"));
    }

    matches(selector) {
      return parse(selector).some(parts => parts.length > 0 && parts.every(p =>
        (!p.tag || this.tagName === p.tag.toUpperCase()) && (!p.id || this.id === p.id)
        && (!p.cls || this.classList.contains(p.cls)) && (!p.pseudo || this.checked)
        && (!p.attr || (p.value === undefined ? this.hasAttribute(p.attr) : this.getAttribute(p.attr) === p.value))));
    }

    closest(selector) {
      for (let at = this; at; at = at.parentElement) if (at.matches(selector)) return at;
      return null;
    }

    querySelectorAll(selector) {
      const found = [];
      const walk = node => node.children.forEach(child => {
        if (typeof child !== "object") return;
        if (child.matches(selector)) found.push(child);
        walk(child);
      });
      walk(this);
      return found;
    }

    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }

  doc.body = new Element("body");
  doc.createElement = tag => new Element(tag);
  // An SVG element is an element here too; the namespace only matters to a real browser's rendering.
  doc.createElementNS = (_namespace, tag) => new Element(tag);
  doc.createTextNode = text => String(text);
  /** An id the page asks for and the test did not build stands in as a div on the page. */
  doc.getElementById = id => {
    if (!ids.has(id)) {
      const made = new Element("div");
      made.id = id;
      doc.body.append(made);
    }
    return ids.get(id);
  };
  doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
  doc.querySelector = selector => doc.body.querySelector(selector);
  doc.addEventListener = (type, handler) => { (doc.listeners[type] ||= []).push(handler); };
  doc.removeEventListener = (type, handler) => { doc.listeners[type] = (doc.listeners[type] || []).filter(h => h !== handler); };
  doc.dispatchEvent = event => {
    event.target ||= doc;
    for (const handler of [...(doc.listeners[event.type] || [])]) handler.call(doc, event);
    return !event.defaultPrevented;
  };
  return doc;
}

/** App.el on the stand-in document, as app.js builds elements. */
function elOf(doc) {
  return (tag, attributes = {}, ...children) => {
    const made = doc.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) {
      if (value === false || value === null || value === undefined) continue;
      if (name.startsWith("on")) made.addEventListener(name.slice(2), value);
      else if (name === "class") made.className = value;
      else made.setAttribute(name, value === true ? "" : value);
    }
    made.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return made;
  };
}

/** setTimeout and clearTimeout the test moves forward with `advance(ms)`. */
function fakeTimers() {
  let now = 0;
  let next = 1;
  const waiting = new Map();
  return {
    setTimeout: (callback, ms = 0) => { waiting.set(next, { at: now + ms, callback }); return next++; },
    clearTimeout: handle => { waiting.delete(handle); },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...waiting.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        waiting.delete(due[0]);
        now = due[1].at;
        due[1].callback();
      }
      now = until;
    },
  };
}

/** A key pressed on an element, as keydown with its key; returns the event to read defaultPrevented. */
function press(element, key, init = {}) {
  const event = new FakeEvent("keydown", { key, ...init });
  element.dispatchEvent(event);
  return event;
}

const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(resolve => setImmediate(resolve)); };

module.exports = { FakeEvent, createDocument, elOf, fakeTimers, press, settle };
