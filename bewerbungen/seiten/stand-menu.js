"use strict";
// The stage of an application as a menu button (#486, B1): the pill «Beworben» with its chevron opens a menu of every
// stage with the current one marked. «Gespräch» asks for the date in a small popover, «Zurückgezogen» and «Verworfen»
// take the two clicks of App.bestaetigen. Esc closes, the arrows, Home and End move; after a change the focus is back on the pill.
// One component, so the list rows (A2a) can use it too: the caller saves in `choose` and announces the change.
// Rules without DOM in stand-menu-logik.js; tests in tests/stand_menu.test.cjs.
(function (global) {
  const logic = () => global.StandMenuLogik;
  const Texte = { t: (deutsch, werte) => global.Texte.t(deutsch, werte) };
  const SVG = "http://www.w3.org/2000/svg";
  const CARET = { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", "stroke-width": "2",
    "stroke-linecap": "round", "stroke-linejoin": "round", class: "stage-menu__caret", "aria-hidden": "true", focusable: "false" };

  /** The chevron-down after the stage (UI/UX ruling 6.12.2026, D): drawn, so it takes the pill's colour in every theme. */
  function caret(document) {
    const svg = document.createElementNS(SVG, "svg");
    for (const [attribute, value] of Object.entries(CARET)) svg.setAttribute(attribute, value);
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", "M3.5 5.25 7 8.75l3.5-3.5");  // kein UI-Text: path data
    svg.append(path);
    return svg;
  }

  /**
   * The menu for one application. `id` prefixes the ids of its list and date field; `name(stage)` words a stage;
   * `date()` is the date the popover offers; `choose(stage, { gespraech_am })` saves and redraws; `failed(error)`
   * hears what `choose` threw. Returns { root, button, update, pick, openDate, focus }.
   */
  function create({ el, document, id, stages, current, name, date, bestaetigen, choose,
    failed = fehler => global.reportError?.(fehler) }) {
    let stage = current;
    let opener = null;
    const listId = `${id}-menu`;
    const fieldId = `${id}-datum`;

    const label = el("span", { class: "stage-menu__name" });
    const button = el("button", { type: "button", class: "marke-status stage-menu__button", "aria-haspopup": "menu",
      "aria-expanded": "false", "aria-controls": listId },
    label, caret(document), el("span", { class: "visually-hidden" }, ` ${Texte.t("Stand ändern")}`));
    const items = stages.map(itemFor);
    const list = el("ul", { class: "stage-menu__list", role: "menu", id: listId, "aria-label": Texte.t("Stand ändern"), hidden: true },
      items.map(item => el("li", { role: "none" }, item)));
    const field = el("input", { type: "date", class: "input", id: fieldId, required: true });
    const popover = el("form", { class: "stage-popover", "aria-label": Texte.t("Gespräch am"), hidden: true },
      el("label", { class: "field__label", for: fieldId }, Texte.t("Gespräch am")), field,
      el("button", { type: "submit", class: "btn btn--primary btn--sm" }, Texte.t("Speichern")));
    const root = el("span", { class: "stage-menu" }, button, list, popover);

    function itemFor(itemStage) {
      const item = el("button", { type: "button", role: "menuitemradio", class: "stage-menu__item", tabindex: "-1",
        "data-stand": itemStage }, name(itemStage));
      const question = logic().confirmQuestion(itemStage);
      // the current stage again only closes the menu, so it never asks
      if (question) bestaetigen(item, question, () => pick(itemStage), () => itemStage !== stage);
      else item.addEventListener("click", () => pick(itemStage));
      return item;
    }

    function update(newStage) {
      stage = newStage;
      label.textContent = name(newStage);
      button.dataset.status = newStage;
      stages.forEach((itemStage, at) => items[at].setAttribute("aria-checked", String(itemStage === newStage)));
    }

    /** Above the pill near the bottom of the window, else below; measured once it shows, before the focus moves in. */
    function place(panel) {
      panel.dataset.place = logic().placement(button.getBoundingClientRect(), panel.getBoundingClientRect().height,
        global.innerHeight);
    }

    function open() {
      closeDate(false);
      list.hidden = false;
      place(list);
      button.setAttribute("aria-expanded", "true");
      items[Math.max(0, stages.indexOf(stage))].focus();
    }

    function close(focusPill) {
      if (list.hidden) return;
      list.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (focusPill) button.focus();
    }

    /** The popover for the date of an interview, opened by `from`; Esc goes back there. */
    function openDate(from = button, value = date()) {
      close(false);
      opener = from;
      field.value = value || "";
      popover.hidden = false;
      place(popover);
      field.focus();
    }

    function closeDate(focusOpener) {
      if (popover.hidden) return;
      popover.hidden = true;
      const back = opener && opener.isConnected ? opener : button;
      opener = null;
      if (focusOpener) back.focus();
    }

    async function save(newStage, extra) {
      try {
        await choose(newStage, extra);
      } catch (fehler) {
        failed(fehler);
      } finally {
        button.focus();
      }
    }

    /** A stage chosen here or by a button of the page (`from`): a date first for «Gespräch», else saved at once. */
    function pick(newStage, from = button) {
      close(false);
      if (newStage === stage && !logic().needsDate(newStage)) return button.focus();
      if (logic().needsDate(newStage)) return openDate(from);
      return save(newStage, {});
    }

    button.addEventListener("click", () => (list.hidden ? open() : close(true)));
    button.addEventListener("keydown", event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      open();
    });
    list.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key === "Tab") return close(false);
      const next = logic().nextIndex(items.indexOf(document.activeElement), event.key, items.length);
      if (next === null) return;
      event.preventDefault();
      items[next].focus();
    });
    popover.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeDate(true);
    });
    popover.addEventListener("submit", event => {
      event.preventDefault();
      if (!field.value) return field.focus();
      const chosen = field.value;
      closeDate(false);
      return save(logic().DATED, { gespraech_am: chosen });
    });
    // A click elsewhere closes both; the click that opened the popover from another button is not elsewhere.
    document.addEventListener("click", event => {
      if (root.contains(event.target) || (opener && opener.contains(event.target))) return;
      close(false);
      closeDate(false);
    });

    update(current);
    return { root, button, update, pick, openDate, focus: () => button.focus() };
  }

  const component = { create };
  if (typeof module !== "undefined") module.exports = component;
  else global.StandMenu = component;
})(typeof window !== "undefined" ? window : globalThis);
