// The popup's words for «App öffnen» (#409, G130; steps 7–11 of «Sichtbare Schritte» in
// docs/design/erweiterung-lokal.md) in the app's languages. The language is the one the app last named; before any
// app answered, the browser's. No DOM; tested in tests/app-start.test.mjs.

export const LANGUAGES = ['de', 'fr', 'en'];
const BROWSER_NAMES = { chrome: 'Chrome', edge: 'Edge' }; // product names, the same in every language
// A non-breaking hyphen keeps the address in one piece; written as a char code so no file holds the raw character
const NB_HYPHEN = String.fromCharCode(0x2011);
// French puts a non-breaking space inside «», as the app's catalog does (#469)
const NBSP = String.fromCharCode(0xa0);
// Only Chrome's dialog was recorded (#404), and only in German: Edge, French and English get no such line yet
const ALWAYS_ALLOW_CHROME = `Im Fenster von Chrome steht «chrome${NB_HYPHEN}extension://…»: Das ist diese Erweiterung. `
  + 'Mit dem Häkchen bei «… immer erlauben …» fragt Chrome künftig nicht mehr.';

const WORDS = {
  de: {
    checking: 'wird geprüft …',
    connected: 'verbunden',
    notConnected: 'nicht verbunden',
    closedTitle: 'Die App ist nicht geöffnet',
    openButton: 'App öffnen',
    unpairedTitle: 'Noch nicht mit der App verbunden',
    unpairedText: 'Die App ist offen, die Erweiterung aber noch nicht mit ihr verbunden.',
    connectButton: 'Verbinden',
    browserAsks: '{browser} fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.',    waiting: 'Die App wird geöffnet …',
    silent: 'Die App hat sich nicht gemeldet.',
    win: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Startmenü.',
    mac: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Dock oder den Ordner Programme.',
    linux: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Anwendungsmenü.',
    // Steps 14, 19 and 20 of «Erste Kopplung ohne Native Messaging» (#469)
    codeButton: 'Mit Code verbinden',
    linkFailed: 'Die Verbindung hat nicht geklappt.',
    linuxCode: 'Unter Linux verbindet sich die Erweiterung mit einem Code aus der App.',
    linkUnsafe: 'Ein anderes Programm auf diesem Computer antwortet wie die App. Zur Sicherheit verbindet sich die Erweiterung '
      + 'darum nicht über den Link. Bitte mit einem Code aus der App verbinden.',
    keyRefused: 'Die App lässt die Erweiterung nicht mehr zu. Mit «Verbinden» verbindet sie sich neu.',
    keyRefusedTitle: 'Nicht mehr mit der App verbunden',
    // Step 15, the view to type the code (#471)
    codeWhere: 'Den Code zeigt die App unter Einstellungen, «Browser und Erweiterung», mit «Code zum Verbinden anzeigen».',
    codeLabel: 'Code aus der App',
    codeCancel: 'Abbrechen',
    codeChecking: 'Code wird geprüft …',
    codeLength: 'Der Code hat 10 Zeichen, hier sind es {anzahl}.',
    codeCharacters: '0, 1, I, L und O kommen im Code nicht vor. Bitte nochmals vergleichen.',
    codeNoMatch: 'Dieser Code passt nicht. Bitte mit dem Code in der App vergleichen oder dort einen neuen anzeigen lassen.',
    codeSpent: 'Dieser Code gilt nicht mehr. Bitte in der App einen neuen anzeigen lassen und eintippen.',
    codeDone: 'Verbunden. Ab jetzt verbindet sich die Erweiterung von selbst.',
  },
  fr: {
    checking: 'vérification…',
    connected: 'connectée',
    notConnected: 'non connectée',
    closedTitle: "L'app n'est pas ouverte",
    openButton: "Ouvrir l'app",
    unpairedTitle: "Pas encore connectée à l'app",
    unpairedText: "L'app est ouverte, mais l'extension n'y est pas encore connectée.",
    connectButton: 'Connecter',
    browserAsks: "{browser} demande ensuite s'il peut ouvrir Bewerbungsbegleiter. Merci d'autoriser.",    waiting: "Ouverture de l'app…",
    silent: "L'app ne s'est pas manifestée.",
    win: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le menu Démarrer.",
    mac: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le Dock ou le dossier Applications.",
    linux: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le menu des applications.",
    codeButton: 'Connecter avec un code',
    linkFailed: "La connexion n'a pas abouti.",
    linuxCode: "Sous Linux, l'extension se connecte avec un code de l'app.",
    linkUnsafe: "Un autre programme sur cet ordinateur répond comme l'app. Par sécurité, l'extension ne se connecte donc pas "
      + "par le lien. Merci de la connecter avec un code de l'app.",
    keyRefused: `L'app n'accepte plus l'extension. Avec «${NBSP}Connecter${NBSP}», elle se reconnecte.`,
    keyRefusedTitle: "Plus connectée à l'app",
    codeWhere: `L'app affiche le code dans Paramètres, «${NBSP}Navigateur et extension${NBSP}», `
      + `avec «${NBSP}Afficher un code de connexion${NBSP}».`,
    codeLabel: "Code de l'app",
    codeCancel: 'Annuler',
    codeChecking: 'Vérification du code…',
    codeLength: 'Le code compte 10 caractères, ici il y en a {anzahl}.',
    codeCharacters: '0, 1, I, L et O ne figurent pas dans le code. Merci de comparer à nouveau.',
    codeNoMatch: "Ce code ne correspond pas. Merci de le comparer avec celui de l'app ou d'en afficher un nouveau.",
    codeSpent: "Ce code n'est plus valable. Merci d'en afficher un nouveau dans l'app et de le saisir.",
    codeDone: "Connectée. Désormais, l'extension se connecte toute seule.",
  },
  en: {
    checking: 'checking…',
    connected: 'connected',
    notConnected: 'not connected',
    closedTitle: 'The app is not open',
    openButton: 'Open the app',
    unpairedTitle: 'Not connected to the app yet',
    unpairedText: 'The app is open, but the extension is not connected to it yet.',
    connectButton: 'Connect',
    browserAsks: '{browser} then asks whether it may open Bewerbungsbegleiter. Please allow it.',    waiting: 'Opening the app…',
    silent: 'The app did not respond.',
    win: 'Please open Bewerbungsbegleiter yourself, for example from the Start menu.',
    mac: 'Please open Bewerbungsbegleiter yourself, for example from the Dock or the Applications folder.',
    linux: 'Please open Bewerbungsbegleiter yourself, for example from the applications menu.',
    codeButton: 'Connect with a code',
    linkFailed: 'The connection did not work.',
    linuxCode: 'On Linux, the extension connects with a code from the app.',
    linkUnsafe: 'Another program on this computer answers like the app. To be safe, the extension does not connect through '
      + 'the link. Please connect with a code from the app.',
    keyRefused: 'The app no longer accepts the extension. “Connect” connects it again.',
    keyRefusedTitle: 'No longer connected to the app',
    codeWhere: 'The app shows the code under Settings, “Browser and extension”, with “Show a connection code”.',
    codeLabel: 'Code from the app',
    codeCancel: 'Cancel',
    codeChecking: 'Checking the code…',
    codeLength: 'The code has 10 characters; this has {anzahl}.',
    codeCharacters: 'The code never contains 0, 1, I, L or O. Please compare it again.',
    codeNoMatch: 'This code does not match. Please compare it with the one in the app, or show a new one there.',
    codeSpent: 'This code no longer works. Please show a new one in the app and type it in.',
    codeDone: 'Connected. From now on, the extension connects by itself.',
  },
};

/** The app's language when it named one, else the browser's when the app has it, else German. */
export function popupLanguage(appLanguage, browserLanguage = '') {
  if (LANGUAGES.includes(appLanguage)) return appLanguage;
  const browser = String(browserLanguage || '').slice(0, 2).toLowerCase();
  return LANGUAGES.includes(browser) ? browser : 'de';
}

export function browserLabel(browser) {
  return BROWSER_NAMES[browser] || BROWSER_NAMES.chrome;
}

/** The words of the start in this language, with the browser's name filled in; `alwaysAllow` may be empty. */
export function startWords(language, browser) {
  const known = LANGUAGES.includes(language) ? language : 'de';
  const name = browserLabel(browser);
  const filled = Object.entries(WORDS[known]).map(([key, text]) => [key, text.replace('{browser}', name)]);
  const alwaysAllow = known === 'de' && name === BROWSER_NAMES.chrome ? ALWAYS_ALLOW_CHROME : '';
  return { ...Object.fromEntries(filled), alwaysAllow };
}

/** How to open the app by hand on this system (chrome.runtime.getPlatformInfo().os); Linux for the rest. */
export function systemHint(words, os) {
  if (os === 'win') return words.win;
  if (os === 'mac') return words.mac;
  return words.linux;
}
