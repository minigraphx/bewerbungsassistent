// The notes of a portal's run in French and English (#547), as in the app's catalog (bewerbungen/sprachen/suche.json,
// tests/run-notes.test.mjs): a count of 0 or 1 takes the singular, French has a no-break space before «:» and «;» and
// inside « ». Keys as in run-notes.js.

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
// A number and its noun never part at a line end (UI/UX on #547): a no-break space after the count
const byCount = (one, other) => (n) => (n < 2 ? one.replace('{anzahl} ', `${n}${NBSP}`) : other.replace('{anzahl} ', `{anzahl}${NBSP}`));
const quoted = (text) => `«${NBSP}${text}${NBSP}»`;

export const FRENCH_NOTES = Object.freeze({
  notes: Object.freeze({
    abgebrochen: 'Recherche annulée.',
    rueckfall: "La recherche approfondie n'a pas fonctionné cette fois. Seules les annonces contenant exactement le mot-clé ont été trouvées.",
    'beruf-unbekannt': `{portal} ne connaît pas le métier ${quoted('{wert}')} sous ce nom.`,
    'ort-unbekannt': `{portal} ne connaît pas le lieu ${quoted('{wert}')}.`,
    'aeltere-app': "L'extension est plus récente que l'app et ne cherche donc pas sur jobscout24 cette fois. Après la prochaine mise à jour de l'app, cela fonctionnera à nouveau.",
    unbekannt: "Une recherche n'a pas abouti.",
    spaeter: byCount('{anzahl} autre nouvelle annonce sera traitée à la prochaine recherche.',
      '{anzahl} autres nouvelles annonces seront traitées à la prochaine recherche.'),
    'ohne-text': byCount('{anzahl} annonce sans texte lisible.', '{anzahl} annonces sans texte lisible.'),
    'nicht-geladen': byCount('{anzahl} annonce non chargée, elle reviendra à la prochaine recherche.',
      '{anzahl} annonces non chargées, elles reviendront à la prochaine recherche.'),
    ausgesetzt: `{portal} renvoie en ce moment les mêmes offres pour chaque recherche. L'app n'y cherche donc plus pour l'instant${NBSP}; les autres portails continuent normalement.`,
    'seite-spaeter': byCount('{anzahl} annonce suivra à la prochaine recherche.', '{anzahl} annonces suivront à la prochaine recherche.'),
    ausgelassen: byCount('{anzahl} recherche omise (au plus {hoechstens}).', '{anzahl} recherches omises (au plus {hoechstens}).'),
    'nichts-gefunden': "Aucune offre trouvée ici. Merci d'ouvrir dans le navigateur la page des postes ouverts et d'en saisir l'adresse.",
    'ohne-begriffe': "Le profil de recherche n'a pas de mots-clés pour cette adresse.",
    'zugriff-fehlt': `Accès manquant. Une page de l'extension le demande${NBSP}; après l'autorisation, relancer la recherche.`,
    anmeldung: `{portal} demande une connexion. Cela demande une étape à part${NBSP}: ouvrir la page soi-même, puis relancer la recherche.`,
    pruefung: `{portal} demande une vérification (CAPTCHA). Cela demande une étape à part${NBSP}: ouvrir la page soi-même, puis relancer la recherche.`,
    weiterleitung: "{portal} redirige vers une autre page ({host}), par exemple vers une connexion. La recherche s'arrête ici. Si c'est la bonne page, merci d'en saisir l'adresse.",
  }),
  status: Object.freeze({
    server: 'Le site de {portal} a un problème en ce moment (erreur {code}).',
    tooMany: "{portal} n'accepte plus de demandes pour l'instant (erreur 429).",
    refused: '{portal} a refusé la demande (erreur {code}).',
    notFound: "{portal} n'a pas trouvé la page (erreur {code}).",
    other: "{portal} a répondu avec l'erreur {code}.",
  }),
  interrupted: 'La recherche a été interrompue. Ce qui avait déjà été trouvé est là.',
  setAside: "suspendu – renvoie les mêmes offres pour chaque recherche. L'app réessaiera à la prochaine recherche.",
});

export const ENGLISH_NOTES = Object.freeze({
  notes: Object.freeze({
    abgebrochen: 'Search cancelled.',
    rueckfall: 'The thorough search did not work this time. Only ads containing the search term exactly were found.',
    'beruf-unbekannt': '{portal} does not know the occupation “{wert}” by this name.',
    'ort-unbekannt': '{portal} does not know the place “{wert}”.',
    'aeltere-app': 'The extension is newer than the app, so it does not search jobscout24 this time. It works again after the next update of the app.',
    unbekannt: "One search didn't work.",
    spaeter: byCount('{anzahl} more new ad comes up in the next search.', '{anzahl} more new ads come up in the next search.'),
    'ohne-text': byCount('{anzahl} ad without readable text.', '{anzahl} ads without readable text.'),
    'nicht-geladen': byCount('{anzahl} ad not loaded, it comes back in the next search.', '{anzahl} ads not loaded, they come back in the next search.'),
    ausgesetzt: '{portal} is currently returning the same jobs for every search. So the app does not search there for now; the other portals carry on as usual.',
    'seite-spaeter': byCount('{anzahl} ad follows in the next search.', '{anzahl} ads follow in the next search.'),
    ausgelassen: byCount('{anzahl} search skipped (at most {hoechstens}).', '{anzahl} searches skipped (at most {hoechstens}).'),
    'nichts-gefunden': 'No jobs were found here. Please open the page with the open jobs in the browser and enter its address.',
    'ohne-begriffe': 'The search profile has no search terms for this address.',
    'zugriff-fehlt': 'Access is missing. A page of the extension asks for it; search again after allowing it.',
    anmeldung: '{portal} asks for a sign-in. That needs a step of its own: open the page yourself, then search again.',
    pruefung: '{portal} asks for a check (CAPTCHA). That needs a step of its own: open the page yourself, then search again.',
    weiterleitung: '{portal} redirects to another page ({host}), for example to a sign-in. The search stops here. If that is the right page, please enter its address.',
  }),
  status: Object.freeze({
    server: 'The {portal} site is having a problem right now (error {code}).',
    tooMany: "{portal} isn't accepting more requests right now (error 429).",
    refused: '{portal} refused the request (error {code}).',
    notFound: "{portal} couldn't find the page (error {code}).",
    other: '{portal} answered with error {code}.',
  }),
  interrupted: 'The search was interrupted. What was already found is there.',
  setAside: 'set aside – returns the same jobs for every search. The app tries again at the next search.',
});
