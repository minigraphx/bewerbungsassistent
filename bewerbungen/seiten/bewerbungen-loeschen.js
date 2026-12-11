"use strict";
// Deleting an application that was not sent, in the list of Bewerbungen (#516, G148, option C). An unsent row ends in
// a quiet «×»; the first click asks in the row (focus on «Behalten»; Esc, «Behalten» or a click outside keep it).
// «Löschen» locks both buttons until the answer (#546), then replaces the row with a role=status line and
// «Rückgängig» for 8 s, which wait while the pointer or the focus is in the line; then it closes and the focus goes
// to the row now in its place. A deletion from an application's page leaves its line here (LoeschenLogik.takePending).
// Words and rule in loeschen-logik.js; tests in tests/bewerbungen_loeschen.test.cjs.
(function (global) {
  const LL = () => global.LoeschenLogik;
  const SVG = "http://www.w3.org/2000/svg";
  const COLUMNS = 9;  // pick, Stelle und Firma, six columns, the «×»: what bewerbungen.html heads

  /** The «×» as a drawn icon: the button's name says what it does, the icon is decoration. */
  function crossIcon(document) {
    const svg = document.createElementNS(SVG, "svg");
    const attributes = { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", focusable: "false" };
    for (const [name, value] of Object.entries(attributes)) svg.setAttribute(name, value);
    const path = document.createElementNS(SVG, "path");
    const stroke = { d: "M4 4l8 8M12 4l-8 8", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round" };  // kein UI-Text: path data
    for (const [name, value] of Object.entries(stroke)) path.setAttribute(name, value);
    svg.append(path);
    return svg;
  }

  /**
   * `reload()` loads the register and draws the list, `redraw()` only draws it, `list()` is its tbody, `focusTable()`
   * takes the focus when no row follows, `place(b, view)` is where an application would stand in that tab as drawn,
   * `view()` the tab shown, `tabs()` all tabs, `listedIn(b, view)` whether that tab lists the application, `announce`
   * the hidden role=status line, `changed()` tells the sidebar and Heute, `failed(error)` shows a failure.
   */
  function connect({ el, document, senden, reload, redraw, list, focusTable, place, view, tabs, listedIn, announce, changed,
                      failed }) {
    const W = () => LL().words;
    // id → { entry, token, view, index, places, rank, text, undoable, pointer, due, shown } while its line stands. A line
    // shows only under the tabs that listed its application (#545). `index` counts the applications above it in `view`,
    // the tab it was deleted under, never other lines, so a line keeps its place when another one closes; under another
    // tab its place is the one the application had there when it was deleted (`places`). `rank` orders lines of one
    // tab with the same index.
    const lines = new Map();
    const shownHere = line => listedIn(line.entry, view());
    const placeHere = line => (line.view === view() ? line.index : line.places[view()] ?? 0);
    /** Where the application stands in each tab that lists it, taken while it still is in the list. */
    const placesOf = b => Object.fromEntries(tabs().filter(tab => listedIn(b, tab)).map(tab => [tab, place(b, tab)]));
    let asking = null;         // the id whose row asks «Wirklich löschen?»
    let removing = null;       // the id whose deletion is on its way: its two buttons are locked until the answer (#546)
    let questions = 0;
    let shownCount = 0;

    const crossOf = id => document.querySelector(`[data-loeschen="${id}"]`);
    const lineOf = id => document.querySelector(`[data-geloescht="${id}"]`);
    const buttonsOf = id => document.querySelector(`[data-frage="${id}"]`)?.querySelectorAll("button") ?? [];
    const locked = id => (removing === id ? "true" : null);
    const isApplication = row => typeof row === "object" && !row.dataset.geloescht;
    const applicationRows = () => Array.from(list().children).filter(isApplication);
    const say = text => {
      announce.textContent = "";
      announce.textContent = text;
    };

    /** Draws the list anew; a focus inside a «Gelöscht» line goes back to the same control in its new row. */
    function redrawHolding() {
      const active = document.activeElement;
      const held = active ? [...lines.keys()].find(id => lineOf(id)?.contains(active)) : undefined;
      const onUndo = held !== undefined && active.dataset?.geloeschtRueckgaengig === held;
      redraw();
      if (held === undefined) return;
      (onUndo ? document.querySelector(`[data-geloescht-rueckgaengig="${held}"]`) : lineOf(held)?.querySelector('[role="status"]'))?.focus();
    }

    function keep(id, { focus = true } = {}) {
      if (asking !== id || removing === id) return;  // once sent, the deletion can only be undone from its line
      asking = null;
      redrawHolding();
      if (focus) crossOf(id)?.focus();
    }

    function ask(id) {
      asking = id;
      redraw();
      document.querySelector(`[data-behalten="${id}"]`)?.focus();
    }

    // A click anywhere else keeps the application; the «×» that asked is drawn anew, so its own click is no longer here
    document.addEventListener("click", event => {
      if (!asking || !event.target?.isConnected) return;
      const row = document.querySelector(`[data-frage="${asking}"]`)?.closest("tr");
      if (row?.contains(event.target)) return;
      const active = document.activeElement;
      keep(asking, { focus: !active || active === document.body || Boolean(row?.contains(active)) });
    });

    function schedule(id) {
      const line = lines.get(id);
      const shown = ++shownCount;
      lines.set(id, { ...line, due: false, shown });
      global.setTimeout(() => {
        const now = lines.get(id);
        if (now?.shown !== shown) return;
        lines.set(id, { ...now, due: true });
        tryClose(id);
      }, LL().UNDO_MS);
    }

    function tryClose(id) {
      const line = lines.get(id);
      if (!line?.due || line.pointer || lineOf(id)?.contains(document.activeElement)) return;
      lines.delete(id);
      if (!lineOf(id)) return;  // under another tab: it closes unseen, and the focus stays where the person is
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected;
      // Only its own row goes: the other lines keep their rows, and with them the focus and the pointer in them
      if (applicationRows().length) lineOf(id)?.remove();
      else redrawHolding();
      if (lost) focusAt(line.index);
    }

    function focusAt(index) {
      const next = applicationRows()[index]?.querySelector("a.table__main");
      if (next) next.focus();
      else focusTable();
    }

    /** The lines of tab `tab` in their order there. */
    const inOrder = tab => [...lines.entries()].filter(([, line]) => line.view === tab)
      .sort(([, a], [, b]) => a.index - b.index || a.rank - b.rank);

    /**
     * A new line at `index` of the tab shown: after the lines above or beside that application, before the lines below
     * it. With `removed`, the application at `index` has just left the list, so the lines below it move up by one.
     */
    function show(entry, token, index, places, { removed = false } = {}) {
      const tab = view();
      const ordered = inOrder(tab);
      const below = ordered.findIndex(([, line]) => line.index > index);
      const fresh = { entry, token, view: tab, index, places, text: W().deleted(entry), undoable: true, pointer: false };
      ordered.splice(below < 0 ? ordered.length : below, 0, [entry.id, fresh]);
      ordered.forEach(([id, line], rank) => {
        const moved = removed && line.index > index ? line.index - 1 : line.index;
        lines.set(id, { ...line, index: moved, rank });
      });
      schedule(entry.id);
    }

    /** The row put back stands where its line stood: the lines after it in its tab move down by one. */
    function makeRoomFor(back) {
      for (const [id, line] of [...lines]) {
        if (line.view !== back.view) continue;
        if (line.index > back.index || (line.index === back.index && line.rank > back.rank)) lines.set(id, { ...line, index: line.index + 1 });
      }
    }

    const focusUndo = id => document.querySelector(`[data-geloescht-rueckgaengig="${id}"]`)?.focus();

    async function remove(b) {
      const row = crossOf(b.id)?.closest("tr") || document.querySelector(`[data-frage="${b.id}"]`)?.closest("tr");
      const drawn = Array.from(list().children);
      const index = drawn.slice(0, Math.max(0, drawn.indexOf(row))).filter(isApplication).length;
      const places = placesOf(b);
      if (removing === b.id) return;
      removing = b.id;
      buttonsOf(b.id).forEach(button => button.setAttribute("aria-disabled", "true"));  // before the request (UI/UX)
      try {
        const answer = await senden(LL().ROUTE, { id: b.id });
        removing = null;
        asking = null;
        show(answer.bewerbung, answer.token, index, places, { removed: true });
        await reload();
        changed();
        focusUndo(b.id);
      } catch (fehler) {
        removing = null;
        asking = null;
        redraw();
        failed(fehler);
        crossOf(b.id)?.focus();
      }
    }

    async function undo(id) {
      const line = lines.get(id);
      if (!line?.undoable) return;
      try {
        await senden(LL().UNDO_ROUTE, { token: line.token });
        lines.delete(id);
        makeRoomFor(line);
        await reload();
        changed();
        say(W().restored(line.entry));
        crossOf(id)?.closest("tr")?.querySelector("a.table__main")?.focus();  // its title, not the «×» (UI/UX ruling M3)
      } catch (fehler) {
        if (fehler.status !== 409) {
          failed(fehler);
          return;
        }
        lines.set(id, { ...line, text: W().tooLate(), undoable: false });
        schedule(id);
        redrawHolding();
        lineOf(id)?.querySelector('[role="status"]')?.focus();
      }
    }

    function question(b, count) {
      const id = `loeschen-frage-${++questions}`;
      const onkeydown = event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        keep(b.id);
      };
      return el("td", { colspan: String(count), class: "row-ask" },
        el("div", { role: "group", "aria-labelledby": id, class: "row-ask__group", "data-frage": b.id, onkeydown },
          el("p", { class: "row-ask__text" }, el("strong", { id }, W().question()), " ", el("span", {}, W().consequence())),
          el("div", { class: "row-ask__buttons" },
            el("button", { type: "button", class: "btn btn--sm row-ask__delete", onclick: () => remove(b),
                           "aria-disabled": locked(b.id) }, W().remove()),
            el("button", { type: "button", class: "btn btn--sm", "data-behalten": b.id, onclick: () => keep(b.id),
                           "aria-disabled": locked(b.id) }, W().keep()))));
    }

    function lineRow(id, line) {
      const set = (pointer) => {
        const now = lines.get(id);
        if (!now) return;
        lines.set(id, { ...now, pointer });
        if (!pointer) tryClose(id);
      };
      return el("tr", { class: "row-gone", "data-geloescht": id, onmouseenter: () => set(true), onmouseleave: () => set(false),
                        onfocusout: () => global.setTimeout(() => tryClose(id), 0) },
        el("td", { colspan: String(COLUMNS) },
          el("p", { role: "status", class: "row-gone__text", tabindex: "-1" }, line.text,
            line.undoable ? [" ", el("button", { type: "button", class: "link text-action", "data-geloescht-rueckgaengig": id,
              onclick: () => undo(id) }, W().undo())] : null)));
    }

    return {
      /** The last cell of a row: the «×» while the application is not sent, else nothing. */
      cell(b) {
        if (LL().isSent(b)) return null;
        return el("button", { type: "button", class: "row-delete", "data-loeschen": b.id, "aria-label": W().buttonName(b),
                              "data-tip": W().button(), onclick: () => ask(b.id) }, crossIcon(document));
      },
      /** The cells after Stelle und Firma, or the question in their place. */
      rest: (b, cells) => (asking === b.id ? [question(b, cells.length)] : cells),
      /** The rows with the lines of this tab in their place: before the application that now stands at their index. */
      withLines(rows) {
        const all = [...rows];
        [...lines.entries()].filter(([, line]) => shownHere(line))
          .map(([id, line]) => [id, line, placeHere(line)])
          .sort(([, a, at], [, b, bt]) => at - bt || a.rank - b.rank)
          .forEach(([id, line, at], before) => all.splice(Math.min(at + before, all.length), 0, lineRow(id, line)));
        return all;
      },
      /** How many lines the tab shown has. */
      count: () => [...lines.values()].filter(shownHere).length,
      /** A deletion from an application's page: its line where the application stood, with the focus on «Rückgängig». */
      adopt(storage) {
        const pending = LL().takePending(storage);
        if (!pending) return;
        show(pending.bewerbung, pending.token, place(pending.bewerbung, view()), placesOf(pending.bewerbung));
        redraw();
        focusUndo(pending.bewerbung.id);
      },
    };
  }

  const loeschen = { connect, crossIcon };
  if (typeof module !== "undefined") module.exports = loeschen;
  else global.BewerbungenLoeschen = loeschen;
})(typeof window !== "undefined" ? window : globalThis);
