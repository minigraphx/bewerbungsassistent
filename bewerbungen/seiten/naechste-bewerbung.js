"use strict";
// On the page of an application with an open stage, right of the breadcrumb: «2 von 5 · Nächste in „Bewerben“ ›», on
// the last one «Keine weitere in „Bewerben“ · Zur Liste» (#505, G147, UI/UX ruling N). A real link, so the back button
// and the page's guard for unsaved input work; no «Vorherige», no shortcut. The tab keeps the sequence in sessionStorage
// and the address names the starting stage (`folge`), so a reload or a change in the pill never reshuffles it.
// Logic without DOM in naechste-bewerbung-logik.js.
(() => {
  const { holen, el } = window.App;
  const N = window.NaechsteBewerbungLogik;
  const L = window.UebersichtLogik;
  const ARROW = `${String.fromCharCode(0xa0)}›`;  // never alone on a line
  const ziel = document.getElementById("naechste-bewerbung");
  const params = new URLSearchParams(location.search);
  const ID = params.get("id");

  function reportNextApplicationFailed(fehler) {
    console.warn("The link to the next application is left out:", fehler.message);  // kein UI-Text: log line
  }

  function readStored(storage, key) {
    try {
      return storage.getItem(key);
    } catch (fehler) {
      return reportStorageUnavailable(fehler);
    }
  }

  function writeStored(storage, key, value) {
    try {
      storage.setItem(key, value);
    } catch (fehler) {
      reportStorageUnavailable(fehler);
    }
  }

  /** Without storage the link still works for this page; the next one starts a new sequence. */
  function reportStorageUnavailable(fehler) {
    console.warn("The browser keeps no sequence of applications:", fehler.message);  // kein UI-Text: log line
    return null;
  }

  /** The rows in the list's own order, which needs the reasons as bewerbungen.js loads them. */
  async function rowsInListOrder(alle) {
    const [bereit, rav] = await Promise.all([holen("/api/bewerben/auswahl"), holen("/api/rav/auswahl")]);
    const gruende = new Map(bereit.bewerbungen.map(row => [row.id, row.grund]));
    const ravGruende = new Map(rav.sichtbar ? rav.bewerbungen.map(row => [row.id, row.grund]) : []);
    return L.mitSchritten(alle, gruende, ravGruende, L.grundSchritte(bereit.bewerbungen), L.todayIso());
  }

  /** The kept sequence if this page belongs to it, else a new one from the stored list view; null without one. */
  async function sequence(alle) {
    const param = params.get(N.PARAMETER) || "";
    const gespeichert = N.gespeicherteFolge(readStored(sessionStorage, N.SPEICHER));
    if (N.behalten({ id: ID, param, gespeichert })) return gespeichert;
    const stand = N.startStand(param, alle.find(b => b.id === ID)?.status);
    if (!stand) return null;
    const ansicht = N.listenAnsicht(readStored(localStorage, N.LISTE));
    const neu = { stand, ids: N.folge(await rowsInListOrder(alle), { id: ID, stand, ...ansicht }) };
    writeStored(sessionStorage, N.SPEICHER, JSON.stringify(neu));
    if (param !== stand) history.replaceState(history.state, "", N.adresse(ID, stand) + location.hash);
    return neu;
  }

  function draw(kette, alle, satz) {
    const name = window.Texte.statusName(kette.stand, satz);
    const { nummer, anzahl } = N.position(kette, ID);
    const naechste = N.naechste(kette, ID, new Map(alle.map(b => [b.id, b.status])));
    const teile = naechste
      ? [N.zaehler(nummer, anzahl), el("a", { href: N.adresse(naechste, kette.stand) },
        N.weiter(name), el("span", { "aria-hidden": "true" }, ARROW))]
      : [N.zaehler(nummer, anzahl), N.keineWeitere(name), el("a", { href: "/bewerbungen" }, N.zurListe())];
    ziel.replaceChildren(...window.DotLine.render(teile, el));
    ziel.hidden = false;
  }

  (async () => {
    if (!ziel || !ID) return;
    try {
      const [{ bewerbungen: alle }, satz] = await Promise.all([holen("/api/bewerbungen"), window.App.textsatz()]);
      const kette = await sequence(alle);
      // Alone in its stage there is nowhere to go, so the row stays empty (UI/UX ruling 6.12.2026)
      if (kette && kette.ids.length > 1 && kette.ids.includes(ID)) draw(kette, alle, satz);
    } catch (fehler) {
      reportNextApplicationFailed(fehler);
    }
  })();
})();
