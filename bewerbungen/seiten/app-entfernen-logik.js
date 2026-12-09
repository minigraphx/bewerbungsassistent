"use strict";
// «App entfernen» (#359, G150, UI/UX ruling of 9.12.2026): the card's hint, the confirmation and the result page, in
// the app language and the text set (Sie or du). No DOM, so it can be tested; app-entfernen.js draws it. The result
// page is worded from the removal's report codes (desktop/removal.py) with nothing more from the server: once it shows,
// the app has quit. A path stands in a sentence as {pfad}: `parts` splits the sentence around it, so the page can set
// the path in <code> with a button to copy it.
(function (global) {
  const Texte = global.Texte || (typeof require !== "undefined" ? require("./texte.js") : null);

  const STORE = "store";
  const MACOS = "macos";
  const APPIMAGE = "appimage";
  const LINUX = "linux";
  const APP_FOLDER = "app-ordner";
  const KEYCHAIN = "schluesselbund";
  const KEYCHAIN_LOCKED = "schluesselbund-gesperrt";  // only when the keychain said it is locked
  // The order of the result page, the same as the hint names them
  const PARTS = [APP_FOLDER, KEYCHAIN, KEYCHAIN_LOCKED, "browser", "link", "claude-desktop", "menueeintrag"];
  const SPOT = "\u0001";  // where the path goes; never in a translated sentence

  /** Every text set but „stelle-sie“ speaks with du; an apprenticeship falls back to du. */
  function speaksDu(satz) {
    return Texte.satzOder(satz) !== "stelle-sie";
  }

  function onLinux(art) {
    return art === APPIMAGE || art === LINUX;
  }

  function cardHint(art, du) {
    const removes = onLinux(art)
      ? Texte.t("Entfernt, was die App ausserhalb des Datenordners auf diesem Computer angelegt hat: Einstellungen und Protokoll, den Zugang zur KI im Schlüsselbund, die Verbindung zur Browser-Erweiterung, das Öffnen von Einladungslinks und den Eintrag in Claude Desktop, unter Linux auch den Eintrag im Menü.")
      : Texte.t("Entfernt, was die App ausserhalb des Datenordners auf diesem Computer angelegt hat: Einstellungen und Protokoll, den Zugang zur KI im Schlüsselbund, die Verbindung zur Browser-Erweiterung, das Öffnen von Einladungslinks und den Eintrag in Claude Desktop.");
    const stays = du
      ? Texte.t("Der Datenordner mit deinen Angaben und Bewerbungen bleibt. Danach schliesst sich die App, und du löschst sie selbst.")
      : Texte.t("Der Datenordner mit Ihren Angaben und Bewerbungen bleibt. Danach schliesst sich die App, und Sie löschen sie selbst.");
    return [removes, stays, Texte.t("Für ein Update oder eine neue Einrichtung braucht es das nicht.")].join(" ");
  }

  /** The confirmation: only the lines for what is there, then what always goes. */
  function dialog(state, du) {
    const there = state?.vorhanden ?? {};
    const lines = [];
    if (there.schluesselbundUnklar) {
      // The keychain could not be read: say what may go rather than nothing
      lines.push(du ? Texte.t("Der Zugang zur KI im Schlüsselbund geht, falls einer gespeichert ist. Für eine neue Einrichtung brauchst du dann wieder einen Einladungscode oder deinen eigenen API-Schlüssel.")
                    : Texte.t("Der Zugang zur KI im Schlüsselbund geht, falls einer gespeichert ist. Für eine neue Einrichtung brauchen Sie dann wieder einen Einladungscode oder Ihren eigenen API-Schlüssel."));
    }
    if (there.zugang) {
      lines.push(du ? Texte.t("Der Zugang zur KI geht. Für eine neue Einrichtung brauchst du wieder einen Einladungscode.")
                    : Texte.t("Der Zugang zur KI geht. Für eine neue Einrichtung brauchen Sie wieder einen Einladungscode."));
    }
    if (there.eigenerSchluessel) {
      lines.push(du ? Texte.t("Dein eigener API-Schlüssel wird aus dem Schlüsselbund gelöscht. Für eine neue Einrichtung gibst du ihn wieder ein.")
                    : Texte.t("Ihr eigener API-Schlüssel wird aus dem Schlüsselbund gelöscht. Für eine neue Einrichtung geben Sie ihn wieder ein."));
    }
    if (there.claudeDesktop) {
      lines.push(du ? Texte.t("Claude Desktop: Der Eintrag der App geht, deine übrigen Einstellungen dort bleiben. Die Sicherung, die die App vor ihrem ersten Eintrag angelegt hat, wird gelöscht und lässt sich nicht zurückholen.")
                    : Texte.t("Claude Desktop: Der Eintrag der App geht, Ihre übrigen Einstellungen dort bleiben. Die Sicherung, die die App vor ihrem ersten Eintrag angelegt hat, wird gelöscht und lässt sich nicht zurückholen."));
    }
    lines.push(onLinux(state?.art)
      ? Texte.t("Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch, unter Linux der Eintrag im Menü.")
      : Texte.t("Einstellungen, Protokoll, die Verbindung zur Browser-Erweiterung und das Öffnen von Einladungslinks gehen auch."));
    return {
      title: Texte.t("App von diesem Computer entfernen?"),
      intro: Texte.t("Das lässt sich nicht rückgängig machen:"),
      lines,
      after: du ? Texte.t("Dein Datenordner mit Angaben und Bewerbungen bleibt. Danach schliesst sich die App.")
                : Texte.t("Ihr Datenordner mit Angaben und Bewerbungen bleibt. Danach schliesst sich die App."),
      cancel: Texte.t("Abbrechen"),
      confirm: Texte.t("App entfernen"),
      running: Texte.t("Wird entfernt …"),
    };
  }

  function partName(code) {
    return {
      [APP_FOLDER]: Texte.t("Einstellungen und Protokoll"),
      [KEYCHAIN]: Texte.t("Zugang zur KI im Schlüsselbund"),
      [KEYCHAIN_LOCKED]: Texte.t("Zugang zur KI im Schlüsselbund"),
      "claude-desktop": Texte.t("Eintrag in Claude Desktop und seine Sicherung"),
      browser: Texte.t("Verbindung zur Browser-Erweiterung"),
      link: Texte.t("Öffnen von Einladungslinks"),
      menueeintrag: Texte.t("Eintrag im Menü"),
    }[code] ?? null;
  }

  /** A sentence with its path: { parts: [before, after], path }, or { parts: [text] } without one. */
  function withPath(sentence, path) {
    return path ? { parts: sentence.split(SPOT), path } : { parts: [sentence] };
  }

  function failedLine(code, report, du) {
    if (code === KEYCHAIN_LOCKED) {
      return withPath(du
        ? Texte.t("Zugang zur KI im Schlüsselbund: Der Schlüsselbund ist gesperrt. Entsperre ihn. Dann die App starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen.")
        : Texte.t("Zugang zur KI im Schlüsselbund: Der Schlüsselbund ist gesperrt. Entsperren Sie ihn. Dann die App starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen."));
    }
    if (code === APP_FOLDER && report.appOrdner) {
      return withPath(du
        ? Texte.t("Einstellungen und Protokoll: Eine Datei war noch offen. Lösche den Ordner {pfad} selbst.", { pfad: SPOT })
        : Texte.t("Einstellungen und Protokoll: Eine Datei war noch offen. Löschen Sie den Ordner {pfad} selbst.", { pfad: SPOT }),
      report.appOrdner);
    }
    const teil = partName(code);
    // After a removal every page leads to Einrichtung until the data folder is chosen again, so the line names that way
    return withPath(Texte.t("{teil}: Das ging nicht. Die App nochmals starten, in der Einrichtung den Datenordner wieder wählen und unter Einstellungen › Erweitert nochmals «App entfernen» wählen.", { teil }));
  }

  function appStep(report, du) {
    if (report.art === STORE) {
      return withPath(Texte.t("Die App selbst: Im Startmenü mit der rechten Maustaste auf Bewerbungsbegleiter klicken und «Deinstallieren» wählen."));
    }
    if (report.art === MACOS) {
      return withPath(Texte.t("Die App selbst: Bewerbungsbegleiter aus dem Ordner Programme in den Papierkorb ziehen."));
    }
    if (report.art === APPIMAGE && report.appimage) {
      return withPath(du ? Texte.t("Die App selbst: die Datei {appimage} löschen, mit der du die App startest.", { appimage: SPOT })
                         : Texte.t("Die App selbst: die Datei {appimage} löschen, mit der Sie die App starten.", { appimage: SPOT }),
      report.appimage);
    }
    return null;  // started from source: there is no app file to delete
  }

  /** The page after the removal, from POST /api/app/entfernen; parts that were not there are not listed. */
  function result(report, du) {
    const removed = PARTS.filter(code => report.entfernt.includes(code)).map(partName);
    const failed = PARTS.filter(code => report.nichtEntfernt.includes(code)).map(code => failedLine(code, report, du));
    const title = failed.length === 0 ? Texte.t("Die App ist von diesem Computer entfernt.")
      : failed.length === 1 ? Texte.t("Die App ist entfernt, bis auf einen Teil.")
        : Texte.t("Die App ist entfernt, bis auf {anzahl} Teile.", { anzahl: failed.length });
    const finish = [
      withPath(du ? Texte.t("Die Browser-Erweiterung entfernst du in Chrome oder Edge unter Erweiterungen.")
                  : Texte.t("Die Browser-Erweiterung entfernen Sie in Chrome oder Edge unter Erweiterungen.")),
      appStep(report, du),
      report.datenordner ? withPath(du
        ? Texte.t("Dein Datenordner bleibt unter {pfad}. Brauchst du ihn nicht mehr, lösche ihn selbst; eine neue Einrichtung übernimmt ihn sonst.", { pfad: SPOT })
        : Texte.t("Ihr Datenordner bleibt unter {pfad}. Brauchen Sie ihn nicht mehr, löschen Sie ihn selbst; eine neue Einrichtung übernimmt ihn sonst.", { pfad: SPOT }),
      report.datenordner) : null,
    ].filter(Boolean);
    return {
      title,
      removedHeading: Texte.t("Entfernt"),
      removed,
      failedHeading: Texte.t("Nicht entfernt"),
      failed,
      finishHeading: Texte.t("Zum Schluss"),
      finish,
      end: du ? Texte.t("Die App ist geschlossen. Dieses Fenster kannst du jetzt schliessen.")
              : Texte.t("Die App ist geschlossen. Dieses Fenster können Sie jetzt schliessen."),
      copy: Texte.t("Pfad kopieren"),
      copied: Texte.t("Kopiert"),
      copiedNotice: Texte.t("Kopiert."),
    };
  }

  const api = { STORE, MACOS, APPIMAGE, LINUX, PARTS, speaksDu, cardHint, dialog, partName, result };
  if (typeof module !== "undefined") module.exports = api;
  else global.AppEntfernenLogik = api;
})(typeof window !== "undefined" ? window : globalThis);
