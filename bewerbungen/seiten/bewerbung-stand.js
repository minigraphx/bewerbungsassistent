"use strict";
// The stage of one application on its page (#486, B1): the pill as a menu (stand-menu.js), the Job-Room line beside it
// with «Eintragen» and an 8 s «Rückgängig», and the buttons of the next-step card that change the stage: the answers
// while waiting, the question after a past interview as on Heute (#490), «Wieder aufnehmen» on a closed application.
// Every change goes through POST /api/bewerbung (only the stage and what it needs) or the routes Heute uses, then
// `refresh` redraws the page from the server without a reload; the line role=status says what changed.
(function (global) {
  const SM = () => global.StandMenuLogik;
  const UL = () => global.UebersichtLogik;
  const Texte = { t: (deutsch, werte) => global.Texte.t(deutsch, werte) };
  // The answers to an application while it waits, in the order of B1
  const ANSWERS = ["Gespräch", "Absage", "Zusage"];
  const WAITING_CARDS = ["warten", "antwort"];

  /**
   * `entry()` is the application as last loaded, `refresh()` loads and redraws it, `line` is the role=status line,
   * `mount` and `jobroom` the places beside the title; `satz()` and `rav()` as the page knows them.
   */
  function connect({ el, document, senden, datum, bestaetigen, entry, refresh, line, mount, jobroom, satz, rav, today }) {
    const name = stage => global.Texte.statusName(stage, satz());
    const say = (text, stufe) => global.Meldungen.zeige(line, text, stufe);
    const failed = fehler => say(Texte.t("Speichern fehlgeschlagen: {fehler}", { fehler: fehler.message }), "fehler");
    let menu = null;
    let jobroomUndo = 0;  // the entry whose «Rückgängig» still shows; a newer one replaces it
    // The date the popover offers: an interview still to come, else today, as a past one means another interview
    const upcoming = () => (entry().gespraech_am && entry().gespraech_am >= today() ? entry().gespraech_am : today());

    async function choose(stage, { gespraech_am = "" } = {}) {
      await senden("/api/bewerbung", SM().stageBody(entry(), stage, { date: gespraech_am, today: today() }));
      await refresh();
      say(Texte.t("Stand: {stand}", { stand: name(stage) }), "ok");
    }

    function menuFor(b, stages) {
      menu = global.StandMenu.create({ el, document, id: "stand", stages, current: b.status, name, bestaetigen, choose, failed,
        date: upcoming });
      mount.replaceChildren(menu.root);
    }

    function knopf(text, aktion, klasse = "btn") {
      const made = el("button", { type: "button", class: klasse }, text);
      made.addEventListener("click", () => aktion(made));
      return made;
    }

    // Job-Room beside the pill

    async function enter() {
      try {
        await senden("/api/rav/eingetragen", { id: entry().id });
        const shown = ++jobroomUndo;
        await refresh();
        say(SM().jobroomLine(datum(entry().rav_eingetragen_am)), "ok");
        jobroom.querySelector(".stage-jobroom__undo")?.focus();
        setTimeout(() => endUndo(shown), SM().UNDO_MS);
      } catch (fehler) {
        failed(fehler);
      }
    }

    function endUndo(shown) {
      if (shown !== jobroomUndo) return;
      jobroomUndo = 0;
      const hadFocus = jobroom.contains(document.activeElement);
      drawJobroom(entry());
      if (hadFocus) menu.focus();
    }

    async function undoEntry() {
      jobroomUndo = 0;
      try {
        await senden("/api/rav/zuruecksetzen", { id: entry().id });
        await refresh();
        say(SM().jobroomLine(""), "ok");
        jobroom.querySelector("button")?.focus();
      } catch (fehler) {
        failed(fehler);
      }
    }

    function drawJobroom(b) {
      const shown = SM().jobroomShown(b, rav());
      jobroom.hidden = !shown;
      if (!shown) return jobroom.replaceChildren();
      const action = !b.rav_eingetragen_am ? knopf(global.Texte.text("bewerbung.jobroom-eintragen", satz()), enter, "btn btn--sm")
        : jobroomUndo ? knopf(Texte.t("Rückgängig"), undoEntry, "btn btn--quiet btn--sm stage-jobroom__undo") : "";
      return jobroom.replaceChildren(el("span", { class: "stage-jobroom__text" }, SM().jobroomLine(datum(b.rav_eingetragen_am))), action);
    }

    // After an interview (#490): the answers of Heute, each but «Weiteres Gespräch» with «Rückgängig» for 8 s

    async function answerInterview(b, answer, button) {
      const plan = UL().answerPlan(b, answer, today());
      button.disabled = true;
      try {
        await senden(plan.send.route, plan.send.body);
        await refresh();
        showUndo(UL().answerNotice(b, answer, satz()), plan.undo);
      } catch (fehler) {
        button.disabled = false;
        failed(fehler);
      }
    }

    // A message with an action stays until it is used, so the line goes by itself after UNDO_MS, unless a newer one
    // has taken its place; the focus follows it only from inside the line.
    function showUndo(text, undo) {
      global.Meldungen.zeige(line, text, "ok", { aktion: { text: Texte.t("Rückgängig"), ausfuehren: () => undoAnswer(undo) } });
      line.querySelector(".status__action")?.focus();
      setTimeout(() => {
        const shown = line.querySelector(".status__text");
        if (!shown || shown.textContent !== text) return;
        const inside = line.contains(document.activeElement);
        global.Meldungen.leere(line);
        if (inside) menu.focus();
      }, SM().UNDO_MS);
    }

    async function undoAnswer(undo) {
      try {
        await senden(undo.route, undo.body);
        await refresh();
        menu.focus();
      } catch (fehler) {
        failed(fehler);
      }
    }

    return {
      /** The pill and the Job-Room line for `b`; the menu is made once, so the focus stays on it across redraws. */
      zeigeKopf(b, stages) {
        if (!menu) menuFor(b, stages);
        menu.update(b.status);
        drawJobroom(b);
      },
      /** «Gespräch», «Absage», «Zusage» on a waiting card, and while Beworben on the Job-Room card too (B1). */
      answerButtons(b, art) {
        if (!WAITING_CARDS.includes(art) && !(art === "jobroom" && b.status === "Beworben")) return [];
        return ANSWERS.map(stage => knopf(name(stage), button => menu.pick(stage, button)));
      },
      debriefButtons(b) {
        return UL().interviewAnswers(satz()).map(({ answer, label }) => knopf(label, button => (answer === "another"
          ? menu.openDate(button, today()) : answerInterview(b, answer, button))));
      },
      reopenButton(b) {
        return knopf(Texte.t("Wieder aufnehmen"), () => menu.pick(SM().reopenStage(b)));
      },
      /** A stage from another button of the page: a date first for «Gespräch», else saved at once. */
      pick: (stage, button) => menu.pick(stage, button),
      openDate: button => menu.openDate(button),
    };
  }

  const stand = { connect };
  if (typeof module !== "undefined") module.exports = stand;
  else global.BewerbungStand = stand;
})(typeof window !== "undefined" ? window : globalThis);
