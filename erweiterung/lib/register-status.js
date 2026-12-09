// The stages of the register by the names the app gives them (#547): the app sends a job's stage as stored, in German,
// and the popup names it in its language with the app's own words, the text sets status.* of
// bewerbungen/sprachen/*.json that the list Bewerbungen uses (tests/popup-languages.test.mjs holds them equal).
// German, and a stage from a newer app, stay as stored, as in the app. No DOM.

const STAGE_NAMES = Object.freeze({
  Gemerkt: { fr: 'Mise de côté', en: 'Saved' },
  Bewerben: { fr: 'À postuler', en: 'To apply' },
  Beworben: { fr: 'Envoyée', en: 'Applied' },
  'Gespräch': { fr: 'Entretien', en: 'Interview' },
  Absage: { fr: 'Refus', en: 'Rejection' },
  Zusage: { fr: 'Réponse positive', en: 'Offer' },
  Verworfen: { fr: 'Écartée', en: 'Discarded' },
  'Zurückgezogen': { fr: 'Retirée', en: 'Withdrawn' },
});

/** A stage of the register in `language` (fr, en); anything else as stored. */
export function stageName(status, language) {
  if ((language !== 'fr' && language !== 'en') || !Object.hasOwn(STAGE_NAMES, status)) return status;
  return STAGE_NAMES[status][language];
}
