# Erweiterung und App über den lokalen Server

Stand 23.11.2026, ergänzt am 3.12.2026 um die erste Kopplung ohne Native Messaging (#465). Board-Item #357, nur Entwurf, kein Code. Andy hat am 16.11.2026 entschieden, das Paket für den Microsoft Store auf 0.4 zu verschieben: Deinstallieren soll nichts zurücklassen, und unter Linux sollen auch Browser als Snap und Flatpak gehen. Hintergrund ist `docs/design/msix-versuch.md`, «Folgen für #47», Punkt 1, dritter Weg: Die Erweiterung spricht ohne Native Messaging mit der App, über den lokalen Server, den die App ohnehin betreibt.

## Heute

- **Erweiterung:** `erweiterung/lib/app.js` öffnet mit `chrome.runtime.connectNative('bewerbungsbegleiter')` einen Port (Zeile 24) und schickt `hallo` und `anfrage`. Dafür steht `nativeMessaging` in `erweiterung/manifest.json` (Zeile 9).
- **Host:** Der Browser startet die App mit dem Origin der Erweiterung als Argument (`desktop/start.py`, `main`, Zeile 110; `desktop/native_host.py`, `invoked`). Der Host liest Port und Token aus `instanz.json` und reicht nur die Routen in `ALLOWED` weiter (`native_host.py`, Zeilen 30–37, `Host.answer`). Läuft die App nicht, startet er sie (`Host.running`, `launch`).
- **Eintrag beim Browser:** Bei jedem Start schreibt die App das Manifest des Hosts, unter Windows dazu vier Schlüssel unter HKCU (`desktop/native_messaging.py`, `register`; `desktop/start.py`, `prepare_extension`). Nur die IDs in `EXTENSION_IDS` stehen in `allowed_origins` (`native_messaging.py`, Zeilen 24–26 und `manifest`).
- **Lokaler Server:** `bewerbungen/server.py` bindet nur `127.0.0.1` (Zeile 114), auf einem freien Port, denn `erstelle_server` übergibt `port=0` (`bewerbungen/app.py`, Zeile 205). Er prüft den Header `Host` gegen DNS-Rebinding (`_host_erlaubt`), verlangt für `/api/` das Token pro Start (GET `t`, POST `X-Token`, `_token_gueltig`) und gibt Seiten nur mit Sitzung heraus (`_page_with_proof`). Port, Token und PID schreibt `desktop/instance.py`, `write`, nur für die Person lesbar (Modus 0600).

Die Erweiterung hat schon `http://127.0.0.1/*` in `host_permissions` und läuft als Inhaltsskript `app-bridge.js` auf Seiten der App (`manifest.json`, `content_scripts`). Neue Berechtigungen braucht der Vorschlag nicht.

## Vorschlag in Kürze

1. Die App lauscht zuerst auf einem von zehn festen Ports. Die Erweiterung probiert den zuletzt bekannten Port und dann diese zehn.
2. Die Erweiterung koppelt sich einmal mit der App, ohne Code und ohne Klick: Bestätigt wird die Kopplung von der Seite der App, die die Person ohnehin offen hat. Danach hat jede Erweiterung ein eigenes Geheimnis. Ohne Native Messaging braucht die erste Kopplung in einem Browser den Klick auf «App öffnen» oder «Verbinden» oder einen getippten Code (#465, «Erste Kopplung ohne Native Messaging»).
3. Vor jeder Sitzung beweist die App der Erweiterung, dass sie dieses Geheimnis kennt. Erst dann schickt die Erweiterung Daten.
4. Die App nimmt mit dem Geheimnis nur die Routen an, die heute der Host erlaubt.
5. Läuft die App nicht, startet sie die Erweiterung nicht mehr selbst. Das Popup bietet «App öffnen» über den Link `bewerbungsbegleiter://`.
6. Nach dem Übergang entfernt die App beim Start ihre Einträge für Native Messaging.

## Die App finden

**Heute zufällig.** Der Port ist bei jedem Start ein anderer (`port=0`). Die Erweiterung kann `instanz.json` nicht lesen; sie kennt den Port nur, weil der Host ihn meldet (`hallo` in `native_host.py`, Zeile 182).

**Vorschlag: feste Folge, sonst frei.**

- Die App versucht der Reihe nach zehn feste Ports, etwa `31470` bis `31479` (Beispielwerte, das Item legt sie fest). Sind alle besetzt, nimmt sie wie heute einen freien Port.
- Die Folge liegt unter 32768. Damit bleibt sie ausserhalb der Bereiche, aus denen Windows, macOS und Linux die Ports für ausgehende Verbindungen nehmen: 49152–65535 nach RFC 6335 (https://www.rfc-editor.org/rfc/rfc6335#section-6) und unter Windows (https://learn.microsoft.com/en-us/troubleshoot/windows-server/networking/default-dynamic-port-range-tcpip-chang), 32768–60999 als Vorgabe unter Linux (`ip_local_port_range`, https://www.kernel.org/doc/Documentation/networking/ip-sysctl.txt).
- Die Erweiterung merkt sich den Port des letzten Erfolgs in `chrome.storage.local` und probiert ihn zuerst, dann die zehn. Ein geschlossener Port auf `127.0.0.1` antwortet sofort mit einer Ablehnung; die Suche dauert also kaum.
- Jede Seite der App meldet ihren Origin über `app-bridge.js`. Liegt die App auf einem freien Port ausserhalb der Folge, lernt die Erweiterung ihn so, sobald eine Seite der App im selben Browser offen ist.

**Warum nicht nur die Seite der App?** Die App öffnet beim Start ihre Seite (`start.py`, `serve`, Zeile 255) und beendet sich eine Minute nach dem letzten Tab (`desktop/presence.py`, G36). Meist ist also eine Seite offen. Seit G99 öffnet sie sich aber im gewählten Browser (`start.py`, `open_app`). Wer die App in Edge öffnet und die Erweiterung in Chrome nutzt, braucht die feste Folge.

**Nebenwirkung:** Mit festem Port bleibt der Origin der Seiten über einen Neustart gleich. `localStorage` der Seiten überlebt dann den Neustart; heute geht er meist verloren, weil der Port wechselt. Das Cookie der Sitzung trägt den Port im Namen (`server.py`, `SESSION_COOKIE`) und wird bei jedem Start neu gesetzt; daran ändert sich nichts.

## Nur die eigene Erweiterung

### Wer die App erreichen kann

| Wer | Was er heute kann | Was der Vorschlag dagegen setzt |
| --- | --- | --- |
| Eine Webseite im Browser der Person | Anfragen an `127.0.0.1` schicken; die Antwort lesen kann sie nicht, denn der Server sendet keine CORS-Header (`server.py`, `_senden`). | Origin muss `chrome-extension://<ID aus EXTENSION_IDS>` sein; den Origin setzt der Browser, eine Seite kann ihn nicht fälschen. Dazu Host-Prüfung, Token oder Geheimnis und Local Network Access (unten). |
| Eine andere Erweiterung | Mit eigener Berechtigung für `127.0.0.1` dieselben Anfragen; mit Zugriff auf die Seiten der App liest sie dort das Token, das in jeder Seite steht (`server.py`, `_seite`). | Ihr Origin trägt ihre eigene ID, Kopplung und Routen der Erweiterung lehnt die App ab. Das Token in der Seite bleibt lesbar wie heute; das ändert der Vorschlag nicht. |
| Ein anderes Konto auf demselben Rechner | Den Port erreichen, aber `instanz.json` nicht lesen (`server.py`, Docstring; `instance.py`, `write`). Unter macOS und Linux liest es heute aber das Token aus den Startargumenten des Browsers, wenn die App ihre Seite öffnet (`app_browser.command`); das behebt #466. | Es kann jeden Origin setzen, aber keine Kopplung bestätigen, denn dafür braucht es die Sitzung der Person. Besetzt es einen festen Port, weicht die App auf den nächsten aus, und die Erweiterung schickt ihm nichts, weil es den Beweis nicht liefert. |
| Ein Prozess derselben Person | Alles: Er liest `instanz.json`, den App-Ordner und den Datenordner. | Bleibt so. Er liest dann auch die Datei mit den Geheimnissen der Erweiterungen. Native Messaging schützt davor heute ebenso wenig. |

### Kopplung

1. Der Service Worker erzeugt eine Kennung und ein Geheimnis (32 Zufallsbytes, `crypto.getRandomValues`) und legt beide in `chrome.storage.local` ab. Dieser Speicher gehört nur dieser Erweiterung in diesem Profil und wird nicht synchronisiert.
2. Er schickt `POST /api/erweiterung/kopplung` mit Kennung, Geheimnis und Browser (Chrome oder Edge). Die App nimmt das nur mit dem Origin einer ID aus `EXTENSION_IDS` an und hält es als offen, höchstens fünf Anfragen und zwei Minuten lang.
3. `app-bridge.js` gibt der Seite der App nur die Kennung weiter. Die Seite schickt mit ihrem Token `POST /api/erweiterung/kopplung/bestaetigen` mit dieser Kennung. Erst dann gilt die Kopplung.
4. Die App speichert Kennung, Geheimnis, Browser und Datum in `erweiterungen.json` im App-Ordner, Modus 0600 wie `instanz.json`. Die Kopplung überdauert Neustarts von App und Browser.

Das Geheimnis geht nie durch die Seite. Bestätigt wird nur die Kennung, die die echte Erweiterung über ihr Inhaltsskript meldet; eine offene Anfrage eines anderen Kontos bestätigt niemand. Die Person sieht davon nichts, ausser der Zeile «verbunden» (Abschnitt «Sichtbare Schritte»).

#### Erste Kopplung ohne Native Messaging (#465, G137)

**Die Lücke.** Die Kopplung oben braucht eine Seite der App, der die Erweiterung vertraut. `senderKind` (`erweiterung/lib/senders.js`) vertraut einer Seite auf `127.0.0.1` aber nur, wenn ihr Server mit dem Schlüssel bewiesen hat, dass er die App ist, oder wenn Native Messaging den Port meldet. Vor der ersten Kopplung gibt es keinen Schlüssel. Ohne Native Messaging, also im Store-Paket (#410) und überall nach #412, kann sich eine neue Erweiterung so nie koppeln.

Andy hat am 3.12.2026 zwei Wege entschieden: Der Normalfall ist ein Zufallscode im Link von «App öffnen» und «Verbinden», den nur die eingetragene App erhält. Klappt das nicht, zeigt die App einen Code, den die Person im Popup eintippt. Unter Linux gibt es nur den getippten Code («Wo der Link sichtbar wird»). Danach gilt G128: Jede weitere Verbindung in diesem Browser kommt ohne Code aus. Auch nach «Trennen» oder wenn `erweiterungen.json` verloren ist, koppelt sich die Erweiterung neu auf einem dieser Wege.

Die Sicherheitsprüfung vom 4.12.2026 hat den ersten Entwurf geprüft; ihre Befunde sind unten eingearbeitet, die Abweichungen begründet.

**Gemeinsam für beide Wege**

- **Zwei Routen** für beide Wege, mit `weg` = `link` oder `code`. K ist der Schlüssel des Codes (unten je Weg), `<port>` der Port, auf dem der Server selbst lauscht, nie der aus dem Header `Host`.
  1. `POST /api/erweiterung/erstkopplung` mit `{weg, kennung, zufall, browser}`, beim Link dazu `codekennung`. Die App beweist, dass sie den Code kennt: `beweis` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-app:<port>:<zufall>:<kennung>`), hex. Das Geheimnis schickt die Erweiterung hier noch nicht.
  2. `POST /api/erweiterung/erstkopplung/abschluss` mit `{weg, kennung, geheimnis, browser, nachweis}`, beim Link dazu `codekennung`. Die Erweiterung schickt das nur an den Port, der Schritt 1 bestanden hat. `nachweis` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-erweiterung:<port>:<kennung>:<geheimnis>`). Die App antwortet mit `bestaetigung` und `siegel` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-bestaetigung:<port>:<kennung>:<bestaetigung>`).
- **Danach wie oben:** Beide Seiten leiten den Schlüssel mit `derive_key` aus Geheimnis und `bestaetigung` ab. Die Erweiterung speichert ihn erst, wenn das Siegel stimmt und `hallo` auf diesem Port mit dem neuen Schlüssel den Beweis liefert.
- **Scheitert das,** also ein falsches Siegel, ein Abschluss ohne Antwort oder ein `hallo` ohne Beweis gleich nach dem Abschluss, verwirft die Erweiterung ihr Geheimnis, zieht ein neues und zeigt Schritt 18 (getippter Code) oder 19 (Code im Link). Still scheitert dieser Schritt nie, denn er ist das Zeichen, dass jemand den Code vor ihr verbraucht hat.
- **An den Port gebunden:** Ein fremder Server, der die Frage an die App weiterreicht, bekommt einen Beweis für deren Port. Zu seinem eigenen passt er nicht; das gilt schon für `hallo`. Die festen Ports bindet die App unter Windows mit `SO_EXCLUSIVEADDRUSE`.
- **Zwei Beweise:** Beweisen zwei oder mehr Ports denselben Code, koppelt sich die Erweiterung mit keinem (Schritte 18 und 19). Das kommt nur vor, wenn der Code nach aussen gelangt ist. Die Regel fängt einen fremden Server aber nur, wenn die App in derselben Runde antwortet; bei einem kalten Start antwortet der fremde Server womöglich allein. Für den Link gilt darum zusätzlich die Wartezeit unter «Code im Link», Punkt 6.
- **Welche Ports:** die zehn festen und dazu jeder Port, auf dem in diesem Browser eine Seite von `127.0.0.1` offen ist (gemeldet von `app-bridge.js`). Den Ausschlag gibt der Beweis, nie die Seite. So findet die Erweiterung die App auch, wenn ein fremdes Programm alle zehn Ports besetzt.
- **Nur für die Erweiterung:** Origin einer ID aus `EXTENSION_IDS` wie bei `kopplung`, Antworten ohne CORS-Header. Ein falscher Beweis oder Nachweis ergibt 403 mit `REFUSED`, ohne zu sagen, was nicht stimmte. Verglichen wird mit `secrets.compare_digest`, in der Erweiterung mit `same`. Die Erweiterung folgt keiner Weiterleitung (`redirect: 'error'` in `call`).
- **Einmal:** Nach dem Abschluss ist ein Code verbraucht. Die App behält ihn bis zum Ablauf mit der Kennung, die ihn verbraucht hat, und dem Schlüssel, der daraus entstand.
  - Dieselbe Kennung nochmals, etwa weil die Antwort verloren ging: Die App leitet aus dem neuen Geheimnis und der gespeicherten `bestaetigung` den Schlüssel ab und vergleicht ihn mit `compare_digest` mit dem gespeicherten. Stimmt er, kommt dieselbe `bestaetigung`. Stimmt er nicht, hat jemand den Code mit dieser Kennung, aber einem anderen Geheimnis verbraucht; die Kennung geht in Schritt 1 an jeden Port. Das zählt als doppelter Gebrauch.
  - Eine andere Kennung mit gültigem Nachweis: Der Code war zwei Erweiterungen bekannt, ebenfalls doppelter Gebrauch.
  - Bei doppeltem Gebrauch löscht die App die Kopplung aus dem ersten Abschluss, lehnt den zweiten ab und schreibt eine Warnung ins Protokoll, ohne Code und ohne Kennung. Beim getippten Code zeigt die Seite Schritt 18 mit einem neuen Code.
  - Schritt 1 beweist einen verbrauchten Code bis zu seinem Ablauf weiter. So kommt eine zweite Erweiterung bis zum Abschluss, und die App sieht den doppelten Gebrauch.
- **Keine Zählung:** Fehlversuche verwerfen keinen Code. Gegen Raten über die Routen schützt die Länge der Codes (unten). Ein Zähler liesse dagegen jedes fremde Programm den Code der Person verbrennen.
- **Nie in Protokoll oder Adresse:** Code, `codekennung`, `nachweis`, `beweis`, `siegel` und Geheimnis stehen nur im Body von POST-Anfragen. Der Server protokolliert nur den Pfad (`server.py`). Die App protokolliert den Link nie; `start.py` schreibt nur, dass er kam. Keine Seite der App trägt einen Code in ihrer Adresse.

**Code im Link**

**Dieser Weg ruht darauf, dass L geheim bleibt.** Wer L kennt, kann sich mit einem Server auf einem festen Port als App ausgeben. Die Regeln unten halten L aus Protokollen, Adressen und Argumenten heraus und fangen ab, was sich abfangen lässt; einen gelesenen Code machen sie nicht ungefährlich.

1. Klickt die Person im Popup auf «App öffnen» oder «Verbinden», solange die Erweiterung nicht gekoppelt ist, erzeugt das Popup einen Code L aus 32 Zufallsbytes (`crypto.getRandomValues`, base64url, 43 Zeichen). Es öffnet `bewerbungsbegleiter://oeffnen?browser=chrome&koppeln=<L>`. Das Popup erzeugt L selbst, damit `window.open` in der Geste des Klicks bleibt. Danach gibt es L mit `app-warten` dem Service Worker. Der hält ihn nur in `chrome.storage.session`, also im Speicher, bis zum Erfolg oder bis die 40 Sekunden um sind. `chrome.storage.session` bleibt bei seiner Vorgabe, die Inhaltsskripten den Zugriff verwehrt; `setAccessLevel` ruft die Erweiterung nie auf. Unter Linux (`chrome.runtime.getPlatformInfo`) setzt das Popup keinen Code in den Link, sondern `koppeln=1` wie bisher, und bietet gleich den getippten Code an (Schritt 14).
2. Den Link erhält nur das Programm, das für `bewerbungsbegleiter://` eingetragen ist. Ein anderes Konto kann für diese Person keinen Eintrag setzen: HKCU, Launch Services und `~/.local/share/applications` gehören ihr.
3. Läuft die App schon, erhält sie L unter macOS mit dem Apple Event selbst. Unter Windows startet der Link einen zweiten Prozess; der reicht L weiter und beendet sich: `POST /api/app/kopplungslink` mit dem Token aus `instanz.json`, wie `instance.forward_code` die Einladung. Läuft keine App, behält die startende App L selbst.
4. Die App hält höchstens drei Codes aus Links, je 120 Sekunden (wie `OPEN_SECONDS`); ein vierter verdrängt den ältesten. `codekennung` ist SHA-256 über `bewerbungsbegleiter-link-id:` und L, hex; sie verrät L nicht. Eine Webseite, die viele Links öffnet, kann so den Code der Erweiterung verdrängen; das verhindert nur die Kopplung, und die Person sieht dazu jedes Mal den Dialog des Browsers.
5. K ist L selbst, als Bytes: die 43 Zeichen in UTF-8, so wie sie im Link stehen, nicht die 32 Bytes vor base64url. 256 Bit errät niemand, darum braucht dieser Weg keine langsame Ableitung.
6. **Warten auf die Seite der App:** Wie bei `koppeln=1` öffnet die App ihre Seite in diesem Browser (`start.link_page`). Nach dem ersten Beweis schickt die Erweiterung noch nichts weiter. Sie probiert die Ports weiter, bis auf dem Origin des bewiesenen Ports eine Seite in diesem Browser erscheint (gemeldet von `app-bridge.js`), höchstens bis die 40 Sekunden um sind. Ein fremdes Konto kann in diesem Browser keine Seite öffnen; die Seite zeigt, dass die App, die den Link erhielt, auf diesem Port lauscht. Beweist in dieser Zeit ein zweiter Port denselben Code, bricht sie ab (Schritt 19). Erscheint keine Seite, bricht sie ebenfalls ab und bietet den getippten Code an (Schritt 14). Erst danach folgt der Abschluss.
7. **Bestätigung durch die Seite:** Eine Kopplung über den Link gilt nach dem Abschluss zuerst nur vorläufig. Die Erweiterung meldet der Seite ihre Kennung, und die Seite bestätigt sie mit ihrem Token über `kopplung/bestaetigen`. Für eine vorläufige Kopplung setzt diese Route nur den Stand auf bestätigt; sie zieht keine neue `bestaetigung` und ändert den Schlüssel nicht, anders als `confirm` heute. Vorläufig gibt `hallo` nur den Beweis, kein `einstieg`, und `authorized()` nennt keine Kennung, also erreicht die Erweiterung keine Route aus `ALLOWED`. Unbestätigt verfällt die Kopplung nach 120 Sekunden. Grund: Eine Webseite kann einen eigenen Code in den Link setzen (unten, «Restrisiko»).
8. `koppeln=1` bleibt für Erweiterungen vor #465 und unter Linux gültig und öffnet die Seite wie bisher.

**Gebaut auf der Seite der App (#468):** `bewerbungen/link_pairing.py` mit Ableitungen und Fristen, `ExtensionAccess` hält Codes und vorläufige Kopplungen nur im Speicher; die gemeinsamen Prüfwerte stehen unter `link` in `erweiterung/tests/kopplung-werte.json`.

- `urlscheme.open_request` liest `koppeln=<L>` nur, wenn L genau 43 Zeichen base64url hat; sonst gilt der Link wie bisher. Die Darstellung der Anfrage (`repr`) lässt L weg.
- Ein zweiter Start reicht L mit `instance.forward_link_code` im Body weiter; ein neuer Start behält ihn (`start.hold_link_code`). Derselbe Code nochmals ändert nichts, ein verbrauchter wird so nie wieder neu.
- Vorläufig antwortet `hallo` nur mit `beweis`: ohne `zufall_app`, also ohne Sitzung, ohne `einstieg`, `app` und `sprache`. Eine bestätigte Kopplung derselben Kennung geht in `hallo` vor, denn die Kennung geht in Schritt 1 an jeden Port.
- Doppelter Gebrauch löscht die Kopplung aus dem ersten Abschluss, auch wenn die Seite sie schon bestätigt hat, und verwirft den Code; danach beweist Schritt 1 ihn nicht mehr.
- **Dieselbe Kennung mit einem zweiten Code** (gefunden beim Bau): Die Kennung geht in Schritt 1 an jeden Port. Wer einen anderen Code hält, etwa einen, den eine Webseite in einen Link gesetzt hat, könnte in ihrem Namen abschliessen, und die Seite bestätigte dann seinen Schlüssel. Darum gilt ein Abschluss mit einem neuen Code für eine Kennung, die schon vorläufig gekoppelt ist, als Konflikt: Beide Kopplungen fallen weg, und der Code mit. Eine Erweiterung, die nach einem Fehlschlag mit neuem Code und alter Kennung neu ansetzt, scheitert so einmal mehr und zeigt Schritt 18 oder 19 wie unter «Scheitert das»; Item 12 kann dafür bei jedem neuen Versuch eine neue Kennung ziehen. Ebenso geht beim Bestätigen eine offene Anfrage auf dem alten Weg einer vorläufigen Kopplung derselben Kennung vor, denn deren Schlüssel braucht die `bestaetigung`, die nur die Seite sieht.
- `weg` mit einem anderen Wert als `link` oder `code` (#470) lehnt die App mit `UNKNOWN_FORM` (400) ab.
- **macOS:** `desktop/apple_events.py` übergibt den Hauptfaden der gepackten App der Ereignisschleife von AppKit und nimmt das GURL-Ereignis dort entgegen, über ctypes und die Laufzeit von Objective-C, ohne neues Paket; der Server läuft in einem Faden. Ein Link, der die App startet, kommt vor dem Ende des Starts an und öffnet nur seine eigene Seite. `argv_emulation` steht im Spec ausdrücklich auf `False`. Geprüft ist in den Tests, dass der Handler das Ereignis bekommt, wenn es im eigenen Prozess verteilt wird; ob Launch Services es der laufenden, gepackten App zustellt, prüft erst ein gebautes Paket.

**Gebaut auf der Seite der Erweiterung (#469):** `erweiterung/lib/link-pairing.js` mit den Ableitungen und dem Ablauf; das Popup und der Service Worker rufen ihn auf.

- Das Popup zieht L im Klick mit `crypto.getRandomValues` und öffnet den Link mit `window.open`, nur unter Windows und macOS (`LINK_SYSTEMS`). Unter Linux und bei unbekanntem System bleibt es bei `koppeln=1`. Mit `app-warten` geht L an den Service Worker. Der legt ihn unter `link-code` in `chrome.storage.session` ab und löscht ihn nach Erfolg, Abbruch oder den 40 Sekunden.
- Jede Probe der 40 Sekunden ist eine Runde von `LinkPairing.step()`. Gefragt werden die zehn festen Ports und die Ports aller offenen Seiten mit `app-bridge.js`. Seiten, denen noch kein Beweis vertraut, hält der Service Worker dafür offen, statt die Verbindung zu trennen. Sie erfahren nur die Kennung, und nur auf dem bewiesenen Port.
- Jeder Versuch zieht eine neue Kennung und ein neues Geheimnis und verwirft einen Schlüssel, den die App nicht mehr annimmt. So trifft er nie auf eine vorläufige Kopplung aus einem früheren Versuch.
- Gespeichert wird nach dem Abschluss nur `vorlaeufig` {port, schluessel}. Die Seite auf diesem Port darf in dieser Zeit nur `kopplung-bestaetigt` schicken (`pairingPageKind`). Ganz gilt die Kopplung, wenn `hallo` danach eine Sitzung liefert, also erst nach der Bestätigung durch die Seite.
- Schritt 14 nach 40 Sekunden, 19 und 20 zeigt das Popup mit den Texten aus der Tabelle unten. «Mit Code verbinden» und die Ansicht aus Schritt 15 kamen mit #471 dazu (unten).

**Wo der Link sichtbar wird**

- **Windows** übergibt ihn als Argument (`"%1"` in `urlscheme.register_windows`, im Paket `windows.protocol`). Die Befehlszeile eines Prozesses lesen nach der Vorgabe von Windows nur sein Konto und Administratoren. Item 11 prüft das mit einem zweiten Konto.
- **macOS** übergibt ihn als Apple Event. Die Argumente eines Prozesses sieht dort jedes Konto (`ps -axo user,args`). Darum darf der Link nie in Argumente gelangen: Die laufende App nimmt das Apple Event selbst entgegen, ohne neuen Start mit dem Link als Argument, ohne `open --args` und ohne die Umwandlung von Apple Events in Argumente, die PyInstaller in einer Datei mit allem anbietet. Item 11 prüft mit einem zweiten Konto, dass L in keinem `ps` steht.
- **Linux** übergibt ihn als Argument (`%u` im Menüeintrag), und `/proc/<pid>/cmdline` ist für jedes Konto lesbar. Nach einem kalten Start stünde L dort, solange die App läuft. Ein anderes Konto könnte L lesen, sich mit einem Server auf einem festen Port als App ausgeben und die Erweiterung an sich koppeln, bevor die App antwortet. Darum setzt die Erweiterung unter Linux nie einen Code in den Link und koppelt dort nur über den getippten Code. Auf `hidepid` stützt sich der Entwurf nicht: `hidepid=2,gid=<Gruppe>` nimmt eine Gruppe aus, und Protokolle des Desktops, die die Gruppe `adm` lesen kann, halten Befehlszeilen von Starts fest. Später kann D-Bus-Aktivierung (`DBusActivatable`) den Link ohne Argument übergeben; dann lässt sich der Weg über den Link unter Linux neu prüfen. Das gehört nicht zu 0.4.
- **Im Browser:** Ob er den Link im Verlauf oder in einem leeren Tab stehen lässt, liess #404 offen. Geprüft am 4.12.2026 (#469) mit Chrome 158 auf macOS, in einem frischen Profil und mit einem erfundenen Schema ohne eingetragenes Programm, damit der echte Link nie geöffnet wird. `window.open` aus einem Klick liess einen leeren Tab ohne Adresse zurück, auch nach 4 Sekunden. Im Verlauf (`History`, Tabelle `urls`) stand nur die Seite mit dem Knopf, der Link nicht. In keiner Datei des Profils kam das Schema vor, auch nicht in den Dateien der Sitzung. Was nicht im Verlauf und in keinem Tab steht, lädt Chrome Sync nicht hoch. Ungeprüft bleibt, wie sich Chrome verhält, wenn ein Programm für das Schema eingetragen ist und die Person den Dialog erlaubt; das zeigt erst der Test mit der gebauten App. Bleibt der Link dort im Verlauf, lädt Chrome Sync ihn hoch. Dann ist L aber schon verbraucht oder abgelaufen, und lesen könnte ihn nur, wer das Profil oder das Konto der Person liest.
- **Startargumente des Browsers:** Öffnet die App ihre Seite, steht heute unter macOS und Linux die Adresse mit dem Token in den Argumenten des Browsers (`app_browser.command`, aufgerufen von `start.open_app` und `start.link_page`). Das betrifft jede Seite der App, nicht nur die Kopplung, und gehört nicht zu diesem Entwurf. #466 behebt es auf `main`, etwa mit einer Datei zum Weiterleiten im App-Ordner, Modus 0600. Die Seite, die die App für den Link öffnet, trägt nie L.

**Code zum Eintippen**

- **Wo er steht:** Die App zeigt ihn auf Wunsch auf ihrer Seite (Schritte 16 und 17), geholt mit `POST /api/erweiterung/code` und dem Token der Seite. Diese Antwort ist der einzige Ort, an dem er steht. Die App behält nur K und das Salz, im Speicher.
- **Zeichen:** 10 Zeichen aus 27: `23456789ACDEFGHJKMNPQRTVWXY`. Es fehlen 0, O, 1, I, L, B, S, Z und U. Gezeigt in zwei Gruppen zu fünf, etwa «ACD4F-7KMXQ», mit geschütztem Bindestrich. Gezogen mit `secrets.choice`. Das ergibt 47,5 Bit.
- **Eingabe:** Gross- und Kleinschreibung gelten gleich, Leerzeichen und Bindestriche fallen weg. S zählt als 5, Z als 2, B als 8, U als V. Enthält die Eingabe 0, O, 1, I oder L, sagt das Popup, welche Zeichen vorkommen (Schritt 15).
- **Ableitung:** K = PBKDF2-HMAC-SHA256 über die 10 Zeichen, mit dem Salz `bewerbungsbegleiter-code:v1:` und `salz`, 600 000 Runden, 32 Bytes. `salz` sind 16 Zufallsbytes, die die App mit dem Code zieht; Schritt 1 schickt sie mit dem Beweis. Die App rechnet K einmal beim Erzeugen (`hashlib.pbkdf2_hmac`), die Erweiterung einmal je Salz (`crypto.subtle.deriveBits` mit `PBKDF2`). Auf einem gewöhnlichen Rechner dauert das unter einer Sekunde. Ein fremder Server kann ein eigenes Salz schicken und die Erweiterung so eine Ableitung mehr rechnen lassen. Darum rechnet sie höchstens zwei Salze pro Runde; antworten mehr Ports mit verschiedenen Salzen, bricht sie ab und zeigt den Text aus Schritt 15, dass der Code nicht passt. 600 000 Runden empfiehlt OWASP für PBKDF2-HMAC-SHA256 (https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- **Gültig:** 10 Minuten, nur einmal, immer nur einer. «Neuer Code» macht den alten ungültig.
- **Keine Bestätigung durch die Seite:** Den Code sieht nur, wer den Bildschirm sieht. Eine Kopplung mit ihm gilt sofort ganz.

**Gebaut auf der Seite der App (#470):** `bewerbungen/code_pairing.py` mit Zeichen, Ableitung und Fristen; `ExtensionAccess` hält vom Code nur K, das Salz und eine Nummer, im Speicher. Die gemeinsamen Prüfwerte stehen unter `code` in `erweiterung/tests/kopplung-werte.json`, gerechnet mit der Standardbibliothek von Python; `erweiterung/tests/code-werte.test.mjs` rechnet sie mit WebCrypto nach.

- `POST /api/erweiterung/code` antwortet mit `{code, nummer}`, ohne Bindestrich. `salz` steht in der Antwort von Schritt 1 als Hex, 32 Zeichen; das Salz von PBKDF2 sind `bewerbungsbegleiter-code:v1:` und die 16 Bytes dahinter. Der Code geht als ASCII in PBKDF2.
- Für die Seiten nennt `GET /api/erweiterung/stand` unter `codes` den Stand jedes Codes nach seiner `nummer`: `offen`, `verbunden` mit `browser`, `abgelaufen`, `doppelt` oder `ersetzt`, wenn eine andere Seite einen neuen geholt hat. Den Code selbst nennt diese Route nie. Die App behält den Stand der letzten acht Codes, damit jede offene Box sagen kann, was aus ihrem wurde.
- Die Box (`seiten/verbindungscode.js`, Wörter und Darstellung ohne DOM in `seiten/verbindungscode-logik.js`) fragt alle zwei Sekunden nach dem Stand. Bei `doppelt` zeigt sie den Text aus Schritt 18 und holt gleich einen neuen Code. Hat eine andere Seite inzwischen einen neuen geholt, zeigt sie «Der Code ist abgelaufen.», denn die App kennt den neuen Code nicht mehr und kann ihn keiner zweiten Seite geben. Solange eine Box einen Code zeigt, bietet keine andere Box derselben Seite «Code zum Verbinden anzeigen» an; ein zweiter Klick kann den Code also nicht still ungültig machen.
- Nach «verbunden» fragt die Box weiter, bis der Code nach 10 Minuten abläuft, denn bis dahin kann ein zweiter Gebrauch die Kopplung noch löschen. Die Zeile «Die Erweiterung in … ist verbunden.» steht grün wie «Erweiterung verbunden.» der Einrichtung. Bei einer neuen Kopplung und bei einem zweiten Gebrauch lädt Einstellungen die Kopplungen im selben Moment neu, die gelöschte Zeile verschwindet also mit dem Text aus Schritt 18. Den Chip in der Seitenleiste schaltet weiter die Erweiterung über `app-bridge.js` («verbindung»); das schickt sie nach einer Kopplung mit dem Code (#471).
- «Kopiert.» ist ein Stand ohne Unterstreichung, angesagt für Screenreader, und nach zwei Sekunden steht wieder «Kopieren».
- Screenreader lesen den Code aus einem versteckten Text mit Leerzeichen zwischen den Zeichen; der sichtbare Code ist für sie verborgen.
- «10 Minuten» steht mit geschütztem Leerzeichen, wie jede Dauer der App (G45); die Tabelle «Texte» schreibt es, wie beim Französischen, ohne.
- Einrichtung: Im selben Browser ersetzt der Text aus Schritt 17 den Knopf «Seite neu laden»; darunter steht die Box. «Oder mit einem Code verbinden:» und die zweite Box stehen nur, wenn die App den Weg der Erweiterung zum Server hat.

**Gebaut auf der Seite der Erweiterung (#471):** `erweiterung/lib/code-input.js` liest die Eingabe und sagt, wann das Popup den Code anbietet; `erweiterung/lib/code-pairing.js` koppelt im Service Worker. Beide ohne DOM und `chrome.*`.

- Das Popup prüft die Eingabe selbst und schickt nur einen gültigen Code, schon gelesen wie die App ihn zog, mit `code-verbinden` an den Service Worker. Nur das Popup darf das (`ALLOWED.popup`); der Service Worker liest ihn noch einmal.
- Ein Versuch zieht eine neue Kennung und ein neues Geheimnis, fragt Schritt 1 auf den zehn festen Ports und den Ports offener Seiten, rechnet K je Salz mit WebCrypto und schickt das Geheimnis nur an den einen bewiesenen Port. Gilt danach das Siegel nicht oder liefert das erste hallo keine Sitzung, verwirft er das Geheimnis. Ein Versuch mit dem Code beendet ein Warten auf die Kopplung über den Link.
- Ein abgelaufener Code und einer, den die App nie zeigte, sehen für die Erweiterung gleich aus: Schritt 1 lehnt beide ab, das Popup sagt «Dieser Code passt nicht.».
- Nach der Kopplung gehören die offenen Seiten auf dem Port zur App, und jede Seite der App hört «verbindung»; so schaltet der Chip in der Seitenleiste sofort. Dieselbe Meldung schickt der Service Worker nach einer bestätigten Kopplung über den Link (`announcePaired`).
- Die Zeit, seit der die Ansicht offen ist, steht unter `code-ansicht` in `chrome.storage.session`; den Code selbst speichert das Popup nirgends. Nach «Verbunden. …» zeigt das Popup nach zwei Sekunden wieder seine gewohnte Ansicht.
- «Mit Code verbinden» gibt es zweimal im Popup: zuletzt und unauffällig, 6 px unter den Zeilen wie diese unter dem Knopf, und nach 40 Sekunden ohne Kopplung als Hauptknopf über «Verbinden», das dann als zweiter Knopf steht. Schritt 19 und Linux zeigen gleich die Ansicht, mit ihrer Zeile darüber.
- Nach «Abbrechen» in Schritt 19 bietet der Hinweis den Code zuerst an, wie nach 40 Sekunden. Unter der Linux-Zeile gibt es kein «Abbrechen», «Verbinden» steht allein über die ganze Breite. Unter Linux fehlen im Hinweis die Zeilen zur Abfrage des Browsers, denn «Verbinden» öffnet dort keinen Link.
- Steht eine Meldung unter dem Feld, trägt es `aria-invalid="true"`, bis wieder getippt wird. Nach «Dieser Code gilt nicht mehr.» ist die Eingabe markiert, damit der neue Code sie ersetzt.

**Raten wird teuer, nicht unmöglich.** Ein fremder Server kann die App mit eigener Kennung und eigener Zufallszahl nach einem Beweis fragen; ein einziger Beweis genügt ihm. Damit rät er offline: einen Kandidaten nehmen, K ableiten, HMAC vergleichen. Bei einem kurzen Code mit HMAC allein dauert das Millisekunden. Ausschliessen lässt sich das ohne PAKE nicht; die Ableitung macht es pro Angreifer teuer:

- Jeder Kandidat kostet 600 000 Runden HMAC-SHA256. Eine RTX 4090 schafft damit etwa 15 000 Kandidaten pro Sekunde (Schätzung der Sicherheitsprüfung nach Messungen von hashcat).
- Mit einer solchen Karte trifft ein Angreifer in den 10 Minuten, die ein Code gilt, mit einer Wahrscheinlichkeit von etwa 4 zu 100 Millionen; für die Hälfte der 27^10 Codes bräuchte er über 200 Jahre.
- Mit 1000 solchen Karten liegt die Wahrscheinlichkeit in den 10 Minuten bei etwa 4 bis 6 zu 100 000, je nach Leistung der Karte.
- Das Salz pro Code verhindert, dass sich Rechenarbeit von einem Code auf den nächsten übertragen lässt.
- Raten über die Routen scheitert an den 47,5 Bit, auch ohne Zähler.

**Warum 10 Zeichen und nicht 12.** 12 Zeichen brächten 9,5 Bit mehr und drückten die Zahl für 1000 Karten auf etwa 6 zu 100 Millionen. Der Angreifer ist hier aber ein anderes Konto auf dem Rechner der Person, das zur selben Zeit einen festen Port hält und den Code in 10 Minuten knacken muss. Rechenleistung von 1000 Karten auf Abruf passt nicht zu diesem Bild, und zwei Zeichen mehr tippt jede Person bei jeder Kopplung. Der Entwurf bleibt bei 10.

**Warum kein PAKE.** Ein PAKE wie SPAKE2 oder CPace liesse auch einen kurzen Code zu, denn wer mitlauscht oder fragt, bekommt nichts zum Raten. WebCrypto kann die nötigen Rechnungen auf der Kurve aber nicht. Die Erweiterung bräuchte eine Bibliothek wie `@noble/curves`, die App ein Paket wie `spake2` (das `hkdf` mitbringt) oder eigene Kurvenrechnung über `cryptography`. Das wären zwei neue Abhängigkeiten in Code, der die Sicherheit trägt, um zwei bis drei Zeichen zu sparen. PBKDF2 gibt es auf beiden Seiten schon.

**Was ein fremder Server auf einem anderen festen Port kann**

| | Er kann | Er kann nicht |
| --- | --- | --- |
| Beide Wege | sehen, dass eine Erweiterung sucht (Kennung, Zufallszahl, Browser; nichts davon ist geheim); Verbindungen bis `PROBE_MS` offen halten; alle zehn Ports besetzen, dann findet die Erweiterung die App nur über eine offene Seite | das Geheimnis bekommen, denn die Erweiterung schickt es nur an den bewiesenen Port; einen Beweis der App für seinen eigenen Port verwenden |
| Code im Link | nichts ohne L; mit L, das nach aussen gelangt ist, sich als App ausgeben, bis die Seite der App fehlt oder die App selbst beweist (Punkt 6) | L kennen, solange L geheim bleibt: Unter Windows und macOS steht er in keinem Argument, unter Linux gibt es den Weg nicht |
| Getippter Code | Beweise der App holen und damit offline raten (oben) | den Code verbrennen, denn Fehlversuche zählen nicht; abschliessen ohne den Code |

**Restrisiko: ein Link von einer Webseite.** Eine Webseite kann `bewerbungsbegleiter://oeffnen?…&koppeln=<eigener Code>` öffnen. Der Browser fragt dann «Eine Website möchte diese Anwendung öffnen.», und erlaubt die Person das, hält die App einen Code, den die Webseite kennt.

- Die Webseite selbst kann nicht abschliessen: Sie setzt den Origin der Erweiterung nicht und liest keine Antwort.
- Ein Programm eines anderen Kontos, dem die Webseite den Code gibt, kann abschliessen, denn es setzt jeden Origin. Seine Kopplung bleibt aber vorläufig: Die Seite der App bestätigt nur Kennungen, die die Erweiterung in diesem Browser über ihr Inhaltsskript meldet (Punkt 7 oben). Vorläufig bekommt es von `hallo` nur den Beweis, kein `einstieg` mit dem einmaligen Code für eine Sitzung der Seiten, also nie das Token. Nach 120 Sekunden verfällt die Kopplung. Item 11 prüft genau das mit einem Test.

**Firefox (G136):** Der Ablauf gilt dort gleich, mit dem Origin `moz-extension://` und PBKDF2 aus WebCrypto. Ob `window.open` aus dem Popup den Link in Firefox öffnet, ist ungeprüft.

**Befunde der Sicherheitsprüfung (4.12.2026), wo sie stehen:**

- Kritisch 1, Linux: kein Code im Link unter Linux, kein 409, kein Verlass auf `hidepid` («Wo der Link sichtbar wird»).
- Hoch 2, vorläufige Kopplung: nur der Beweis aus `hallo`, kein `einstieg`, keine Kennung aus `authorized()` («Code im Link», Punkt 7; Test in Item 11).
- Hoch 3, Argumente unter macOS und Linux: Satz zu macOS berichtigt, Apple Event in der laufenden App (Item 11); das Token in den Startargumenten des Browsers behebt #466.
- Hoch 4, Schlüssel in jeder Anfrage: Schlüssel der Sitzung aus `hallo` («Jede Sitzung»; gebaut in #467).
- Mittel 5, Wiederholung mit derselben Kennung: Vergleich des abgeleiteten Schlüssels; ein `hallo` ohne Beweis nach dem Abschluss zeigt Schritt 18 oder 19 («Einmal», «Scheitert das»).
- Mittel 6, 409 und zwei Beweise: 409 entfällt; Warten auf die Seite der App und Abbruch bei einem zweiten Beweis; der Weg ruht darauf, dass L geheim bleibt («Code im Link», Punkt 6).
- 12 Zeichen: nicht übernommen, Begründung unter «Warum 10 Zeichen und nicht 12».
- Die Befunde mit niedrigem Gewicht stehen in den Zeilen der Items 11–14.

### Jede Sitzung

- **Beweis der App:** `POST /api/erweiterung/hallo` mit Kennung und einer Zufallszahl. Die App antwortet mit HMAC-SHA256 über `bewerbungsbegleiter-app:`, ihren Port und die Zahl, mit dem Schlüssel der Kopplung. Stimmt der Wert nicht, probiert die Erweiterung den nächsten Port und schickt dem falschen nichts.
- **Schlüssel der Sitzung (#467):** Der Schlüssel der Kopplung geht nach der Kopplung nie mehr über die Leitung. Vor #467 (#406, #407) stand er in jeder Anfrage im Header. Beendet sich die App, etwa eine Minute nach dem letzten Tab oder für ein Update, kann ein anderes Konto den frei gewordenen festen Port nehmen; die nächste Anfrage der Erweiterung gäbe ihm den Schlüssel, und es könnte sich auf Dauer als Erweiterung ausgeben. Darum:
  - `hallo` antwortet zusätzlich mit einer eigenen Zufallszahl der App. Beide Seiten leiten daraus den Schlüssel der Sitzung ab: HMAC-SHA256(Schlüssel der Kopplung, `bewerbungsbegleiter-sitzung:<port>:<zufall der Erweiterung>:<zufall der App>`).
  - Die Anfrage trägt `X-Erweiterung: <Kennung>:<Marke>`, auch bei GET, damit nichts davon in einer Adresse steht. Die Marke ist HMAC-SHA256(Schlüssel der Sitzung, `bewerbungsbegleiter-anfrage`) (#475); so geht auch der Schlüssel der Sitzung nie über die Leitung. Die App hält Sitzungen nur im Speicher dieses Laufs und vergleicht mit `secrets.compare_digest`.
  - Die App hält je Kennung die neuesten acht Sitzungen; «Trennen» und ein Neustart beenden sie. Die gemeinsamen Prüfwerte für Python und JavaScript stehen in `erweiterung/tests/kopplung-werte.json`.
  - Gebaut in #467; die Items 11–14 setzen darauf auf.
- **Beweis vor jeder Anfrage (#475):** Nach #467 blieben zwei Lücken. Beendet sich die App ohne Fehler dazwischen, ging die nächste Anfrage samt Inhalt an den, der den Port inzwischen hielt, und dessen Antwort galt. Und jedes 403 liess die Erweiterung die Kopplung vergessen, auch eines von ihm. Darum:
  - Vor jeder Anfrage sagt die Erweiterung `hallo`, ohne Header, und schickt die Anfrage erst, wenn die App auf diesem Port eben bewiesen hat, dass sie den Schlüssel kennt. Jede Anfrage hat so ihre eigene Sitzung. Ein fremder Server auf dem Port hört nur Kennung und Zufallszahl, nie einen Inhalt.
  - Gewählt statt eines versiegelten Inhalts: Versiegeln hiesse verschlüsseln. Python hat dafür keine Bordmittel, die App hätte aber `cryptography` schon (für die Updates); in #475 stand hier fälschlich, es bräuchte eine neue Abhängigkeit. Entschieden hat anderes: Ein GET trägt seine Daten in der Adresse, die sich nicht versiegeln lässt, und beide Seiten bräuchten neuen Code zum Verschlüsseln. Das `hallo` davor braucht nichts Neues und deckt beides.
  - Was es kostet: ein Aufruf mehr an 127.0.0.1 pro Anfrage. Gemessen gegen den Server der App (300 Runden, Mac, Python als Gegenstelle) dauert ein `hallo` im Median 0,25 ms, im 95. Perzentil 0,35 ms, etwa gleich lang wie die Anfrage selbst; der Browser legt für seinen `fetch` noch etwas dazu, das hier nicht gemessen ist. Eine Suche schickt ihre Anfragen nacheinander; selbst 400 davon kosten so zusammen rund 0,1 s, neben Etappen mit einer Minute Pause. Wer die App erst sucht, sagt dazu einmal mehr `hallo`.
  - Jede Antwort auf eine Anfrage mit gültiger Marke trägt `X-Erweiterung-Siegel`: HMAC-SHA256(Schlüssel der Sitzung, `bewerbungsbegleiter-antwort:<Status>:` und der Inhalt, wie er übertragen wird). Eine Antwort ohne passendes Siegel glaubt die Erweiterung nicht; die Anfrage geht dann über Native Messaging, die Kopplung bleibt. So antwortet auch eine ältere App ohne Siegel weiter über Native Messaging.
  - Vergessen wird eine Kopplung nur auf einen Beweis hin. «Trennen» behält statt des Schlüssels einen davon abgeleiteten Wert der Trennung, HMAC-SHA256(Schlüssel, `bewerbungsbegleiter-trennung`), für die neuesten 16 Kennungen in `erweiterungen.json`. Fragt diese Kennung danach mit `hallo`, antwortet die App mit 403 und `abschied`: HMAC-SHA256(Wert der Trennung, `bewerbungsbegleiter-getrennt:<port>:<zufall>`). Nur wer den Schlüssel hat, kann das prüfen, und nur dann vergisst die Erweiterung die Kopplung. Jedes andere 403, auch von der App selbst, lässt sie stehen; eine neue Kopplung ersetzt sie ohnehin.
- **Erlaubte Routen:** Mit diesem Header nimmt der Server nur die Routen aus `ALLOWED` an, die heute in `native_host.py` stehen, dazu `hallo`. Die Liste wandert vom Host in den Server; alles andere lehnt er mit 403 ab.
- **Origin:** Die App prüft den Header `Origin` bei jeder Anfrage mit `X-Erweiterung`. Gegen eine Webseite ist das ein Schutz, gegen einen Prozess nicht, denn der setzt jeden Header. Darum entscheidet das Geheimnis.
- **Einstiegslink:** `hallo` gibt heute `einstieg` zurück, die Adresse mit dem Token der App (`native_host.py`, Zeile 183). Die Erweiterung braucht sie, um die Trefferliste in einem Browser ohne Sitzung zu öffnen (`erweiterung/lib/app-tab.js`, `showHits`). Der Vorschlag ersetzt sie durch einen Link mit einem einmaligen Code, der nur eine Sitzung startet. So erreicht die Erweiterung nie das volle Token.
- **Trennen:** Entfernt die Person eine Kopplung in den Einstellungen, antwortet die App auf diese Kennung mit 403 und dem Beweis der Trennung (#475). Die Erweiterung löscht dann ihr Geheimnis und koppelt sich neu: mit Native Messaging, sobald eine Seite der App offen ist, sonst über «Verbinden» oder den getippten Code (Schritt 20).

`erweiterung/lib/senders.js`, `senderKind`, vertraut einer Seite auf `127.0.0.1` heute nur, wenn ihr Origin die Adresse ist, die der Host meldet. Künftig ist es der Origin, dessen App den Beweis geliefert hat.

## Was Chrome und Edge erlauben

- **Host-Berechtigung statt CORS:** Der Service Worker einer Erweiterung darf Server ausserhalb seines Origin erreichen, wenn die Erweiterung dafür eine Host-Berechtigung hat; Inhaltsskripte dürfen das nicht, für sie gilt die Same-Origin-Policy der Seite (https://developer.chrome.com/docs/extensions/develop/concepts/network-requests). Alle Anfragen gehen darum vom Service Worker aus, nie von `app-bridge.js`. `http://127.0.0.1/*` steht schon im Manifest; neue Warnungen beim Update gibt es nur für neue Berechtigungen (https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings).
- **Private Network Access ist abgelöst.** Die Vorabanfragen (Preflights) von Private Network Access wurden zurückgestellt; Local Network Access ersetzt sie (https://developer.chrome.com/blog/local-network-access). Chrome fragt seit Version 142 nach, wenn eine Seite aus dem öffentlichen Netz das lokale Netz oder `127.0.0.1` erreichen will. Für `127.0.0.1` gilt die Berechtigung `loopback-network` (https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access).
- **Erweiterungen sind ausgenommen.** Microsoft schreibt für Edge ab Version 143, Local Network Access gelte vorerst nicht für Erweiterungen mit den nötigen Host-Berechtigungen (https://learn.microsoft.com/deployedge/ms-edge-local-network-access). Für Chrome sagt das Chrome-Team im Forum dasselbe und nennt einen Fehler, der Erweiterungen trotz Host-Berechtigung traf und ab Chrome 144.0.7512.0 behoben ist (https://groups.google.com/a/chromium.org/g/chromium-extensions/c/pUDh8RiTjJk). Eine Seite der offiziellen Dokumentation von Chrome, die Erweiterungen ausdrücklich nennt, habe ich nicht gefunden.
- **Service Worker ohne Fenster:** Für gewöhnliche Webseiten gilt, dass ein Service Worker die Abfrage nicht selbst auslösen kann; er braucht die Berechtigung schon aus einem Fenster (gleiche Quellen wie oben). Für den Service Worker einer Erweiterung mit Host-Berechtigung gilt das nicht: Im Prototyp kam in keinem der beiden Browser eine Abfrage, auch nicht für einen frisch geweckten Worker (Abschnitt «Ergebnis des Prototyps»).
- **Die Seiten der App selbst** laufen auf `127.0.0.1` und sprechen mit `127.0.0.1`; Anfragen innerhalb von Loopback lösen keine Abfrage aus (Edge-Dokument oben, Abschnitt zu lokalem Testen).
- **Vorabanfrage OPTIONS:** Der Server kennt kein `do_OPTIONS`. Der Service Worker mit Host-Berechtigung schickt keine Vorabanfrage, auch nicht mit `X-Erweiterung`; ein POST trägt den Origin `chrome-extension://<ID>`, ein GET keinen (Abschnitt «Ergebnis des Prototyps»).

## Wenn die App nicht läuft

**Heute** startet der Host die App, sobald eine Anfrage kommt (`Host.running`, mit `--kein-browser`, `launch_command`). Das Popup fragt bewusst nur `hallo`, damit das Öffnen des Popups die App nicht startet (`erweiterung/background.js`, `status`, Zeile 224); «Treffer in der App ansehen» startet sie dagegen (`openApp`, Zeile 300).

**Künftig** kann die Erweiterung kein Programm starten. Ein Weg bleibt, der schon heute für die Einladung gilt: der Link `bewerbungsbegleiter://`.

- Er ist überall eingetragen: Windows über `urlscheme.register_windows` oder im Paket über `windows.protocol` (`desktop/msix/AppxManifest.xml`, Zeilen 33–35), macOS im Bundle (`desktop/bewerbungsbegleiter.spec`, `CFBundleURLTypes`), Linux über `linux_desktop.register_quietly` (`start.py`, `register_link`).
- Ein Link ohne `einladung` startet die App gewöhnlich (`urlscheme.invitation_code` gibt `None`, `start.main`). Läuft sie schon, öffnet sie ihre Seite erneut.
- Neu gibt es den Link `bewerbungsbegleiter://oeffnen?browser=chrome` oder `?browser=edge`, dazu `&koppeln=1`, wenn die Erweiterung sich erst koppeln muss. Die App öffnet ihre Seite dann in diesem Browser statt im gewählten (G99). So landet die Seite dort, wo die Erweiterung sich koppeln kann.
- Das Popup zeigt «App öffnen», und erst der Klick öffnet den Link, mit `window.open` aus dem Popup. Der Browser fragt dann mit seinem eigenen Dialog, ob er die App öffnen darf, und bietet nur auf diesem Weg «Immer erlauben» an (Abschnitt «Ergebnis des Prototyps»).
- Danach probiert die Erweiterung die Ports bis zu 40 Sekunden lang, so lange wie heute `START_TIMEOUT`. Den Auftrag führt sie nicht von selbst weiter, denn das Popup ist dann zu; die Person klickt nochmals.
- Ist die Erweiterung schon gekoppelt, startet der Link die App ohne neue Seite, wie `--kein-browser` (`koppeln=1` fehlt dann). Die Erweiterung hält sie mit ihren Anfragen offen, die erste innerhalb der Minute aus `presence.py`.

Eine Suche hält die App wie heute offen, denn die Anfragen laufen über dieselbe Aktivität (`presence.py`, `SEARCH_START`).

## Übergang und Aufräumen

Die Erweiterung aus den Stores aktualisiert sich unabhängig von der App. Darum zwei Schritte:

1. **0.4.0:** Die App bietet die neuen Routen und meldet sich weiter als Host an, ausser im Store-Paket (wie `register_link` dort schon nichts schreibt, `start.py`, Zeile 201). Die Erweiterung 0.4.0 spricht zuerst über den Server und nur, wenn keine App antwortet, über Native Messaging. So geht neue Erweiterung mit alter App und alte Erweiterung mit neuer App.
2. **Sobald die Erweiterung in beiden Stores ausgerollt ist** (Andy gibt frei): Die App entfernt beim Start ihre Einträge, und die Erweiterung verliert `nativeMessaging` und den Rückweg. Die entpackte Erweiterung kommt mit der App (`desktop/extension.py`, `install`) und lädt sich selbst neu (`erweiterung/lib/reload.js`); für sie gibt es keinen Versatz.

**Was die App entfernt,** mit den Namen `bewerbungsbegleiter` und `bewerbungsassistent`:

- Windows: die Schlüssel unter den vier `WINDOWS_KEYS` (`native_messaging.py`, Zeile 32), `native-messaging-host.json` und `native-messaging-host.bat` im App-Ordner;
- macOS und Linux: die Manifeste in `_manifest_dirs`, dazu `native-messaging-host.sh` im App-Ordner.

`forget_old_host` (`native_messaging.py`, Zeilen 84–95) macht das heute für den alten Namen; es wird auf beide Namen und die Dateien erweitert. Fehlt etwas, ist das kein Fehler, nur eine Zeile im Protokoll. Der Installer entfernt die Schlüssel beim Deinstallieren weiterhin (`desktop/installer.iss`, Zeilen 68–76); diese Zeilen bleiben für alte Installationen.

## Linux: Snap und Flatpak

- **Native Messaging geht dort nicht.** Ein strikt eingeschränkter Snap darf kein beliebiges Programm des Rechners starten, also auch keinen Host; der Fehler ist seit Jahren offen (https://forum.snapcraft.io/t/native-messaging-support-in-strictly-confined-browser-snaps/26849, https://bugs.launchpad.net/ubuntu/+source/goopg/+bug/1741074). Chromium gibt es unter Ubuntu nur als Snap. `native_messaging._manifest_dirs` kennt ohnehin nur `~/.config/<Browser>` (Zeile 66).
- **Der lokale Server geht dort.** Die Schnittstelle `network` erlaubt einem Snap jede ausgehende Verbindung als Client und ist automatisch verbunden (https://snapcraft.io/docs/reference/interfaces/network-interface). Ein Flatpak mit `--share=network` hat Netzzugang (https://docs.flatpak.org/en/latest/sandbox-permissions.html); die Browser auf Flathub haben ihn. Keine der beiden Seiten nennt `127.0.0.1` ausdrücklich; der Prototyp lief nur unter macOS, unter Linux ist es ungeprüft.
- **«App öffnen»** braucht im Snap und im Flatpak den Weg nach aussen über `xdg-open` oder ein Portal. Ob der Link die App dort startet, ist ungeprüft. Antwortet nach 40 Sekunden keine App, sagt das Popup, wie man sie über ihr Programmsymbol öffnet.
- **Entpackte Erweiterung:** Der App-Ordner liegt unter `~/.config/bewerbungsbegleiter` (`desktop/settings.py`, `app_dir`). Ob ein Browser im Snap oder Flatpak dort einen Ordner laden darf, ist ungeprüft. Die Erweiterung aus dem Store braucht das nicht.

## Paket für den Microsoft Store

**Ergebnis: Ohne Native Messaging braucht das Paket `unvirtualizedResources` nicht mehr.** Der zweite Versuch brauchte beide Schalter allein für Schlüssel und Manifest des Hosts (`msix-versuch.md`, «Zweiter Versuch», Folgen 1). Die Variante `store` in `desktop/msix/manifest.py` (`STORE_VARIANT`, Zeile 29) wird zu `standard`: kein `rescap:Capability unvirtualizedResources`, keine `desktop6`-Schalter. `windows.protocol` und der App-Alias stehen schon im Template (`AppxManifest.xml`, Zeilen 33–41).

Was Windows mit eingeschalteter Virtualisierung tut (https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes):

- Neue Dateien und Ordner unter `AppData` landen in einer privaten Ablage des Pakets; die App sieht sie am gewohnten Ort.
- Bestehende Dateien unter `AppData` ändert sie an ihrem echten Ort.
- Schreiben unter HKCU geht in eine private Kopie.
- Beim Deinstallieren entfernt Windows das Paket und alles, was so umgeleitet wurde. Was die App an ihrem echten Ort geändert hat, nennt das Dokument dabei nicht; es bleibt, wie der zweite Versuch für die Schlüssel des Hosts zeigte (`msix-versuch.md`, Zeile Deinstallieren).

**App-Ordner.** `%APPDATA%\Bewerbungsbegleiter` liegt dann unter `LocalCache` des Pakets, wie im ersten Versuch (Prüfung 2). Die App selbst, ein zweiter Start und der MCP-Server über den Alias laufen im Paket und sehen ihn. Von aussen las ihn bisher nur der Host; den gibt es nicht mehr. Bleiben zwei Stellen:

- «Ordner zeigen» für die entpackte Erweiterung (`desktop/routes_setup.py`, Zeilen 109–119) gäbe dem Explorer einen Pfad, den es ausserhalb nicht gibt. Im Store-Paket fällt der Weg über die entpackte Erweiterung weg; die Einrichtung zeigt nur die Stores.
- Wer vorher mit Inno Setup installiert hatte, hat einen echten Ordner `%APPDATA%\Bewerbungsbegleiter`. Nach dem Dokument öffnet die App bestehende Dateien dort am echten Ort, neue Dateien landen privat. Der Ordner wäre dann gemischt. Das ist ungeprüft und gehört in den Versuch des Items unten.

**Claude Desktop.** Die App ändert `%APPDATA%\Claude\claude_desktop_config.json` (`desktop/claude_setup.py`, `desktop_config`). Besteht die Datei, ändert sie sie am echten Ort; das zeigte der erste Versuch (Prüfung 5). Fehlt der Ordner `Claude`, legt `_write` ihn an (Zeile 60), und er landet nach dem Dokument privat, wo Claude Desktop ihn nicht sieht. Vorschlag: Im Store-Paket trägt die App nur ein, wenn die Datei schon besteht, sonst bittet sie, Claude Desktop zuerst einmal zu starten. Der Eintrag bleibt nach dem Deinstallieren zurück und zeigt auf den Alias, den es dann nicht mehr gibt; Claude Desktop meldet den Server dann als nicht erreichbar. «Aus Claude Desktop entfernen» gibt es schon in den Einstellungen. Ungeprüft bleibt, ob Claude Desktop seine Einstellungen am selben Ort liest, wenn es selbst als MSIX installiert ist (`msix-versuch.md`, Folgen 4).

**Link.** `windows.protocol` trägt das Schema von aussen sichtbar ein, und der Link kam bei der laufenden App an (erster Versuch, Auswege). Die App schreibt im Paket keinen eigenen Eintrag (`start.py`, `register_link`). Windows entfernt ihn beim Deinstallieren (zweiter Versuch, Zeile Deinstallieren).

Nach dem Deinstallieren bleiben damit nur der Datenordner, den die Person gewählt hat, und, falls eingetragen, der Eintrag in Claude Desktop.

**Gebaut (#410):** `STORE_VARIANT` ist `standard`. Im Paket meldet `start.prepare_extension` keinen Host an und packt keine Erweiterung aus; die Einrichtung bekommt `{"paket": true}` und zeigt unter «Klappt es nicht?» Schritt 3 statt der Schritte mit dem Ordner (`einrichtung-logik.handWeg`). `claude_setup.enter_in_desktop(…, only_existing=True)` legt keine Datei an, `/api/claude/stand` meldet `desktop_fehlt`, und die Einstellungen zeigen Schritt 12 (`einstellungen-logik.desktopKnopf`). `msix-versuch.yml` mit der Variante `standard` ruft `desktop/msix/store_check.py` auf: Ein Ersatz für die Erweiterung öffnet den Link mit einem neuen Code, koppelt über den Server auf den festen Ports, lässt die Seite bestätigen und schickt eine Anfrage mit Siegel; nach dem Deinstallieren prüft es Schlüssel, App-Ordner, Paketdaten und Alias.

## Sichtbare Schritte

Verbindlicher Entscheid der UI/UX-Prüfung 23.11.2026. Wo «Sie» steht, gilt im Textsatz mit «du» die Du-Form.

1. **Einrichtung, Schritt «Browser-Erweiterung laden»:** Der Titel bleibt. Wie heute die Knöpfe zu den Stores; der Balken «Wartet auf die Erweiterung» wartet, bis die Erweiterung da und gekoppelt ist. Gelingt es, sagt der Status «Erweiterung verbunden.», danach geht es weiter. Der Hinweis «Zurück in diesem Tab geht es von selbst weiter.» bleibt.
2. **Einrichtung, keine Kopplung 15 Sekunden nach der ersten Anfrage der Erweiterung:**
   - im selben Browser: «Die Erweiterung ist da, aber noch nicht mit der App verbunden.» mit dem Knopf «Seite neu laden»;
   - Erweiterung und Seite in verschiedenen Browsern: «Die Erweiterung ist in Chrome, diese Seite aber in Edge. Verbunden wird sie, wenn die App in Chrome offen ist.» mit dem Hauptknopf «In Chrome weitermachen», der die Einrichtung dort öffnet;
   - ohne jede Anfrage: weiter warten, kein neuer Text.
3. **Einrichtung im Store-Paket, «Klappt es nicht?»:** «Die Erweiterung gibt es für Chrome und Edge. Haben Sie sie in einem anderen Browser hinzugefügt als diese Seite, öffnen Sie die App dort:» (du: «Hast du … öffne …»), dazu «In Chrome öffnen» und «In Edge öffnen», nur für installierte Browser. Ausserhalb des Store-Pakets bleiben die Schritte mit dem Ordner.
4. **Einstellungen, Browser und Erweiterung, Karte «Erweiterung»:** eine Zeile pro Kopplung, «Chrome · verbunden seit 23.11.2026», mit dem unauffälligen Knopf «Trennen»; zwei Profile ergeben zwei Zeilen. Wahlweise dahinter «· zuletzt heute» oder «· zuletzt am …». Ohne Kopplung: «Noch keine Erweiterung verbunden.»
5. **«Trennen»:** Rückfrage «Verbindung mit Chrome trennen? Die Erweiterung verbindet sich wieder, sobald Sie die App in Chrome öffnen. Ganz weg ist sie erst, wenn Sie sie in Chrome entfernen.» mit «Trennen» (normaler Stil, nicht rot) und «Abbrechen».
6. **Gleiche Karte, je installierter Browser ohne Kopplung:** der unauffällige Knopf «App in Edge öffnen» mit dem Hinweis «Ist die Erweiterung dort hinzugefügt, verbindet sie sich von selbst.»
7. **Popup, App läuft nicht:** Titel «Die App ist nicht geöffnet» (bisher «Die App läuft nicht»), Hauptknopf «App öffnen» (bisher «Nochmals verbinden»). «Suche starten», «Stelle prüfen» und «Stelle speichern» sind gesperrt, bis die App antwortet. Darunter «Chrome fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.», mit dem Namen des Browsers. Eine Zeile zu «Immer erlauben» gibt es nur, wenn der Prototyp diese Wahl zeigt, und dann mit den Worten des Browsers.
8. **Popup, App offen, Erweiterung nicht gekoppelt:** Titel «Noch nicht mit der App verbunden», Text «Die App ist offen, die Erweiterung aber noch nicht mit ihr verbunden.», Hauptknopf «Verbinden», dieselbe Zeile zum Dialog des Browsers.
9. **Nach dem Klick:** der Dialog des Browsers in seinem Wortlaut. Dann:
   - schon gekoppelt: «App öffnen» startet die App ohne neue Seite (wie `--kein-browser`), und die App bleibt offen, solange die Erweiterung arbeitet (`presence.py`). Das gilt nur, wenn der Prototyp zeigt, dass es geht; sonst öffnet die App ihre Seite;
   - Kopplung nötig: Die App öffnet ihre Seite in diesem Browser. Nach der Kopplung sagt sie «Die Erweiterung ist mit der App verbunden. Im Popup der Erweiterung geht es jetzt weiter.»
10. **Popup während des Wartens:** «Die App wird geöffnet …» mit einem Balken für «beschäftigt». Nach 40 Sekunden «Die App hat sich nicht gemeldet.» und je nach System:
    - Windows: «Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Startmenü.»
    - macOS: «Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Dock oder den Ordner Programme.»
    - Linux: «Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Anwendungsmenü.»
    «App öffnen» bleibt stehen.
11. **Fehler während eines Laufs:** `APP_MISSING` fällt weg. Sichtbar ist nur «Verbindung zur App unterbrochen.»; die Angabe des Browsers (etwa «Failed to fetch») geht ins Protokoll. Der Stand des Laufs sagt weiter «Die Suche wurde unterbrochen. Was schon gefunden war, ist da.»
12. **Store-Paket, Claude Desktop noch nicht eingerichtet:** «In Claude Desktop eintragen» bleibt sichtbar, aber gesperrt, mit «Claude Desktop ist auf diesem Computer noch nicht eingerichtet. Bitte Claude Desktop einmal öffnen und wieder schliessen; danach geht es hier.» Die Seite prüft das erneut, sobald sie den Fokus zurückbekommt.

**Seitenleiste:** Ein Chip zeigt den Stand der Erweiterung im Browser dieser Seite, gemeldet über `app-bridge.js`:

- gekoppelt: «Erweiterung verbunden»;
- da, aber nicht gekoppelt: «Erweiterung nicht verbunden» mit «Verbinden» (lädt die Seite neu);
- keine Erweiterung: wie heute, dazu «Einrichten».

**Muss:**

- Texte nur über `textContent`.
- Der Name des Browsers kommt aus der Kopplung oder dem User-Agent, nie aus einer Eingabe der Seite.
- Keine sichtbaren Zähler für die 15 oder 40 Sekunden.
- «Immer erlauben» nur, wenn der Prototyp es bestätigt.

**Anleitung und Webseite:**

- `docs/installation.md` ändert sich an diesen Stellen: der Schritt zur Erweiterung, die Karte in den Einstellungen, «Häufige Fehler» und der Satz zu Claude Desktop im Store-Paket.
- Bilder, die alte Texte zeigen, werden neu aufgenommen.
- Ein Begleit-Item auf dem Board der Webseite folgt nach den Items, die bauen.
- Die Datenschutzerklärung bleibt, ausser sie nennt Native Messaging.

Unsichtbar bleiben das Entfernen der alten Einträge und der Wechsel des Ports.

### Erste Kopplung ohne Native Messaging (#465)

Die Schritte folgen dem UI/UX-Entscheid vom 4.12.2026 (unten) und der Sicherheitsprüfung vom selben Tag. Sie gelten, wo die Erweiterung ohne Native Messaging koppelt: im Store-Paket und überall nach #412. Bis dahin bleibt es ausserhalb des Store-Pakets bei den Schritten 1–12.

13. **Popup, «App öffnen» oder «Verbinden» ohne Kopplung:** Knöpfe und Texte der Schritte 7–10 bleiben. Der Klick trägt jetzt den Code im Link, unter Linux nie (dort Schritt 14); sichtbar ändert sich nichts. Die App öffnet ihre Seite in diesem Browser, und diese sagt nach der Kopplung wie in Schritt 9 «Die Erweiterung ist mit der App verbunden. Im Popup der Erweiterung geht es jetzt weiter.»
14. **Popup, wann es den Code anbietet:**
    - App offen, nicht gekoppelt (Schritt 8), in dieser Reihenfolge: «Verbinden» als Hauptknopf, direkt darunter die Zeilen zur Abfrage des Browsers aus den Schritten 7 und 8, zuletzt der unauffällige Knopf «Mit Code verbinden».
    - Nach dem Klick auf «Verbinden» oder «App öffnen», wenn die App nach 40 Sekunden läuft, die Kopplung aber nicht geklappt hat: «Die Verbindung hat nicht geklappt.», Hauptknopf «Mit Code verbinden», «Verbinden» als zweiter Knopf.
    - Unter Linux (`chrome.runtime.getPlatformInfo`): Der Link trägt nie einen Code, und es gibt keine Antwort der App, die auf den Code umschaltet. Ist die App offen und nicht gekoppelt, zeigt das Popup gleich die Ansicht aus Schritt 15, darüber «Unter Linux verbindet sich die Erweiterung mit einem Code aus der App.» Läuft die App noch nicht, öffnet «App öffnen» sie wie in Schritt 7, und sobald sie antwortet, folgt dieselbe Ansicht.
    - App nicht offen, auch nach 40 Sekunden nicht: kein Angebot, denn ohne laufende App hilft kein Code. Es bleibt Schritt 10.
15. **Popup, Ansicht «Mit Code verbinden»:** Titel «Mit Code verbinden». Text «Den Code zeigt die App unter Einstellungen, «Browser und Erweiterung», mit «Code zum Verbinden anzeigen».» Ein Feld mit der Beschriftung «Code aus der App», ohne Platzhalter. Hauptknopf «Verbinden», daneben «Abbrechen».
    - Das Feld: Festbreitenschrift, breit genug für 11 Zeichen, `autocomplete="off" autocapitalize="characters" spellcheck="false"`. Buchstaben erscheinen gross, Enter schickt ab, Einfügen geht, der Bindestrich ist freiwillig.
    - Während der Prüfung: «Code wird geprüft …» mit dem Balken für «beschäftigt».
    - Falsche Länge: «Der Code hat 10 Zeichen, hier sind es {anzahl}.» Zeichen, die nie vorkommen: «0, 1, I, L und O kommen im Code nicht vor. Bitte nochmals vergleichen.» Der Fokus bleibt im Feld, die Eingabe bleibt stehen.
    - Kein Port beweist den Code: «Dieser Code passt nicht. Bitte mit dem Code in der App vergleichen oder dort einen neuen anzeigen lassen.»
    - Die App lehnt ab, weil der Code verbraucht oder abgelaufen ist: «Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen.»
    - Erfolg: Der Kopf sagt «verbunden», darunter «Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst.» Danach zeigt das Popup wieder seine gewohnte Ansicht.
    - Der Code steht nirgends ausser im Feld und verschwindet mit dem Popup.
    - Wiederöffnen: War «Mit Code verbinden» in den letzten 10 Minuten offen und ist nichts gekoppelt, öffnet das Popup gleich diese Ansicht, das Feld leer und im Fokus. So geht nichts verloren, wenn sich das Popup schliesst, weil die Person zur App wechselt, um den Code zu lesen. «Abbrechen» beendet das.
16. **Einstellungen, Karte «Browser-Erweiterung»:** unter den Zeilen der Kopplungen der unauffällige Knopf «Code zum Verbinden anzeigen». Der Klick zeigt den Code, etwa «ACD4F-7KMXQ», und scrollt ihn ins Bild. Screenreader lesen den Code Zeichen für Zeichen.
    - Der Code: Festbreitenschrift, 28–32 px, mit etwas Zeichenabstand, in einer schlichten Box, links in der Karte, zwei Gruppen zu fünf Zeichen. Kein Countdown.
    - Daneben der unauffällige Knopf «Kopieren»; nach dem Kopieren sagt er «Kopiert.». Die Sicherheitsprüfung hat gegen die Zwischenablage nichts eingewandt.
    - Darunter «Öffnen Sie das Popup der Erweiterung (ihr Symbol oben rechts im Browser), wählen Sie «Mit Code verbinden» und tippen Sie diesen Code ein. Er gilt 10 Minuten und nur einmal.» und der Knopf «Neuer Code».
    - Den Bereich nennt der Text im Popup «Browser und Erweiterung»; gemeint ist diese Karte. Heisst die Karte bis zum Bau anders, folgen ihr die Texte aus Schritt 15.
    - Verbindet sich eine Erweiterung mit dem Code: «Die Erweiterung in Chrome ist verbunden.» an der Stelle des Codes, die neue Zeile der Kopplung erscheint wie in Schritt 4.
    - Nach 10 Minuten: «Der Code ist abgelaufen.» an der Stelle des Codes, wieder mit «Code zum Verbinden anzeigen».
17. **Einrichtung, Schritt «Browser-Erweiterung laden»:**
    - Schritt 2 im selben Browser: «Die Erweiterung ist da, aber noch nicht mit der App verbunden. Klicken Sie im Popup der Erweiterung auf «Verbinden».» statt «Seite neu laden», denn ohne Native Messaging koppelt das Neuladen nicht. Darunter «Code zum Verbinden anzeigen» wie in Schritt 16.
    - «Klappt es nicht?» (Schritt 3) bekommt am Ende «Oder mit einem Code verbinden:» und denselben Knopf.
18. **Code doppelt verwendet:** In der Box des Codes, auf jeder offenen Seite mit dieser Box: «Dieser Code wurde zweimal verwendet. Zur Sicherheit gilt keine Verbindung damit. Bitte den neuen Code eintippen. Haben Sie ihn in zwei Browsern eingetippt, verbinden Sie jeden mit einem eigenen Code.» und gleich ein neuer Code. Im Popup der abgelehnten Erweiterung steht der Text aus Schritt 15 zum Code, der nicht mehr gilt; ebenso, wenn nach dem Abschluss eines getippten Codes das erste hallo scheitert.
19. **Popup, die Kopplung über den Link ist nicht sicher:**
    - Code im Link, wenn mehr als ein Port den Code beweist oder nach dem Abschluss das erste hallo scheitert: «Ein anderes Programm auf diesem Computer antwortet wie die App. Zur Sicherheit verbindet sich die Erweiterung darum nicht über den Link. Bitte mit einem Code aus der App verbinden.» und gleich die Ansicht aus Schritt 15.
    - Getippter Code mit mehr als einem Beweis: der Text aus Schritt 15 zum Code, der nicht mehr gilt.
20. **Popup, die App lehnt den Schlüssel ab** (der Satz aus dem Entscheid zu #406, jetzt mit Abhilfe): «Die App lässt die Erweiterung nicht mehr zu. Mit «Verbinden» verbindet sie sich neu.» und gleich der Knopf «Verbinden». Unter Linux führt er zur Ansicht aus Schritt 15.

**Texte.** Wo «Sie» steht, gilt im Textsatz mit «du» die Du-Form. Das Popup spricht niemanden an, wie die Schritte 7–11. Im Französischen steht vor «:», «?» und innerhalb von «» ein geschütztes Leerzeichen wie im Katalog; hier fehlt es, damit keine Datei das Zeichen roh enthält.

| Schritt | Deutsch | Français | English |
| --- | --- | --- | --- |
| 14, 15 Knopf | Mit Code verbinden | Connecter avec un code | Connect with a code |
| 14 | Die Verbindung hat nicht geklappt. | La connexion n'a pas abouti. | The connection did not work. |
| 14 Linux | Unter Linux verbindet sich die Erweiterung mit einem Code aus der App. | Sous Linux, l'extension se connecte avec un code de l'app. | On Linux, the extension connects with a code from the app. |
| 15 | Den Code zeigt die App unter Einstellungen, «Browser und Erweiterung», mit «Code zum Verbinden anzeigen». | L'app affiche le code dans Paramètres, «Navigateur et extension», avec «Afficher un code de connexion». | The app shows the code under Settings, “Browser and extension”, with “Show a connection code”. |
| 15 Feld | Code aus der App | Code de l'app | Code from the app |
| 15 Knöpfe | Verbinden · Abbrechen | Connecter · Annuler | Connect · Cancel |
| 15 | Code wird geprüft … | Vérification du code… | Checking the code… |
| 15 | Der Code hat 10 Zeichen, hier sind es {anzahl}. | Le code compte 10 caractères, ici il y en a {anzahl}. | The code has 10 characters; this has {anzahl}. |
| 15 | 0, 1, I, L und O kommen im Code nicht vor. Bitte nochmals vergleichen. | 0, 1, I, L et O ne figurent pas dans le code. Merci de comparer à nouveau. | The code never contains 0, 1, I, L or O. Please compare it again. |
| 15 | Dieser Code passt nicht. Bitte mit dem Code in der App vergleichen oder dort einen neuen anzeigen lassen. | Ce code ne correspond pas. Merci de le comparer avec celui de l'app ou d'en afficher un nouveau. | This code does not match. Please compare it with the one in the app, or show a new one there. |
| 15, 18, 19 | Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen. | Ce code n'est plus valable. Merci d'en afficher un nouveau dans l'app et de le saisir. | This code no longer works. Please show a new one in the app and type it in. |
| 15 | Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst. | Connectée. Désormais, l'extension se connecte toute seule. | Connected. From now on, the extension connects by itself. |
| 16, 17 Knopf | Code zum Verbinden anzeigen | Afficher un code de connexion | Show a connection code |
| 16 Sie | Öffnen Sie das Popup der Erweiterung (ihr Symbol oben rechts im Browser), wählen Sie «Mit Code verbinden» und tippen Sie diesen Code ein. Er gilt 10 Minuten und nur einmal. | Ouvrez le popup de l'extension (son icône en haut à droite du navigateur), choisissez «Connecter avec un code» et saisissez ce code. Il est valable 10 minutes, une seule fois. | Open the extension's popup (its icon at the top right of the browser), choose “Connect with a code” and type in this code. It works once, for 10 minutes. |
| 16 du | Öffne das Popup der Erweiterung (ihr Symbol oben rechts im Browser), wähle «Mit Code verbinden» und tippe diesen Code ein. Er gilt 10 Minuten und nur einmal. | Ouvre le popup de l'extension (son icône en haut à droite du navigateur), choisis «Connecter avec un code» et saisis ce code. Il est valable 10 minutes, une seule fois. | wie Sie |
| 16 Knopf | Kopieren | Copier | Copy |
| 16 | Kopiert. | Copié. | Copied. |
| 16 Knopf | Neuer Code | Nouveau code | New code |
| 16 | Die Erweiterung in {browser} ist verbunden. | L'extension dans {browser} est connectée. | The extension in {browser} is connected. |
| 16 | Der Code ist abgelaufen. | Le code a expiré. | The code has expired. |
| 17 Sie | Die Erweiterung ist da, aber noch nicht mit der App verbunden. Klicken Sie im Popup der Erweiterung auf «Verbinden». | L'extension est là, mais pas encore connectée à l'app. Dans le popup de l'extension, cliquez sur «Connecter». | The extension is there, but not yet connected to the app. In the extension's popup, click “Connect”. |
| 17 du | … Klicke im Popup der Erweiterung auf «Verbinden». | … Dans le popup de l'extension, clique sur «Connecter». | wie Sie |
| 17 | Oder mit einem Code verbinden: | Ou connecter avec un code : | Or connect with a code: |
| 18 | Dieser Code wurde zweimal verwendet. Zur Sicherheit gilt keine Verbindung damit. Bitte den neuen Code eintippen. | Ce code a été utilisé deux fois. Par sécurité, aucune connexion faite avec lui n'est valable. Merci de saisir le nouveau code. | This code was used twice. To be safe, no connection made with it counts. Please type in the new code. |
| 18 Sie | Haben Sie ihn in zwei Browsern eingetippt, verbinden Sie jeden mit einem eigenen Code. | Si vous l'avez saisi dans deux navigateurs, connectez chacun avec son propre code. | If you typed it in two browsers, connect each with its own code. |
| 18 du | Hast du ihn in zwei Browsern eingetippt, verbinde jeden mit einem eigenen Code. | Si tu l'as saisi dans deux navigateurs, connecte chacun avec son propre code. | wie Sie |
| 19 | Ein anderes Programm auf diesem Computer antwortet wie die App. Zur Sicherheit verbindet sich die Erweiterung darum nicht über den Link. Bitte mit einem Code aus der App verbinden. | Un autre programme sur cet ordinateur répond comme l'app. Par sécurité, l'extension ne se connecte donc pas par le lien. Merci de la connecter avec un code de l'app. | Another program on this computer answers like the app. To be safe, the extension does not connect through the link. Please connect with a code from the app. |
| 20 | Die App lässt die Erweiterung nicht mehr zu. Mit «Verbinden» verbindet sie sich neu. | L'app n'accepte plus l'extension. Avec «Connecter», elle se reconnecte. | The app no longer accepts the extension. “Connect” connects it again. |
| 20 Titel | Nicht mehr mit der App verbunden | Plus connectée à l'app | No longer connected to the app |

**Muss:**

- Der Code nur über `textContent`, nie in einer Adresse, einem Titel, einer Meldung des Browsers oder im Protokoll. «Kopieren» legt ihn nur auf Klick in die Zwischenablage.
- Den geschützten Bindestrich im gezeigten Code baut das Skript mit `String.fromCharCode`; das Feld nimmt ihn wie jeden Bindestrich an, und «Kopieren» kopiert den Code ohne Bindestrich.
- Keine sichtbaren Zähler für die 10 Minuten.

**UI/UX-Entscheid (4.12.2026):**

- Der Ablauf ist freigegeben, mit den Änderungen, die oben schon stehen: die Reihenfolge im Popup und der neue Text nach 40 Sekunden (Schritt 14), das Wiederöffnen, das Feld und die getrennten Fehlertexte (Schritt 15), die Darstellung des Codes mit «Kopieren» und die neue Anleitung (Schritt 16), der zweite Satz in Schritt 18 und die neuen Texte der Schritte 19 und 20.
- Die Schritte 13 und 17 und die Linux-Zeile in Schritt 14 bleiben, wie sie entworfen waren. Die Linux-Zeile sagt nach der Sicherheitsprüfung «Unter Linux …» statt «Auf diesem Computer …», denn unter Linux gibt es den Code im Link nie; Ort und Rolle der Zeile bleiben.
- Alle anderen Textzeilen bleiben. Im Französischen bekommen alle «» und «:» im Katalog das geschützte Leerzeichen.
- Anleitung: Item 10 nimmt in `docs/installation.md` auch den Weg mit Code auf, in «Klappt es nicht?» und bei der Karte in den Einstellungen («Code zum Verbinden anzeigen», «Kopieren», «Neuer Code»). «Häufige Fehler» bekommt Einträge zu «Die Verbindung hat nicht geklappt.», «Dieser Code passt nicht.», «Dieser Code gilt nicht mehr.» und zum Text aus Schritt 19. Neue Bilder zeigen die Code-Ansicht im Popup und die Karte mit einem erfundenen Code.
- Webseite: Das Begleit-Item wartet auf Item 10.
- Datenschutzerklärung: keine Änderung.

**UI/UX-Entscheid zum Bau von #469 (4.12.2026):** Schritt 20 bekommt den Titel «Nicht mehr mit der App verbunden» (Zeile «20 Titel» oben); Schritt 19 behält «Noch nicht mit der App verbunden». «Mit Code verbinden» bleibt verborgen, bis #471 die Ansicht aus Schritt 15 baut; #469 wird nur zusammen mit #471 ausgeliefert, ohne Zwischentexte.

**UI/UX-Entscheid zu #471 (4.12.2026):** Nach einer Kopplung mit dem Code hören die offenen Seiten der App «verbindung», damit der Chip sofort schaltet. «Mit Code verbinden» steht so weit unter den Zeilen wie diese unter dem Knopf; nach 40 Sekunden ist es der Hauptknopf und «Verbinden» der zweite. Schritt 19 und Linux führen gleich zur Ansicht aus Schritt 15. Nach dem Bau dazu: Schritt 19 nach «Abbrechen» wie nach 40 Sekunden; unter Linux keine Zeilen zur Abfrage des Browsers und unter der Linux-Zeile kein «Abbrechen»; die Eingabe markiert nach einem Code, der nicht mehr gilt; `aria-invalid` am Feld, solange eine Meldung steht.

## Ergebnis des Prototyps (#404)

Getestet am 2.12.2026 auf macOS mit Chrome 156 und Edge 158, je der stabilen Version, und einer Person, die jede Abfrage des Browsers mitlas. Der Aufbau liegt in `docs/design/prototyp-lokal/`:
- `erweiterung/` ist eine entpackte Test-Erweiterung mit Host-Berechtigung für `http://127.0.0.1/*`.
- `log_server.py` antwortet wie der Server der App, ohne CORS und ohne `do_OPTIONS`, und schreibt jede Anfrage mit allen Kopfzeilen auf.
- `build_handler.sh` baut ein Test-Programm für den eigenen Link `bewerbungsbegleiter-test://`, damit der echte Link der App unberührt bleibt.

**Anfragen des Service Worker an `127.0.0.1`:**
- Drei Arten wurden geprüft: GET ohne Kopfzeile, GET mit `X-Erweiterung` und POST mit JSON und `X-Erweiterung`. Sie kamen in beiden Browsern an, mit Status 200.
- Es gab keine Vorabanfrage: Im Protokoll steht kein `OPTIONS`. Eine Abfrage von Local Network Access kam in keinem der beiden Browser.
- Origin: Die GET-Anfragen tragen keinen `Origin`. Der POST trägt `chrome-extension://<ID der Erweiterung>`, auch in Edge. `Sec-Fetch-Site` ist `none`.
- Eine Mindestversion über 116 braucht es für diesen Weg nach dem Test nicht; geprüft sind aber nur die beiden aktuellen Versionen.
- **Cookies:** Chrome schickt alle Cookies mit, die es für `127.0.0.1` kennt, auch das Sitzungs-Cookie der App. Die Erweiterung setzt darum `credentials: "omit"`. Der Server nimmt für die Routen der Erweiterung nur `X-Erweiterung` als Beweis, nie ein Cookie (Item 3).
- **Weckruf:** `chrome.alarms` weckt den ruhenden Service Worker jede Minute. In Chrome begannen 11 von 18 Runden mit einem frisch gestarteten Worker, in Edge die eine. Die Anfragen kamen jedes Mal an.

**«App öffnen» über den Link:**

| Weg | Abfrage des Browsers | «Immer erlauben» |
| --- | --- | --- |
| Neuer Tab (`chrome.tabs.create`) | jedes Mal: «Bewerbungsbegleiter Test 404 öffnen? Eine Website möchte diese Anwendung öffnen.» | nicht angeboten |
| `window.open` aus dem Popup | «Bewerbungsbegleiter Test 404 öffnen? chrome-extension://<ID> möchte diese Anwendung öffnen.» | angeboten: «chrome-extension://<ID> immer erlauben, Links dieses Typs in der zugehörigen App zu öffnen»; danach keine Abfrage mehr über diesen Weg, über einen neuen Tab weiterhin |

Die Knöpfe heissen «Abbrechen» und «<Name des Programms> öffnen». Edge verhielt sich bei beiden Wegen gleich; seinen Wortlaut haben wir nicht eigens festgehalten.

- **Starten ohne Seite:** Lief das Test-Programm nicht, startete der erste Link es (Zähler 1), ohne dass eine Seite aufging. Jeder weitere Link erreichte dasselbe laufende Programm (Zähler 2 bis 6 in Chrome, 2 bis 5 in Edge), ohne zweiten Start.
- **Offen bleiben:** Ob die App nach dem Start offen bleibt, entscheidet sie selbst (`presence.py`). Ohne Seite beendet sie sich eine Minute nach dem Start, ausser eine Suche hält sie (`SEARCH_START`, bis 15 Minuten nach der letzten Anfrage). Die Erweiterung muss darum innerhalb dieser Minute ihre erste Anfrage der Suche schicken. Der Test zeigt, dass sie das kann, auch nach dem Weckruf eines ruhenden Worker. Für Item 6 gilt also: Der Link startet ohne neue Seite, und die Erweiterung hält die App mit ihren Anfragen offen.
- **Lehren für Item 6:**
  - «App öffnen» öffnet den Link mit `window.open` aus dem Popup, nicht über einen neuen Tab. Nur so bietet der Browser «Immer erlauben» an. Ob dabei ein leerer Tab zurückbleibt, prüft Item 6.
  - Die Abfrage nennt die Erweiterung mit ihrer rohen Adresse `chrome-extension://…`. Die Zeile im Popup erklärt das, nach dem Entscheid der UI/UX-Prüfung.
- **Der Test-Handler muss in einem Programme-Ordner liegen.** Lag er in einem temporären Ordner, meldete macOS ihn zwar an, öffnete Links aber nie damit, und der Browser liess den Tab ohne Abfrage stehen. Für die App gilt das nicht, sie liegt unter `/Applications`.
- **Nicht geprüft:** Firefox und Brave; Windows und Linux, wo Item 7 und 8 den Link prüfen.

## Offen und ungeprüft

- Ob der Link aus Snap und Flatpak die App startet.
- Ob Snap und Flatpak `127.0.0.1` des Rechners erreichen.
- Wie sich ein bestehender App-Ordner von Inno Setup unter dem Store-Paket verhält, und wohin der Eintrag für Claude Desktop ohne Ordner `Claude` geht.
- Ob L unter macOS und Windows wirklich in keiner Befehlszeile steht, die ein anderes Konto mit `ps` oder dem Task-Manager sieht (Item 11).
- Ob der Browser den Link mit dem Code im Verlauf, in einem leeren Tab oder über Chrome Sync stehen lässt (Item 12).
- Ob `window.open` aus dem Popup den Link in Firefox öffnet (G136).

## Entwurf der Spec-Zeilen

Nur Text, für Andy. Nicht angelegt.

- **E1** Die Erweiterung spricht mit der App über deren lokalen Server auf 127.0.0.1, nicht über Native Messaging.
- **E2** Die Erweiterung verbindet sich mit der App von selbst, sobald eine Seite der App im selben Browser offen ist; die Person tippt keinen Code. Unter Einstellungen, «Browser und Erweiterung», sieht sie die verbundenen Browser und kann jeden trennen. Die Seitenleiste zeigt, ob die Erweiterung in diesem Browser verbunden ist.
- **E3** Die App nimmt Anfragen nur von einer verbundenen Erweiterung mit einer der eigenen IDs an und nur für die Aufgaben, die die Erweiterung braucht. Die Erweiterung schickt einer App Daten erst, wenn diese bewiesen hat, dass sie die verbundene ist.
- **E4** Läuft die App nicht, zeigt das Popup das und bietet «App öffnen»; die App startet nur nach diesem Klick. Ist die Erweiterung schon verbunden, startet die App ohne neue Seite, sofern der Prototyp das trägt; sonst öffnet sie sich in diesem Browser. Meldet sich die App nicht, sagt das Popup, wie man sie auf diesem System selbst öffnet.
- **E5** Sobald die Erweiterung in beiden Stores ohne Native Messaging auskommt, entfernt die App beim Start ihre Einträge für Native Messaging in allen Browsern.
- **E6** Unter Linux funktioniert die Erweiterung auch in Chromium als Snap und in Browsern als Flatpak.
- **E7** Das Paket für den Microsoft Store braucht keine eingeschränkte Fähigkeit. Nach dem Deinstallieren bleiben nur der Datenordner und, falls eingetragen, der Eintrag in Claude Desktop.

## Items für 0.4

Alle in der Lane `app`. Was die Anleitung oder die Webseite zeigt (Schritte 1–12), bekommt ein Begleit-Item auf dem Board von `minigraphx/bewerbungsbegleiter-webseite` (Item 10). Was an KI, Vermittlung und Update-Server geht, ändert sich nicht; die Datenschutzerklärung bleibt, ausser sie nennt Native Messaging.

**Folgen von #465 für die Items oben:**

- **Item 7, Store-Paket (#410):** Im Paket gibt es kein Native Messaging. Eine neue Erweiterung koppelt sich dort nur über die Items 11–14; #410 wartet darum auch auf sie.
- **Item 9, alte Einträge entfernen (#412):** Danach koppelt sich jede Erweiterung zum ersten Mal in einem Browser über den Link oder den getippten Code. Die Kopplung allein über die Seite hat dann keinen Anker mehr. #412 entfernt sie: `kopplung` ohne vorherigen Abschluss, den Zweig `pair` in `greet` und «Seite neu laden» in Schritt 2. `kopplung/bestaetigen` bleibt für die Bestätigung einer Kopplung über den Link.

| # | Item | Kriterium in einem Satz | Hängt ab von |
| --- | --- | --- | --- |
| 1 | Prototyp: Service Worker an 127.0.0.1 | Ein Test lädt die entpackte Erweiterung in Chrome und Edge (stabil) und hält fest, dass eine Anfrage des Service Worker mit `X-Erweiterung` an `127.0.0.1` ohne Vorabanfrage und ohne Abfrage ankommt und welchen `Origin` sie trägt, ob «App öffnen» eine schon gekoppelte App ohne neue Seite starten und offen halten kann und ob der Browser beim Link «Immer erlauben» anbietet; die Ergebnisse stehen in diesem Dokument. | Freigabe E1 |
| 2 | Feste Ports | Die App lauscht auf dem ersten freien Port der festen Folge und sonst auf einem freien; ein Test besetzt die ersten Ports und sieht die App auf dem nächsten. | 1 |
| 3 | Kopplung und Zugang im Server | `hallo`, `kopplung` und `kopplung/bestaetigen` arbeiten wie beschrieben, `X-Erweiterung` erreicht genau die Routen aus `ALLOWED`, ein falscher Origin oder ein falsches Geheimnis ergibt 403, und `einstieg` trägt nur einen einmaligen Code. | 1 |
| 4 | Erweiterung über den Server | Die Erweiterung findet die App über die Ports, prüft den Beweis, schickt dem falschen Server nichts und fällt auf Native Messaging zurück, wenn keine App antwortet; `node --test` deckt jeden Fall ab. | 2, 3 |
| 5 | Kopplung auf den Seiten | Einrichtung, Einstellungen und Seitenleiste zeigen die Schritte 1, 2 und 4–6 und den Chip nach dem Entscheid der UI/UX-Prüfung, auch für Erweiterung und Seite in verschiedenen Browsern, und eine Seite der App koppelt eine neue Erweiterung ohne Klick. | 3, 4 |
| 6 | «App öffnen» | Der Link `bewerbungsbegleiter://oeffnen?browser=…` startet eine gekoppelte App nach dem Ergebnis von Item 1 ohne neue Seite und öffnet sonst die App in diesem Browser, und das Popup zeigt die Schritte 7–11 mit den Knöpfen «Suche starten», «Stelle prüfen» und «Stelle speichern». | 1, 4 |
| 7 | Store-Paket ohne Fähigkeit | `manifest.py` baut `store` wie `standard`, die App meldet sich im Paket nicht als Host an, zeigt die Schritte 3 und 12, trägt Claude Desktop nur bei bestehender Datei ein, und `msix-versuch.yml` zeigt mit der Variante `standard` die Erweiterung über den Server, den Link und das Deinstallieren ohne Rest. | 3, 4 |
| 8 | Linux mit Snap und Flatpak | Auf einem Linux-Rechner (Andy, Hold) erreicht die Erweiterung aus dem Store die App aus Chromium als Snap und aus einem Browser als Flatpak; das Ergebnis steht in diesem Dokument. | 4 |
| 9 | Alte Einträge entfernen | Beim Start entfernt die App Schlüssel, Manifeste und Startskripte beider Namen, die Erweiterung verliert `nativeMessaging` und den Rückweg; erst nach Andys Freigabe, wenn Erweiterung 0.4 in beiden Stores steht. | 4, Hold |
| 10 | Anleitung, Bilder und Webseite | `docs/installation.md` (Schritt zur Erweiterung, Karte in den Einstellungen, «Häufige Fehler», Satz zu Claude Desktop im Store-Paket), `erweiterung/README.md` und `desktop/README.md` beschreiben den neuen Weg, die Bilder mit alten Texten in `docs/bilder/` sind neu aufgenommen, und das Begleit-Item auf dem Board der Webseite wartet mit `--after` auf dieses Item. | 5, 6, 7, 11–14 |
| 11 | Code im Link: App | `urlscheme` liest `koppeln=<Code>`, ein zweiter Start reicht ihn über `POST /api/app/kopplungslink` weiter, die App hält höchstens drei Codes je 120 Sekunden und nur einmal, `erstkopplung` und `erstkopplung/abschluss` arbeiten mit `weg: link` wie unter «Erste Kopplung ohne Native Messaging» beschrieben, samt doppeltem Gebrauch und Bestätigung durch die Seite; unter macOS nimmt die laufende App das Apple Event selbst entgegen, ohne neuen Start, ohne `open --args` und ohne die Umwandlung in Argumente, und mit einem zweiten Konto ist unter macOS und Windows geprüft, dass L in keiner Befehlszeile (`ps`) steht; ein Test zeigt, dass eine vorläufige Kopplung von `hallo` nur den Beweis bekommt, kein `einstieg`, und dass `authorized()` für sie keinen Aufrufer ergibt; `kopplung/bestaetigen` schaltet bei einer Kopplung über den Link nur den Zustand um, ohne neue `bestaetigung` und ohne neuen Schlüssel; eine Wiederholung derselben Kennung vergleicht den abgeleiteten Schlüssel mit `compare_digest` und zählt sonst als doppelter Gebrauch; ein Test fängt das Protokoll einer ganzen Kopplung und findet darin keinen Code. | #466, #467 |
| 12 | Code im Link: Erweiterung | Das Popup legt den Code im Klick in den Link, nie unter Linux (`chrome.runtime.getPlatformInfo`; dort Schritt 14), und hält L in `chrome.storage.session` mit dessen voreingestellter Zugriffsstufe; der Service Worker prüft den Beweis aller Ports samt der Ports offener Seiten, schickt das Geheimnis nur dem bewiesenen, fragt danach weiter, bis auf diesem Origin die Seite der App erscheint, und bricht bei jedem zweiten Beweis ab (Schritt 19); `call()` setzt `redirect: 'error'`; nach jedem gescheiterten Abschluss oder Siegel ist das Geheimnis neu, und scheitert nach dem Abschluss das erste hallo, zeigt das Popup Schritt 19; die Seite bestätigt die Kennung; `node --test` deckt einen fremden Server ab, der die Frage an die App weiterreicht, und einen, der vor der App antwortet; festgehalten ist, ob der Link im Verlauf, in einem Tab oder über Chrome Sync bleibt (harmlos, weil L verbraucht und abgelaufen ist) (Schritte 13, 14, 19, 20). | 11, #467 |
| 13 | Getippter Code: App | `POST /api/erweiterung/code` gibt mit dem Token einen Code aus 10 der 27 Zeichen, die App behält nur K aus PBKDF2 (600 000 Runden, Salz pro Code) im Speicher, `erstkopplung` mit `weg: code` gilt 10 Minuten und einmal, doppelter Gebrauch löscht die Kopplung und zeigt einen neuen Code; Einstellungen und Einrichtung zeigen die Schritte 16–18 in drei Sprachen, mit «Kopieren», das den Code ohne Bindestrich kopiert; Prüfwerte für PBKDF2 und HMAC stehen in einer gemeinsamen Datei, die Python und JavaScript gleich rechnen. | 11 |
| 14 | Getippter Code: Erweiterung | Das Popup bietet «Mit Code verbinden» nach Schritt 14 an, öffnet die Ansicht nach Schritt 15 wieder, wenn sie in den letzten 10 Minuten offen war, nimmt die Eingabe nach den Regeln oben an, leitet K mit WebCrypto ab, rechnet pro Runde höchstens zwei Salze, prüft Beweis und Siegel, erneuert das Geheimnis nach jedem Fehlschlag, zeigt nach einem scheiternden ersten hallo Schritt 18 und zeigt Schritt 15 in drei Sprachen; `node --test` rechnet die gemeinsamen Prüfwerte und deckt falsche Länge, falsche Zeichen, keinen Beweis, zwei Beweise, mehr als zwei Salze und einen verbrauchten Code ab. | 12, 13, #467 |
