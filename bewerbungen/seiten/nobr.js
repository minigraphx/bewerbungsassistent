"use strict";
// Names that must not break at their hyphen (#509, UI/UX 5.12.2026): «Job-Room» broke across lines in French and in
// narrow boxes. U+2011 is no way out, as the app font may lack it, and the catalog keeps its strings. So at render
// time every text node under the body that holds such a name is split into text nodes around a span.nobr
// (white-space: nowrap, stil.css). Only text nodes and elements are created, never HTML, so data stays text.
(global => {
  const NAMES = ["Job-Room"];
  const CLASS = "nobr";
  // Text there cannot hold an element, or belongs to what the person edits.
  const LEFT_ALONE = new Set(["OPTION", "SELECT", "TEXTAREA", "SCRIPT", "STYLE", "TITLE"]);
  const PATTERN = new RegExp(`(${NAMES.map(name => name.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|")})`);

  /** The text in parts, each { text } or { name } for a name to keep whole, in order; empty parts left out. */
  function parts(text) {
    return String(text).split(PATTERN).filter(Boolean).map(part => (NAMES.includes(part) ? { name: part } : { text: part }));
  }

  function leftAlone(node) {
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (LEFT_ALONE.has(parent.tagName) || parent.isContentEditable || parent.classList.contains(CLASS)) return true;
    }
    return false;
  }

  /**
   * One text node replaced by its parts, the names in span.nobr; nothing to do without a name. Several parts go into one
   * plain span: in a flex or grid box such as .btn, each loose part would be an item of its own, with the gap between
   * them on top of the space (UI/UX on #509: «Ouvrir  Job-Room»).
   */
  function wrapText(node) {
    if (!PATTERN.test(node.data) || leftAlone(node)) return;
    const doc = node.ownerDocument;
    const nodes = parts(node.data).map(part => {
      if (part.text !== undefined) return doc.createTextNode(part.text);
      const span = doc.createElement("span");
      span.className = CLASS;
      span.append(doc.createTextNode(part.name));
      return span;
    });
    if (nodes.length === 1) return node.replaceWith(nodes[0]);
    const whole = doc.createElement("span");
    whole.append(...nodes);
    node.replaceWith(whole);
  }

  /** Every text node in `root` (an element or a text node) with a name, wrapped. */
  function wrap(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) return wrapText(root);
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(wrapText);
  }

  /** Wraps what `root` holds now and whatever the page puts there later, as it renders. */
  function watch(root) {
    wrap(root);
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "characterData") wrap(record.target);
        else record.addedNodes.forEach(wrap);
      }
    }).observe(root, { childList: true, characterData: true, subtree: true });
  }

  const noBreak = { NAMES, parts, wrap, watch };
  if (typeof module !== "undefined") module.exports = noBreak;
  else {
    global.NoBreak = noBreak;
    if (document.body) watch(document.body);
    else document.addEventListener("DOMContentLoaded", () => watch(document.body));
  }
})(typeof window !== "undefined" ? window : globalThis);
