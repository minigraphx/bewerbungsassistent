// Region, Pensum, exclusions and title filter on Suche einstellen (#286, G64): what each card sends, without DOM.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../seiten/suche-rahmen-logik.js");

test("a list field holds one entry per line, without empty lines", () => {
  assert.deepEqual(L.zeilen("  Praktikum \n\nEntwickler/Developer\n  \n"), ["Praktikum", "Entwickler/Developer"]);
  assert.deepEqual(L.zeilen(""), []);
  assert.equal(L.alsText(["Praktikum", "Sales"]), "Praktikum\nSales");
  assert.equal(L.alsText(undefined), "");
});

test("the region card sends workload for a job and the radius for an apprenticeship", () => {
  const felder = { wohnort: " Bern ", kantone: ["BE", "SO"], umkreis: "50", pensum: "80 %" };
  assert.deepEqual(L.koerper("region", felder, false), { wohnort: "Bern", kantone: ["BE", "SO"], pensum: "80 %" });
  assert.deepEqual(L.koerper("region", felder, true), { wohnort: "Bern", kantone: ["BE", "SO"], umkreis_km: 50 });
});

test("the cards for exclusions and title filter send their lists", () => {
  assert.deepEqual(L.koerper("nicht", { inserat: "Schicht\nPikett", titel: "Praktikum" }, false),
    { ausschluss: ["Schicht", "Pikett"], titel_ausschluss: ["Praktikum"] });
  assert.deepEqual(L.koerper("titelfilter", { positiv: "Python\n", ausschluss: "" }, false),
    { titel_positiv: ["Python"], titel_ausschluss: [] });
});

test("the radius offers the usual distances and keeps one the profile has", () => {
  assert.deepEqual(L.umkreisWahl(null).map(w => w.wert), [10, 25, 50]);
  assert.deepEqual(L.umkreisWahl(30).map(w => w.text), ["10 km", "25 km", "30 km", "50 km"]);
  assert.equal(L.umkreisGewaehlt(null), 25);
  assert.equal(L.umkreisGewaehlt(30), 30);
});

test("the cantons hint says what an empty choice means for each kind", () => {
  assert.match(L.kantoneHinweis(false), /ganzen Schweiz/);
  assert.match(L.kantoneHinweis(true), /Umkreis/);
});

test("the excluded companies go as one list, one per line (#226, G65)", () => {
  assert.deepEqual(L.firmenKoerper("Muster Bau AG\n\n  Beispiel Holz  \n"), { firmen: ["Muster Bau AG", "Beispiel Holz"] });
  assert.deepEqual(L.firmenKoerper(""), { firmen: [] });
});

test("an apprenticeship's Was nicht saves only the companies, not the profile", () => {
  const felder = { inserat: "Schicht", titel: "Praktikum", firmen: "Muster Bau AG" };
  assert.deepEqual(L.anfrage("nicht", felder, false),
    { pfad: "/api/suche/was-nicht", koerper: { ausschluss: ["Schicht"], titel_ausschluss: ["Praktikum"], firmen: ["Muster Bau AG"] } });
  assert.deepEqual(L.anfrage("nicht", felder, true), { pfad: "/api/suche/was-nicht", koerper: { firmen: ["Muster Bau AG"] } });
  assert.equal(L.anfrage("region", { wohnort: "Bern", kantone: [], umkreis: "25" }, true).pfad, "/api/suche/rahmen");
});

test("the region card sends the place lines of the portals it shows, and only those (#301)", () => {
  const felder = { wohnort: "Thun", kantone: ["BE"], pensum: "80 %", orte: "Thun\n\n Biel ", regionen: [] };
  assert.deepEqual(L.koerper("region", felder, false),
    { wohnort: "Thun", kantone: ["BE"], pensum: "80 %", orte: ["Thun", "Biel"], regionen: [] });
  assert.deepEqual(L.koerper("region", { wohnort: "Thun", kantone: [], pensum: "" }, false),
    { wohnort: "Thun", kantone: [], pensum: "" });
  assert.deepEqual(L.koerper("region", { ...felder, umkreis: "25" }, true), { wohnort: "Thun", kantone: ["BE"], umkreis_km: 25 });
});

test("the closed card says per portal where it searches instead of Wohnort and Kantone (#301)", () => {
  const liste = [{ portal: "jobs.ch", orte: ["Bern", "Thun"] }, { portal: "ictjobs", orte: ["Grossraum Bern"] }];
  // the parts of a «·» line (#342), joined by the page with dot-line.js
  assert.deepEqual(L.proPortalText(liste), ["jobs.ch: Bern, Thun", "ictjobs: Grossraum Bern"]);
  assert.deepEqual(L.proPortalText([]), []);
  assert.deepEqual(L.proPortalText(undefined), []);
});

test("a place field shows only while its portal has its own line (#301)", () => {
  assert.deepEqual(L.portalFelder({ orte: ["Bern"], plz: [], regionen: ["solothurn"] }, false), ["orte", "regionen"]);
  assert.deepEqual(L.portalFelder({ orte: ["Bern"] }, true), []);
  assert.deepEqual(L.portalFelder({}, false), []);
});

test("the jobscout24 regions can be chosen in every job profile, and the card sends them (G107, #380)", () => {
  assert.equal(L.regionenJobscout24(false), true);
  assert.equal(L.regionenJobscout24(true), false);
  const felder = { wohnort: "Thun", kantone: [], pensum: "", regionen_jobscout24: ["Region Bern (BE/FR/SO)"] };
  assert.deepEqual(L.koerper("region", felder, false),
    { wohnort: "Thun", kantone: [], pensum: "", regionen_jobscout24: ["Region Bern (BE/FR/SO)"] });
  assert.deepEqual(L.koerper("region", { ...felder, regionen_jobscout24: [] }, false).regionen_jobscout24, []);
});

test("the hint under jobscout24's regions points at the PLZ field only while the card shows it (G107, #380, #462)", () => {
  assert.equal(L.regionenJobscout24Hinweis(true),
    "jobscout24 sucht dann pro Begriff einmal in allen gewählten Regionen. Ist Homeoffice / Remote oder Ausland dabei, sucht "
      + "jobscout24 in der ganzen Schweiz. Keine gewählt: jobscout24 sucht in den Kantonen der PLZ darunter.");
  assert.equal(L.regionenJobscout24Hinweis(false),
    "jobscout24 sucht dann pro Begriff einmal in allen gewählten Regionen. Ist Homeoffice / Remote oder Ausland dabei, sucht "
      + "jobscout24 in der ganzen Schweiz. Keine gewählt: jobscout24 sucht im Kanton der PLZ aus Meine Angaben.");
});

test("the closed card says «Regionen» before jobscout24's regions, never its postcodes then (G107, #380)", () => {
  const liste = [{ portal: "jobscout24", vorsatz: "Regionen", orte: ["Region Bern (BE/FR/SO)", "Homeoffice / Remote"] }];
  assert.deepEqual(L.proPortalText(liste), ["jobscout24: Regionen Region Bern (BE/FR/SO), Homeoffice / Remote"]);
});

// #449: the canton boxes. Names as /api/suche/rahmen sends them for French and English; none for German.
const FR = { AG: "Argovie", AI: "Appenzell Rhodes-Intérieures", BE: "Berne", BL: "Bâle-Campagne", ZH: "Zurich" };
const EN = { SG: "St. Gallen", SH: "Schaffhausen", SO: "Solothurn", SZ: "Schwyz" };
const shown = boxen => boxen.map(box => `${box.name} ${box.kuerzel}`.trim());

test("in French the canton boxes are sorted by name as French sorts, so Bâle comes under B", () => {
  const boxen = L.kantonBoxen(["AG", "AI", "BE", "BL", "ZH"], FR, "fr");
  assert.deepEqual(boxen.map(box => box.code), ["AI", "AG", "BL", "BE", "ZH"]);
  assert.deepEqual(shown(boxen), ["Appenzell Rhodes-Intérieures (AI)", "Argovie (AG)", "Bâle-Campagne (BL)", "Berne (BE)",
    "Zurich (ZH)"]);
});

test("in English the canton boxes are sorted by name, each with its code after it", () => {
  const boxen = L.kantonBoxen(["SG", "SH", "SO", "SZ"], EN, "en");
  assert.deepEqual(shown(boxen), ["Schaffhausen (SH)", "Schwyz (SZ)", "Solothurn (SO)", "St. Gallen (SG)"]);
});

test("in German the canton boxes keep their codes in their order, without a suffix", () => {
  const boxen = L.kantonBoxen(["ZH", "AG", "BE"], {}, "de");
  assert.deepEqual(boxen, [{ code: "ZH", name: "ZH", kuerzel: "" }, { code: "AG", name: "AG", kuerzel: "" },
    { code: "BE", name: "BE", kuerzel: "" }]);
  assert.deepEqual(L.kantonBoxen(["AG"], undefined, "de"), [{ code: "AG", name: "AG", kuerzel: "" }]);
});
