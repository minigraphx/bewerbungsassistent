"use strict";
// Section „Mit dem eigenen Claude-Abo arbeiten“ (MIN-377). Only the desktop app has these routes; elsewhere it stays hidden.
(() => {
  const { holen, senden, el, status } = window.App;
  const $ = id => document.getElementById(id);
  const TOKEN = document.querySelector('meta[name="token"]').content;
  // Texts in the app language (#417); texte.js is loaded before this file.
  const Texte = window.Texte;
  const titel = name => ({ einstieg: Texte.t("Einstieg"), jobsuche: Texte.t("Stellensuche"),
                           bewerbung: Texte.t("Bewerbung") })[name] || name;

  function zeige(stand) {
    $("abo-aus").hidden = stand.zugang;
    $("abo-an").hidden = !stand.zugang;
    const knopf = window.EinstellungenLogik.desktopKnopf(stand);
    $("abo-desktop").textContent = knopf.text;
    $("abo-desktop").dataset.eintragen = knopf.eintragen ? "ja" : "nein";
    $("abo-desktop").disabled = knopf.gesperrt;
    $("abo-desktop-stand").textContent = knopf.stand;
    $("abo-code").textContent = stand.code_befehl;
    $("abo-text").textContent = stand.desktop_text;
    $("abo-datei").textContent = stand.desktop_datei;
    $("abo-skills").replaceChildren(...stand.skills.map(name => el("li", {},
      el("a", { href: `/api/claude/skill?name=${encodeURIComponent(name)}&t=${encodeURIComponent(TOKEN)}`, download: `${name}.zip` }, `${titel(name)} (${name}.zip)`))));
  }

  async function ausfuehren(pfad, daten, meldung) {
    try {
      zeige(await senden(pfad, daten));
      status($("abo-meldung"), meldung, "ok");
    } catch (fehler) {
      status($("abo-meldung"), fehler.message, "fehler");
    }
  }

  $("abo-bestaetigt").addEventListener("change", event => { $("abo-einschalten").disabled = !event.target.checked; });
  $("abo-einschalten").addEventListener("click", () => ausfuehren("/api/claude/zugang", { an: true, bestaetigt: $("abo-bestaetigt").checked },
    Texte.t("Der Zugang ist eingeschaltet.")));
  $("abo-ausschalten").addEventListener("click", async () => {
    await ausfuehren("/api/claude/zugang", { an: false }, Texte.t("Der Zugang ist ausgeschaltet. Claude erreicht die App nicht mehr."));
    $("abo-bestaetigt").checked = false;
    $("abo-einschalten").disabled = true;
  });
  $("abo-desktop").addEventListener("click", event => {
    const eintragen = event.target.dataset.eintragen === "ja";
    ausfuehren("/api/claude/desktop", { eintragen },
      eintragen ? Texte.t("In Claude Desktop eingetragen.") : Texte.t("Aus Claude Desktop entfernt."));
  });

  const laden = () => holen("/api/claude/stand").then(zeige, () => {});  // the app without the desktop part has no such section
  laden();
  // Store package (#410, step 12): after Claude Desktop was opened once, coming back to the page frees the button
  window.addEventListener("focus", () => { if ($("abo-desktop").disabled) laden(); });
})();
