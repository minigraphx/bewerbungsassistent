"use strict";
// Which portals the search uses (MIN-388): a box per portal, for everybody. Someone in a craft finds nothing on ictjobs.
window.PortalWahl = (() => {
  const { senden, el, status, fragenLink } = window.App;
  const SPEZIAL = "ictjobs";
  const $ = id => document.getElementById(id);

  function zeile(portal, kaesten, neuLaden) {
    const kasten = kaesten.get(portal.name);
    kasten.checked = portal.an;
    kasten.addEventListener("change", async () => {
      // From the boxes, not from the list at load time: a second click comes before the page has reloaded.
      const aus = [...kaesten].filter(([, box]) => !box.checked).map(([name]) => name);
      try {
        await senden("/api/suche/einstellungen", { portale_aus: aus });
        status($("portale-meldung"), "");
        neuLaden();
      } catch (fehler) {
        kasten.checked = !kasten.checked;
        status($("portale-meldung"), fehler.message, "hinweis");
      }
    });
    // The name the app shows (#524), «Job-Room»; the box keeps the stored key
    return el("li", {}, el("label", { class: "auswahl" }, kasten, ` ${portal.anzeige || portal.name}`, el("span", { class: "leise" }, ` (${portal.hinweis})`)),
      grund(portal), portal.name === SPEZIAL ? el("p", { class: "field__hint" }, fragenLink("warum-ist-ictjobs-an-oder-aus", window.Texte.t("Warum ictjobs an oder aus ist"))) : null);
  }

  // Why ictjobs is on or off (#107), by the `grund` of /api/suche/liste; each key written out, so the scanner checks
  // that every one is in the catalog (#424).
  const GRUENDE = {
    aus: (satz, werte) => window.Texte.text("suche.ictjobs.aus", satz, werte),
    passt: (satz, werte) => window.Texte.text("suche.ictjobs.passt", satz, werte),
    gewaehlt: (satz, werte) => window.Texte.text("suche.ictjobs.gewaehlt", satz, werte),
    keine: (satz, werte) => window.Texte.text("suche.ictjobs.keine", satz, werte),
  };

  // In the form of the text set
  function grund(portal) {
    const text = GRUENDE[portal.grund];
    if (!text) return null;
    const zeile = el("p", { class: "field__hint" });
    window.App.textsatz().then(satz => {
      zeile.textContent = text(satz, { begriff: portal.begriff });
    });
    return zeile;
  }

  function zeige(wahl, neuLaden) {
    const kaesten = new Map(wahl.map(portal => [portal.name, el("input", { type: "checkbox" })]));
    $("portale-liste").replaceChildren(...wahl.map(portal => zeile(portal, kaesten, neuLaden)));
  }

  return { zeige };
})();
