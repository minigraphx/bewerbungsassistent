"use strict";
// The link to the next application in the same stage (#505, G147, UI/UX ruling N), without DOM: which sequence of ids
// a tab keeps, which one comes next and the words of the link. The order is the Bewerbungen list's last stored sort and
// search (`uebersicht.ansicht`, bewerbungen.js), limited to the starting stage; the view needs no filter of its own, as
// the stage limits more than any view. The page that draws it is naechste-bewerbung.js.
(function (global) {
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  const overview = () => (typeof module !== "undefined" ? require("./uebersicht-logik.js") : global.UebersichtLogik);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };

  const OFFENE_STAENDE = ["Gemerkt", "Bewerben", "Beworben", "Gespräch"];
  const SPEICHER = "bewerbung.folge";   // sessionStorage: the sequence of this tab
  const LISTE = "uebersicht.ansicht";   // localStorage: the view bewerbungen.js keeps
  const PARAMETER = "folge";            // the starting stage in the address of the page

  /** A stored JSON value, or null for anything that is no valid JSON: the storage is the person's browser. */
  function stored(raw) {
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw);
    } catch (fehler) {
      return reportStoredValueUnreadable(fehler);
    }
  }

  /** Something else wrote the key: the page acts as if nothing were stored, like bewerbungen.js. */
  function reportStoredValueUnreadable(fehler) {
    console.warn("A stored list view or sequence is no JSON and is left aside:", fehler.message);  // kein UI-Text: log line
    return null;
  }

  /** The search and sort of the list as last stored; none stored means the list's own order. */
  function listenAnsicht(raw) {
    const a = stored(raw) || {};
    return { suche: typeof a.suche === "string" ? a.suche : "", sortierung: overview().gueltigeSortierung(a.sortierung) };
  }

  /** The sequence this tab keeps, or null when there is none or it is not one this page wrote. */
  function gespeicherteFolge(raw) {
    const a = stored(raw);
    if (!a || !OFFENE_STAENDE.includes(a.stand) || !Array.isArray(a.ids) || !a.ids.every(id => typeof id === "string")) return null;
    return { stand: a.stand, ids: [...a.ids] };
  }

  /** Reached by «Nächste», a reload or the back button: the kept sequence still holds this page. */
  const behalten = ({ id, param, gespeichert }) => Boolean(gespeichert && param && gespeichert.stand === param
    && gespeichert.ids.includes(id));

  /** The stage the sequence starts from: the one in the address, else the application's own if it is open. */
  const startStand = (param, status) => (OFFENE_STAENDE.includes(param) ? param : OFFENE_STAENDE.includes(status) ? status : "");

  /**
   * The ids in the list's order (rows as UebersichtLogik.mitSchritten gives them), those in `stand` the stored search
   * finds; the application itself always, so its page knows where it stands.
   */
  function folge(zeilen, { id, stand, suche, sortierung }) {
    const L = overview();
    const gefunden = new Set(L.gefiltert(zeilen, "alle", suche).map(zeile => zeile.bewerbung.id));
    return L.sortiert(zeilen, sortierung)
      .filter(({ bewerbung: b }) => b.id === id || (b.status === stand && gefunden.has(b.id)))
      .map(zeile => zeile.bewerbung.id);
  }

  /** The first id after `id` still in the starting stage, by `staende` (id → stage now); never reshuffled. */
  function naechste(kette, id, staende) {
    const hier = kette.ids.indexOf(id);
    if (hier < 0) return null;
    return kette.ids.slice(hier + 1).find(andere => staende.get(andere) === kette.stand) ?? null;
  }

  const position = (kette, id) => ({ nummer: kette.ids.indexOf(id) + 1, anzahl: kette.ids.length });

  const adresse = (id, stand) => `/bewerbung?id=${encodeURIComponent(id)}&${PARAMETER}=${encodeURIComponent(stand)}`;

  // The words; `stand` is the stage's catalog name

  const zaehler = (nummer, anzahl) => Texte.t("{nummer} von {anzahl}", { nummer, anzahl });
  const weiter = stand => Texte.t("Nächste in „{stand}“", { stand });
  const linkName = stand => Texte.t("Nächste Bewerbung im Stand „{stand}“", { stand });
  const keineWeitere = stand => Texte.t("Keine weitere in „{stand}“", { stand });
  const zurListe = () => Texte.t("Zur Liste");

  const logik = { OFFENE_STAENDE, SPEICHER, LISTE, PARAMETER, listenAnsicht, gespeicherteFolge, behalten, startStand, folge,
    naechste, position, adresse, zaehler, weiter, linkName, keineWeitere, zurListe };
  if (typeof module !== "undefined") module.exports = logik;
  else global.NaechsteBewerbungLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
