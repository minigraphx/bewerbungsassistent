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
| Ein anderes Konto auf demselben Rechner | Den Port erreichen, aber `instanz.json` nicht lesen (`server.py`, Docstring; `instance.py`, `write`). | Es kann jeden Origin setzen, aber keine Kopplung bestätigen, denn dafür braucht es die Sitzung der Person. Besetzt es einen festen Port, weicht die App auf den nächsten aus, und die Erweiterung schickt ihm nichts, weil es den Beweis nicht liefert. |
| Ein Prozess derselben Person | Alles: Er liest `instanz.json`, den App-Ordner und den Datenordner. | Bleibt so. Er liest dann auch die Datei mit den Geheimnissen der Erweiterungen. Native Messaging schützt davor heute ebenso wenig. |

### Kopplung

1. Der Service Worker erzeugt eine Kennung und ein Geheimnis (32 Zufallsbytes, `crypto.getRandomValues`) und legt beide in `chrome.storage.local` ab. Dieser Speicher gehört nur dieser Erweiterung in diesem Profil und wird nicht synchronisiert.
2. Er schickt `POST /api/erweiterung/kopplung` mit Kennung, Geheimnis und Browser (Chrome oder Edge). Die App nimmt das nur mit dem Origin einer ID aus `EXTENSION_IDS` an und hält es als offen, höchstens fünf Anfragen und zwei Minuten lang.
3. `app-bridge.js` gibt der Seite der App nur die Kennung weiter. Die Seite schickt mit ihrem Token `POST /api/erweiterung/kopplung/bestaetigen` mit dieser Kennung. Erst dann gilt die Kopplung.
4. Die App speichert Kennung, Geheimnis, Browser und Datum in `erweiterungen.json` im App-Ordner, Modus 0600 wie `instanz.json`. Die Kopplung überdauert Neustarts von App und Browser.

Das Geheimnis geht nie durch die Seite. Bestätigt wird nur die Kennung, die die echte Erweiterung über ihr Inhaltsskript meldet; eine offene Anfrage eines anderen Kontos bestätigt niemand. Die Person sieht davon nichts, ausser der Zeile «verbunden» (Abschnitt «Sichtbare Schritte»).

#### Erste Kopplung ohne Native Messaging (#465, G137)

**Die Lücke.** Die Kopplung oben braucht eine Seite der App, der die Erweiterung vertraut. `senderKind` (`erweiterung/lib/senders.js`) vertraut einer Seite auf `127.0.0.1` aber nur, wenn ihr Server mit dem Schlüssel bewiesen hat, dass er die App ist, oder wenn Native Messaging den Port meldet. Vor der ersten Kopplung gibt es keinen Schlüssel. Ohne Native Messaging, also im Store-Paket (#410) und überall nach #412, kann sich eine neue Erweiterung so nie koppeln.

Andy hat am 3.12.2026 zwei Wege entschieden: Der Normalfall ist ein Zufallscode im Link von «App öffnen» und «Verbinden», den nur die eingetragene App erhält. Klappt das nicht, zeigt die App einen Code, den die Person im Popup eintippt. Danach gilt G128: Jede weitere Verbindung in diesem Browser kommt ohne Code aus. Auch nach «Trennen» oder wenn `erweiterungen.json` verloren ist, koppelt sich die Erweiterung neu auf einem dieser Wege.

**Gemeinsam für beide Wege**

- **Zwei Routen** für beide Wege, mit `weg` = `link` oder `code`. K ist der Schlüssel des Codes (unten je Weg), `<port>` der Port, auf dem der Server selbst lauscht, nie der aus dem Header `Host`.
  1. `POST /api/erweiterung/erstkopplung` mit `{weg, kennung, zufall, browser}`, beim Link dazu `codekennung`. Die App beweist, dass sie den Code kennt: `beweis` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-app:<port>:<zufall>:<kennung>`), hex. Das Geheimnis schickt die Erweiterung hier noch nicht.
  2. `POST /api/erweiterung/erstkopplung/abschluss` mit `{weg, kennung, geheimnis, browser, nachweis}`, beim Link dazu `codekennung`. Die Erweiterung schickt das nur an den Port, der Schritt 1 bestanden hat. `nachweis` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-erweiterung:<port>:<kennung>:<geheimnis>`). Die App antwortet mit `bestaetigung` und `siegel` = HMAC-SHA256(K, `bewerbungsbegleiter-<weg>-bestaetigung:<port>:<kennung>:<bestaetigung>`).
- **Danach wie oben:** Beide Seiten leiten den Schlüssel mit `derive_key` aus Geheimnis und `bestaetigung` ab. Die Erweiterung speichert ihn erst, wenn das Siegel stimmt und `hallo` auf diesem Port mit dem neuen Schlüssel den Beweis liefert.
- **An den Port gebunden:** Ein fremder Server, der die Frage an die App weiterreicht, bekommt einen Beweis für deren Port. Zu seinem eigenen passt er nicht; das gilt schon für `hallo`.
- **Zwei Beweise:** Beweisen zwei oder mehr Ports denselben Code, koppelt sich die Erweiterung mit keinem (Schritt 19). Das kommt nur vor, wenn der Code nach aussen gelangt ist. Darum wartet die Erweiterung in jeder Runde die Antworten aller Ports ab, bevor sie wählt.
- **Welche Ports:** die zehn festen und dazu jeder Port, auf dem in diesem Browser eine Seite von `127.0.0.1` offen ist (gemeldet von `app-bridge.js`). Den Ausschlag gibt der Beweis, nie die Seite. So findet die Erweiterung die App auch, wenn ein fremdes Programm alle zehn Ports besetzt.
- **Nur für die Erweiterung:** Origin einer ID aus `EXTENSION_IDS` wie bei `kopplung`, Antworten ohne CORS-Header. Ein falscher Beweis oder Nachweis ergibt 403 mit `REFUSED`, ohne zu sagen, was nicht stimmte. Verglichen wird mit `secrets.compare_digest`, in der Erweiterung mit `same`.
- **Einmal:** Nach dem Abschluss ist ein Code verbraucht. Die App behält ihn bis zum Ablauf mit der Kennung, die ihn verbraucht hat.
  - Dieselbe Kennung nochmals, etwa weil die Antwort verloren ging: dieselbe `bestaetigung`.
  - Eine andere Kennung mit gültigem Nachweis: Der Code war zwei Erweiterungen bekannt. Die App löscht die Kopplung aus dem ersten Abschluss, lehnt den zweiten ab und schreibt eine Warnung ins Protokoll, ohne Code und ohne Kennung. Beim getippten Code zeigt die Seite Schritt 18 mit einem neuen Code.
  - Schritt 1 beweist einen verbrauchten Code bis zu seinem Ablauf weiter. So kommt eine zweite Erweiterung bis zum Abschluss, und die App sieht den doppelten Gebrauch.
- **Keine Zählung:** Fehlversuche verwerfen keinen Code. Gegen Raten über die Routen schützt die Länge der Codes (unten). Ein Zähler liesse dagegen jedes fremde Programm den Code der Person verbrennen.
- **Nie in Protokoll oder Adresse:** Code, `codekennung`, `nachweis`, `beweis`, `siegel` und Geheimnis stehen nur im Body von POST-Anfragen. Der Server protokolliert nur den Pfad (`server.py`). Die App protokolliert den Link nie; `start.py` schreibt nur, dass er kam. Keine Seite der App trägt einen Code in ihrer Adresse.

**Code im Link**

1. Klickt die Person im Popup auf «App öffnen» oder «Verbinden», solange die Erweiterung nicht gekoppelt ist, erzeugt das Popup einen Code L aus 32 Zufallsbytes (`crypto.getRandomValues`, base64url, 43 Zeichen). Es öffnet `bewerbungsbegleiter://oeffnen?browser=chrome&koppeln=<L>`. Das Popup erzeugt L selbst, damit `window.open` in der Geste des Klicks bleibt. Danach gibt es L mit `app-warten` dem Service Worker. Der hält ihn nur in `chrome.storage.session`, also im Speicher, bis zum Erfolg oder bis die 40 Sekunden um sind.
2. Den Link erhält nur das Programm, das für `bewerbungsbegleiter://` eingetragen ist. Ein anderes Konto kann für diese Person keinen Eintrag setzen: HKCU, Launch Services und `~/.local/share/applications` gehören ihr.
3. Läuft die App schon, reicht der zweite Start L weiter und beendet sich: `POST /api/app/kopplungslink` mit dem Token aus `instanz.json`, wie `instance.forward_code` die Einladung. Sonst behält die startende App L selbst.
4. Die App hält höchstens drei Codes aus Links, je 120 Sekunden (wie `OPEN_SECONDS`); ein vierter verdrängt den ältesten. `codekennung` ist SHA-256 über `bewerbungsbegleiter-link-id:` und L, hex; sie verrät L nicht.
5. K ist L selbst, als Bytes. 256 Bit errät niemand, darum braucht dieser Weg keine langsame Ableitung.
6. **Bestätigung durch die Seite:** Eine Kopplung über den Link gilt zuerst nur für `hallo`. Wie bei `koppeln=1` öffnet die App ihre Seite in diesem Browser (`start.link_page`). Die Erweiterung vertraut dieser Seite nun, denn ihr Server hat bewiesen, dass er die App ist. Sie meldet der Seite ihre Kennung, und die Seite bestätigt sie mit ihrem Token über `kopplung/bestaetigen`. Erst dann erreicht die Erweiterung die Routen aus `ALLOWED`. Unbestätigt verfällt die Kopplung nach 120 Sekunden. Grund: Eine Webseite kann einen eigenen Code in den Link setzen (unten, «Was ein fremder Server kann»).
7. `koppeln=1` bleibt für Erweiterungen vor #465 gültig und öffnet die Seite wie bisher.

**Wo der Link sichtbar wird**

- **Windows** übergibt ihn als Argument (`"%1"` in `urlscheme.register_windows`, im Paket `windows.protocol`). Die Befehlszeile eines Prozesses lesen nach der Vorgabe von Windows nur sein Konto und Administratoren. Item 11 prüft das mit einem zweiten Konto.
- **macOS** übergibt ihn als Apple Event, nicht als Argument. Die Argumente eines Prozesses sieht ein anderes Konto ohnehin nicht. Item 11 prüft beides.
- **Linux** übergibt ihn als Argument (`%u` im Menüeintrag), und `/proc/<pid>/cmdline` ist für jedes Konto lesbar, ausser `/proc` ist mit `hidepid` eingehängt. Ein anderes Konto könnte L dort lesen und sich mit einem Server auf einem festen Port als App ausgeben, bevor die App selbst antwortet.
  - Darum nimmt die App unter Linux einen Code aus dem Link nur an, wenn `/proc` mit `hidepid=1`, `hidepid=2`, `invisible` oder `noaccess` eingehängt ist.
  - Sonst verwirft sie ihn und schreibt das ins Protokoll, ohne Code. Auf Schritt 1 antwortet sie mit 409 und `art: "code-eingeben"`, und das Popup bietet gleich den getippten Code (Schritt 14).
  - Später kann D-Bus-Aktivierung (`DBusActivatable`) den Link unter Linux ohne Argument übergeben; das gehört nicht zu 0.4.
- **Im Browser:** Ob er den Link im Verlauf oder in einem leeren Tab stehen lässt, ist ungeprüft (#404 liess das offen). Item 12 prüft es. Steht er dort, ist L schon verbraucht oder abgelaufen, und lesen könnte ihn nur, wer das Profil der Person liest.

**Code zum Eintippen**

- **Wo er steht:** Die App zeigt ihn auf Wunsch auf ihrer Seite (Schritte 16 und 17), geholt mit `POST /api/erweiterung/code` und dem Token der Seite. Diese Antwort ist der einzige Ort, an dem er steht. Die App behält nur K und das Salz, im Speicher.
- **Zeichen:** 10 Zeichen aus 27: `23456789ACDEFGHJKMNPQRTVWXY`. Es fehlen 0, O, 1, I, L, B, S, Z und U. Gezeigt in zwei Gruppen zu fünf, etwa «ACD4F-7KMXQ», mit geschütztem Bindestrich. Gezogen mit `secrets.choice`. Das ergibt 47,5 Bit.
- **Eingabe:** Gross- und Kleinschreibung gelten gleich, Leerzeichen und Bindestriche fallen weg. S zählt als 5, Z als 2, B als 8, U als V. Enthält die Eingabe 0, O, 1, I oder L, sagt das Popup, welche Zeichen vorkommen (Schritt 15).
- **Ableitung:** K = PBKDF2-HMAC-SHA256 über die 10 Zeichen, mit dem Salz `bewerbungsbegleiter-code:v1:` und `salz`, 600 000 Runden, 32 Bytes. `salz` sind 16 Zufallsbytes, die die App mit dem Code zieht; Schritt 1 schickt sie mit dem Beweis. Die App rechnet K einmal beim Erzeugen (`hashlib.pbkdf2_hmac`), die Erweiterung einmal je Salz (`crypto.subtle.deriveBits` mit `PBKDF2`). Auf einem gewöhnlichen Rechner dauert das unter einer Sekunde. 600 000 Runden empfiehlt OWASP für PBKDF2-HMAC-SHA256 (https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- **Gültig:** 10 Minuten, nur einmal, immer nur einer. «Neuer Code» macht den alten ungültig.
- **Keine Bestätigung durch die Seite:** Den Code sieht nur, wer den Bildschirm sieht. Eine Kopplung mit ihm gilt sofort ganz.

**Warum das gegen Raten reicht.** Ein fremder Server kann die App mit eigener Kennung und eigener Zufallszahl nach einem Beweis fragen. Mit diesem Beweis rät er offline: einen Kandidaten nehmen, K ableiten, HMAC vergleichen. Bei einem kurzen Code mit HMAC allein dauert das Millisekunden.

- Hier kostet jeder Kandidat 600 000 Runden HMAC-SHA256. Eine starke Grafikkarte schafft damit grob 10 000 bis 20 000 Kandidaten pro Sekunde (Schätzung nach öffentlichen Messungen von hashcat für PBKDF2-HMAC-SHA256).
- Für die Hälfte der 27^10 Codes braucht sie so über 150 Jahre. In den 10 Minuten, die ein Code gilt, trifft sie mit einer Wahrscheinlichkeit von etwa 6 zu 100 Millionen.
- Das Salz pro Code verhindert, dass sich Rechenarbeit von einem Code auf den nächsten übertragen lässt.
- Raten über die Routen scheitert an den 47,5 Bit, auch ohne Zähler.

**Warum kein PAKE.** Ein PAKE wie SPAKE2 oder CPace liesse auch einen kurzen Code zu, denn wer mitlauscht oder fragt, bekommt nichts zum Raten. WebCrypto kann die nötigen Rechnungen auf der Kurve aber nicht. Die Erweiterung bräuchte eine Bibliothek wie `@noble/curves`, die App ein Paket wie `spake2` (das `hkdf` mitbringt) oder eigene Kurvenrechnung über `cryptography`. Das wären zwei neue Abhängigkeiten in Code, der die Sicherheit trägt, um zwei bis drei Zeichen zu sparen. PBKDF2 gibt es auf beiden Seiten schon.

**Was ein fremder Server auf einem anderen festen Port kann**

| | Er kann | Er kann nicht |
| --- | --- | --- |
| Beide Wege | sehen, dass eine Erweiterung sucht (Kennung, Zufallszahl, Browser; nichts davon ist geheim); Verbindungen bis `PROBE_MS` offen halten; alle zehn Ports besetzen, dann findet die Erweiterung die App nur über eine offene Seite | das Geheimnis bekommen, denn die Erweiterung schickt es nur an den bewiesenen Port; einen Beweis der App für seinen eigenen Port verwenden |
| Code im Link | 409 `code-eingeben` vortäuschen, was nur den getippten Code früher anbietet | L kennen, ausser unter Linux ohne `hidepid`, wo die App den Code darum nicht annimmt |
| Getippter Code | Beweise der App holen und damit offline raten (oben) | den Code verbrennen, denn Fehlversuche zählen nicht; abschliessen ohne den Code |

**Restrisiko: ein Link von einer Webseite.** Eine Webseite kann `bewerbungsbegleiter://oeffnen?…&koppeln=<eigener Code>` öffnen. Der Browser fragt dann «Eine Website möchte diese Anwendung öffnen.», und erlaubt die Person das, hält die App einen Code, den die Webseite kennt.

- Die Webseite selbst kann nicht abschliessen: Sie setzt den Origin der Erweiterung nicht und liest keine Antwort.
- Ein Programm eines anderen Kontos, dem die Webseite den Code gibt, kann abschliessen, denn es setzt jeden Origin. Seine Kopplung bleibt aber unbestätigt: Die Seite der App bestätigt nur Kennungen, die die Erweiterung in diesem Browser über ihr Inhaltsskript meldet (Punkt 6 oben). Sie erreicht nur `hallo` und verfällt nach 120 Sekunden.

**Firefox (G136):** Der Ablauf gilt dort gleich, mit dem Origin `moz-extension://` und PBKDF2 aus WebCrypto. Ob `window.open` aus dem Popup den Link in Firefox öffnet, ist ungeprüft.

### Jede Sitzung

- **Beweis der App:** `POST /api/erweiterung/hallo` mit Kennung und einer Zufallszahl. Die App antwortet mit HMAC-SHA256 über `bewerbungsbegleiter-app:` und die Zahl, mit dem Geheimnis als Schlüssel. Stimmt der Wert nicht, probiert die Erweiterung den nächsten Port und schickt dem falschen nichts.
- **Anfragen der Erweiterung:** danach mit dem Header `X-Erweiterung: <Kennung>:<Geheimnis>`, auch bei GET, damit nichts davon in einer Adresse steht. Die App vergleicht mit `secrets.compare_digest` wie beim Token.
- **Erlaubte Routen:** Mit diesem Header nimmt der Server nur die Routen aus `ALLOWED` an, die heute in `native_host.py` stehen, dazu `hallo`. Die Liste wandert vom Host in den Server; alles andere lehnt er mit 403 ab.
- **Origin:** Die App prüft den Header `Origin` bei jeder Anfrage mit `X-Erweiterung`. Gegen eine Webseite ist das ein Schutz, gegen einen Prozess nicht, denn der setzt jeden Header. Darum entscheidet das Geheimnis.
- **Einstiegslink:** `hallo` gibt heute `einstieg` zurück, die Adresse mit dem Token der App (`native_host.py`, Zeile 183). Die Erweiterung braucht sie, um die Trefferliste in einem Browser ohne Sitzung zu öffnen (`erweiterung/lib/app-tab.js`, `showHits`). Der Vorschlag ersetzt sie durch einen Link mit einem einmaligen Code, der nur eine Sitzung startet. So erreicht die Erweiterung nie das volle Token.
- **Trennen:** Entfernt die Person eine Kopplung in den Einstellungen, antwortet die App auf diese Kennung mit 403. Die Erweiterung löscht dann ihr Geheimnis und koppelt sich neu, sobald eine Seite der App offen ist.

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

Entwurf für die UI/UX-Prüfung; ihr Entscheid steht unten, sobald er vorliegt. Die Schritte 13–20 gelten, wo die Erweiterung ohne Native Messaging koppelt: im Store-Paket und überall nach #412. Bis dahin bleibt es ausserhalb des Store-Pakets bei den Schritten 1–12.

13. **Popup, «App öffnen» oder «Verbinden» ohne Kopplung:** Knöpfe und Texte der Schritte 7–10 bleiben. Der Klick trägt jetzt den Code im Link; sichtbar ändert sich nichts. Die App öffnet ihre Seite in diesem Browser, und diese sagt nach der Kopplung wie in Schritt 9 «Die Erweiterung ist mit der App verbunden. Im Popup der Erweiterung geht es jetzt weiter.»
14. **Popup, wann es den Code anbietet:**
    - App offen, nicht gekoppelt (Schritt 8): unter «Verbinden» der unauffällige Knopf «Mit Code verbinden».
    - Nach dem Klick auf «Verbinden» oder «App öffnen», wenn die App nach 40 Sekunden läuft, die Kopplung aber nicht bestätigt hat: «Die App hat die Verbindung nicht bestätigt.», Hauptknopf «Mit Code verbinden», «Verbinden» als zweiter Knopf.
    - Antwortet die App, dass sie keinen Code aus dem Link annimmt (Linux ohne `hidepid`): gleich die Ansicht aus Schritt 15, darüber «Auf diesem Computer verbindet sich die Erweiterung mit einem Code aus der App.»
    - App nicht offen, auch nach 40 Sekunden nicht: kein Angebot, denn ohne laufende App hilft kein Code. Es bleibt Schritt 10.
15. **Popup, Ansicht «Mit Code verbinden»:** Titel «Mit Code verbinden». Text «Den Code zeigt die App unter Einstellungen bei «Browser-Erweiterung» und in der Einrichtung.» Ein Feld mit der Beschriftung «Code aus der App», ohne Platzhalter, ohne Autokorrektur und ohne Vorschläge des Browsers. Hauptknopf «Verbinden», daneben «Abbrechen».
    - Während der Prüfung: «Code wird geprüft …» mit dem Balken für «beschäftigt».
    - Falsche Länge oder Zeichen, die nicht vorkommen: «Der Code hat 10 Zeichen aus Ziffern und Buchstaben. 0, 1, I, L und O kommen darin nicht vor.» Der Fokus bleibt im Feld, die Eingabe bleibt stehen.
    - Kein Port beweist den Code: «Dieser Code passt zu keiner offenen App. Bitte prüfen oder in der App einen neuen Code anzeigen lassen.»
    - Die App lehnt ab, weil der Code verbraucht oder abgelaufen ist: «Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen.»
    - Erfolg: Der Kopf sagt «verbunden», darunter «Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst.» Danach zeigt das Popup wieder seine gewohnte Ansicht.
    - Der Code steht nirgends ausser im Feld und verschwindet mit dem Popup. Schliesst sich das Popup, weil die Person zur App wechselt, um den Code zu lesen, bietet es beim nächsten Öffnen wieder «Mit Code verbinden» an.
16. **Einstellungen, Karte «Browser-Erweiterung»:** unter den Zeilen der Kopplungen der unauffällige Knopf «Code zum Verbinden anzeigen». Der Klick zeigt den Code gross in Festbreitenschrift, etwa «ACD4F-7KMXQ», darunter «Wählen Sie im Popup der Erweiterung «Mit Code verbinden» und tippen Sie diesen Code ein. Er gilt 10 Minuten und nur einmal.» und den Knopf «Neuer Code». Screenreader lesen den Code Zeichen für Zeichen.
    - Verbindet sich eine Erweiterung mit dem Code: «Die Erweiterung in Chrome ist verbunden.» an der Stelle des Codes, die neue Zeile der Kopplung erscheint wie in Schritt 4.
    - Nach 10 Minuten: «Der Code ist abgelaufen.» an der Stelle des Codes, wieder mit «Code zum Verbinden anzeigen».
17. **Einrichtung, Schritt «Browser-Erweiterung laden»:**
    - Schritt 2 im selben Browser: «Die Erweiterung ist da, aber noch nicht mit der App verbunden. Klicken Sie im Popup der Erweiterung auf «Verbinden».» statt «Seite neu laden», denn ohne Native Messaging koppelt das Neuladen nicht. Darunter «Code zum Verbinden anzeigen» wie in Schritt 16.
    - «Klappt es nicht?» (Schritt 3) bekommt am Ende «Oder mit einem Code verbinden:» und denselben Knopf.
18. **Code doppelt verwendet:** In der Box des Codes, auf jeder offenen Seite mit dieser Box: «Dieser Code wurde zweimal verwendet. Zur Sicherheit gilt keine Verbindung damit. Bitte den neuen Code eintippen.» und gleich ein neuer Code. Im Popup der abgelehnten Erweiterung steht der Text aus Schritt 15 zum Code, der nicht mehr gilt.
19. **Popup, mehr als ein Port beweist den Code:**
    - Code im Link: «Mehr als ein Programm gibt sich als die App aus. Die Erweiterung verbindet sich darum nicht über den Link. Bitte mit einem Code aus der App verbinden.» und gleich die Ansicht aus Schritt 15.
    - Getippter Code: der Text aus Schritt 15 zum Code, der nicht mehr gilt.
20. **Popup, die App lehnt den Schlüssel ab** (der Satz aus dem Entscheid zu #406, jetzt mit Abhilfe): «Die App lässt diese Anfrage der Erweiterung nicht zu. Bitte «Verbinden» wählen; die Erweiterung verbindet sich dann neu.»

**Texte.** Wo «Sie» steht, gilt im Textsatz mit «du» die Du-Form. Das Popup spricht niemanden an, wie die Schritte 7–11. Im Französischen steht vor «:», «?» und innerhalb von «» ein geschütztes Leerzeichen wie im Katalog; hier fehlt es, damit keine Datei das Zeichen roh enthält.

| Schritt | Deutsch | Français | English |
| --- | --- | --- | --- |
| 14, 15 Knopf | Mit Code verbinden | Connecter avec un code | Connect with a code |
| 14 | Die App hat die Verbindung nicht bestätigt. | L'app n'a pas confirmé la connexion. | The app did not confirm the connection. |
| 14 | Auf diesem Computer verbindet sich die Erweiterung mit einem Code aus der App. | Sur cet ordinateur, l'extension se connecte avec un code de l'app. | On this computer, the extension connects with a code from the app. |
| 15 | Den Code zeigt die App unter Einstellungen bei «Browser-Erweiterung» und in der Einrichtung. | L'app affiche le code dans Paramètres, sous «Extension du navigateur», et dans la configuration. | The app shows the code under Settings, “Browser extension”, and in the setup. |
| 15 Feld | Code aus der App | Code de l'app | Code from the app |
| 15 Knöpfe | Verbinden · Abbrechen | Connecter · Annuler | Connect · Cancel |
| 15 | Code wird geprüft … | Vérification du code… | Checking the code… |
| 15 | Der Code hat 10 Zeichen aus Ziffern und Buchstaben. 0, 1, I, L und O kommen darin nicht vor. | Le code compte 10 caractères, chiffres et lettres. 0, 1, I, L et O n'y figurent pas. | The code has 10 characters, digits and letters. It never contains 0, 1, I, L or O. |
| 15 | Dieser Code passt zu keiner offenen App. Bitte prüfen oder in der App einen neuen Code anzeigen lassen. | Ce code ne correspond à aucune app ouverte. Merci de le vérifier ou d'afficher un nouveau code dans l'app. | This code does not match any open app. Please check it, or show a new code in the app. |
| 15, 18, 19 | Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen. | Ce code n'est plus valable. Merci d'en afficher un nouveau dans l'app et de le saisir. | This code no longer works. Please show a new one in the app and type it in. |
| 15 | Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst. | Connectée. Désormais, l'extension se connecte toute seule. | Connected. From now on, the extension connects by itself. |
| 16, 17 Knopf | Code zum Verbinden anzeigen | Afficher un code de connexion | Show a connection code |
| 16 Sie | Wählen Sie im Popup der Erweiterung «Mit Code verbinden» und tippen Sie diesen Code ein. Er gilt 10 Minuten und nur einmal. | Dans le popup de l'extension, choisissez «Connecter avec un code» et saisissez ce code. Il est valable 10 minutes, une seule fois. | In the extension's popup, choose “Connect with a code” and type in this code. It works once, for 10 minutes. |
| 16 du | Wähle im Popup der Erweiterung «Mit Code verbinden» und tippe diesen Code ein. Er gilt 10 Minuten und nur einmal. | Dans le popup de l'extension, choisis «Connecter avec un code» et saisis ce code. Il est valable 10 minutes, une seule fois. | wie Sie |
| 16 Knopf | Neuer Code | Nouveau code | New code |
| 16 | Die Erweiterung in {browser} ist verbunden. | L'extension dans {browser} est connectée. | The extension in {browser} is connected. |
| 16 | Der Code ist abgelaufen. | Le code a expiré. | The code has expired. |
| 17 Sie | Die Erweiterung ist da, aber noch nicht mit der App verbunden. Klicken Sie im Popup der Erweiterung auf «Verbinden». | L'extension est là, mais pas encore connectée à l'app. Dans le popup de l'extension, cliquez sur «Connecter». | The extension is there, but not yet connected to the app. In the extension's popup, click “Connect”. |
| 17 du | … Klicke im Popup der Erweiterung auf «Verbinden». | … Dans le popup de l'extension, clique sur «Connecter». | wie Sie |
| 17 | Oder mit einem Code verbinden: | Ou connecter avec un code : | Or connect with a code: |
| 18 | Dieser Code wurde zweimal verwendet. Zur Sicherheit gilt keine Verbindung damit. Bitte den neuen Code eintippen. | Ce code a été utilisé deux fois. Par sécurité, aucune connexion faite avec lui n'est valable. Merci de saisir le nouveau code. | This code was used twice. To be safe, no connection made with it counts. Please type in the new code. |
| 19 | Mehr als ein Programm gibt sich als die App aus. Die Erweiterung verbindet sich darum nicht über den Link. Bitte mit einem Code aus der App verbinden. | Plus d'un programme se fait passer pour l'app. L'extension ne se connecte donc pas par le lien. Merci de la connecter avec un code de l'app. | More than one program claims to be the app, so the extension does not connect through the link. Please connect with a code from the app. |
| 20 | Die App lässt diese Anfrage der Erweiterung nicht zu. Bitte «Verbinden» wählen; die Erweiterung verbindet sich dann neu. | L'app n'accepte pas cette demande de l'extension. Merci de choisir «Connecter» : l'extension se reconnecte alors. | The app does not accept this request from the extension. Please choose “Connect”; the extension then connects again. |

**Muss:**

- Der Code nur über `textContent`, nie in einer Adresse, einem Titel, einer Meldung des Browsers oder im Protokoll.
- Den geschützten Bindestrich im gezeigten Code baut das Skript mit `String.fromCharCode`; das Feld nimmt ihn wie jeden Bindestrich an.
- Keine sichtbaren Zähler für die 10 Minuten.

**UI/UX-Entscheid:** steht aus.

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
- Ob ein anderes Konto unter Windows die Befehlszeile der App lesen kann und ob macOS den Link wirklich nur als Apple Event übergibt (Item 11).
- Ob der Browser den Link mit dem Code im Verlauf oder in einem leeren Tab stehen lässt (Item 12).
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
| 11 | Code im Link: App | `urlscheme` liest `koppeln=<Code>`, ein zweiter Start reicht ihn über `POST /api/app/kopplungslink` weiter, die App hält höchstens drei Codes je 120 Sekunden und nur einmal, `erstkopplung` und `erstkopplung/abschluss` arbeiten mit `weg: link` wie unter «Erste Kopplung ohne Native Messaging» beschrieben, samt doppeltem Gebrauch und Bestätigung durch die Seite; unter Linux nur mit `hidepid`, sonst 409 `code-eingeben`; ein Test fängt das Protokoll einer ganzen Kopplung und findet darin keinen Code; mit einem zweiten Konto unter Windows und macOS ist geprüft, dass es die Befehlszeile der App nicht liest. | – |
| 12 | Code im Link: Erweiterung | Das Popup legt den Code im Klick in den Link, der Service Worker prüft den Beweis aller Ports samt der Ports offener Seiten, schickt das Geheimnis nur dem bewiesenen, koppelt sich bei zwei Beweisen nicht (Schritt 19) und lässt die Seite die Kennung bestätigen; `node --test` deckt einen fremden Server ab, der die Frage an die App weiterreicht; geprüft ist, ob der Link im Verlauf oder in einem Tab stehen bleibt (Schritte 13, 14, 19, 20). | 11 |
| 13 | Getippter Code: App | `POST /api/erweiterung/code` gibt mit dem Token einen Code aus 10 der 27 Zeichen, die App behält nur K aus PBKDF2 (600 000 Runden, Salz pro Code) im Speicher, `erstkopplung` mit `weg: code` gilt 10 Minuten und einmal, doppelter Gebrauch löscht die Kopplung und zeigt einen neuen Code; Einstellungen und Einrichtung zeigen die Schritte 16–18 in drei Sprachen; Prüfwerte für PBKDF2 und HMAC stehen in einer gemeinsamen Datei, die Python und JavaScript gleich rechnen. | 11 |
| 14 | Getippter Code: Erweiterung | Das Popup bietet «Mit Code verbinden» nach Schritt 14 an, nimmt die Eingabe nach den Regeln oben an, leitet K mit WebCrypto ab, prüft Beweis und Siegel und zeigt Schritt 15 in drei Sprachen; `node --test` rechnet die gemeinsamen Prüfwerte und deckt falsche Zeichen, keinen Beweis, zwei Beweise und einen verbrauchten Code ab. | 12, 13 |
