// The popup itself, with popup.html as fake elements and the worker's answers stubbed (as popup-run.test.mjs does).
// Shared by app-start.test.mjs (steps 7–20) and code-view.test.mjs (steps 14 and 15, #471).
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');

export function fakeElement(hidden = false, document = null) {
  const listeners = {};
  const classes = new Set();
  const attributes = new Map();
  return {
    hidden, disabled: false, readOnly: false, textContent: '', value: '', className: '', dataset: {}, children: [], listeners,
    selected: false,
    classList: {
      toggle: (n, on) => (on ? classes.add(n) : classes.delete(n)), add: (n) => classes.add(n), remove: (n) => classes.delete(n),
      contains: (n) => classes.has(n),
    },
    addEventListener: (type, f) => { listeners[type] = f; },
    replaceChildren(...nodes) { this.children = nodes; },
    append(...nodes) { this.children = [...this.children, ...nodes]; },
    setAttribute: (name, value) => { attributes.set(name, String(value)); },
    removeAttribute: (name) => { attributes.delete(name); },
    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    focus() { if (document) document.activeElement = this; },
    select() { this.selected = true; },
  };
}

export function fakeDocument() {
  const elements = new Map();
  const document = { elements, activeElement: null, documentElement: { lang: 'de' }, getElementById: (id) => elements.get(id), createElement: () => fakeElement() };
  for (const [, tag] of HTML.matchAll(/<[a-z0-9]+\s([^>]*\bid="[^"]+"[^>]*)>/g)) {
    elements.set(tag.match(/\bid="([^"]+)"/)[1], fakeElement(/(^|\s)hidden(\s|$)/.test(tag), document));
  }
  return document;
}

/** Waits until the popup has acted on everything that is already answered. */
export async function settle() {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

let loads = 0;
/**
 * `answer` is the worker's answer to `status`; a list gives one answer per call, the last one for every further call.
 * `session` holds what chrome.storage.session starts with; `code(message)` answers «code-verbinden», a promise too.
 */
export async function popupWith(answer, { os = 'mac', ui = 'de-CH', session = {}, code = () => ({ stand: 'passt-nicht' }) } = {}) {
  const document = fakeDocument();
  const sent = [];
  const opened = [];
  const changed = [];
  const stored = { ...session };
  const answers = Array.isArray(answer) ? [...answer] : [answer];
  const nextStatus = () => (answers.length > 1 ? answers.shift() : answers[0]);
  const reply = (message) => {
    if (message.art === 'status') return nextStatus();
    if (message.art === 'code-verbinden') return code(message);
    return { wartet: true };
  };
  globalThis.document = document;
  globalThis.window = { close() {}, open: (url) => { opened.push(url); return null; } };
  globalThis.chrome = {
    storage: {
      session: {
        get: async (key) => (typeof key === 'string' ? (key in stored ? { [key]: stored[key] } : {}) : { ...stored }),
        set: async (values) => { Object.assign(stored, values); },
        remove: async (key) => { delete stored[key]; },
      },
      local: { set: async () => {} },
      onChanged: { addListener: (f) => changed.push(f) },
    },
    runtime: {
      sendMessage: async (message) => { sent.push(message); return reply(message); },
      getPlatformInfo: async () => ({ os }),
    },
    i18n: { getUILanguage: () => ui },
    tabs: { query: async () => [], create: async () => { throw new Error('no tab for the link'); } },
  };
  loads += 1;
  await import(`../popup.js?state=${loads}`);
  await settle();
  const change = async (changes, area = 'session') => {
    for (const listener of changed) listener(changes, area);
  };
  return { $: (id) => document.elements.get(id), document, sent, opened, stored, change, settle };
}
