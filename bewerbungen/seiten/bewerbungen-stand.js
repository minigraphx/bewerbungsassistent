"use strict";
// The stage in each row of Bewerbungen (#497, A2a, G146): the badge is the menu of an application's page (stand-menu.js,
// #486). After a change the row stays where it is until the view, the search or the sort changes, so no row moves
// under the pointer; a row whose stage now belongs to another tab says so («Jetzt unter „Abgeschlossen“»), and
// «Rückgängig» stands in the row for 8 s. A visually hidden role=status line announces each change. Tests in
// tests/bewerbungen_stand_liste.test.cjs.
(function (global) {
  const SM = () => global.StandMenuLogik;
  const UL = () => global.UebersichtLogik;
  const Texte = { t: (deutsch, werte) => global.Texte.t(deutsch, werte) };

  /** «Jetzt unter „Abgeschlossen“» for a stage that belongs to another tab than `view`, else "". */
  function movedCaption(stage, view) {
    const target = UL().viewOfStage(stage);
    const label = UL().viewLabel(target);
    if (view === "alle" || target === view || !label) return "";
    return Texte.t("Jetzt unter „{ansicht}“", { ansicht: label });
  }

  /**
   * The rows to draw: while rows are held, the held ones in their place (as the register has them now) and after them
   * any other row the view shows; otherwise `rows` as they come.
   */
  function heldOrder(rows, all, held) {
    if (!held) return rows;
    const byId = new Map(all.map(row => [row.bewerbung.id, row]));
    const kept = held.map(id => byId.get(id)).filter(Boolean);
    return [...kept, ...rows.filter(row => !held.includes(row.bewerbung.id))];
  }

  /**
   * `entry(id)` is an application as last loaded, `stages()` the stages the register knows, `reload()` loads and
   * redraws the list, `redraw()` only draws it, `shownIds()` the ids it shows, `view()` the current view, `announce`
   * the hidden line, `failed(error)` shows a failure in the visible line.
   */
  function connect({ el, document, senden, bestaetigen, entry, stages, reload, redraw, shownIds, view, announce, failed, satz, today }) {
    const name = stage => global.Texte.statusName(stage, satz());
    const menus = new Map();   // one menu per application, kept across redraws, so the focus finds the same pill
    const undos = new Map();   // id → { before, after, shown } while «Rückgängig» stands in that row
    let held = null;           // the ids in the order they were shown when the first change came
    let made = 0;
    let undoCount = 0;

    // emptied first, so the same words twice are announced twice
    const say = text => {
      announce.textContent = "";
      announce.textContent = text;
    };
    const stageWords = b => [Texte.t("Stand: {stand}", { stand: name(b.status) }), movedCaption(b.status, view())]
      .filter(Boolean).join(". ");
    const undoButton = id => Array.from(document.querySelectorAll("[data-rueckgaengig]")).find(button => button.dataset.rueckgaengig === id);

    /** One change of stage in a row: hold the rows, send, redraw with «Rückgängig», announce. */
    async function change(id, stage, gespraech_am) {
      const before = entry(id);
      if (!held) held = shownIds();
      await senden("/api/bewerbung", SM().stageBody(before, stage, { date: gespraech_am, today: today() }));
      const shown = ++undoCount;
      undos.set(id, { before, after: before, shown });
      await reload();
      const after = entry(id);
      if (!after) return;
      if (SM().stageChanged(before, after)) {
        undos.set(id, { before, after, shown });
        global.setTimeout(() => endUndo(id, shown), SM().UNDO_MS);
      } else {
        undos.delete(id);
        undoButton(id)?.remove();
      }
      say(stageWords(after));
    }

    function endUndo(id, shown) {
      if (undos.get(id)?.shown !== shown) return;
      undos.delete(id);
      const button = undoButton(id);
      const hadFocus = Boolean(button) && document.activeElement === button;
      button?.remove();
      if (hadFocus) menus.get(id)?.focus();
    }

    async function undo(id) {
      const pending = undos.get(id);
      if (!pending) return;
      undos.delete(id);
      try {
        await senden(SM().UNDO_ROUTE, SM().undoBody(pending.before, pending.after));
        await reload();
        say(stageWords(entry(id)));
      } catch (fehler) {
        redraw();
        failed(fehler);
      }
      menus.get(id)?.focus();
    }

    // The interview's date the popover offers: one still to come, else today
    const upcoming = id => (entry(id)?.gespraech_am >= today() ? entry(id).gespraech_am : today());

    function menuFor(b) {
      if (!menus.has(b.id)) {
        menus.set(b.id, global.StandMenu.create({ el, document, id: `zeile-stand-${++made}`, stages: stages(), current: b.status,
          name, bestaetigen, failed, date: () => upcoming(b.id),
          choose: (stage, { gespraech_am = "" } = {}) => change(b.id, stage, gespraech_am) }));
      }
      const menu = menus.get(b.id);
      menu.update(b.status);
      return menu;
    }

    return {
      /** The content of a row's stage cell: the pill, where the row is now, and «Rückgängig» for 8 s. */
      cell(b) {
        const caption = movedCaption(b.status, view());
        return [menuFor(b).root,
          caption ? el("span", { class: "stage-moved" }, caption) : null,
          undos.has(b.id) ? el("button", { type: "button", class: "btn btn--quiet btn--sm stage-moved__undo", "data-rueckgaengig": b.id,
            onclick: () => undo(b.id) }, Texte.t("Rückgängig")) : null].filter(Boolean);
      },
      /** The rows in the order to draw them, the held ones in their place. */
      order: (rows, all) => heldOrder(rows, all, held),
      /** The view, the search, the sort or a change of several rows lets the held rows go. */
      release() { held = null; },
    };
  }

  const stand = { connect, movedCaption, heldOrder };
  if (typeof module !== "undefined") module.exports = stand;
  else global.BewerbungenStand = stand;
})(typeof window !== "undefined" ? window : globalThis);
