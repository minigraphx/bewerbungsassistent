// The words of the bars in English (#96), the same parts as the German ones in bar-text.js. English has no Sie or du,
// so the text set does not change a word. No DOM; tested in tests/page-languages.test.mjs.

import { dayOf } from './text-set.js';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const yoursToSend = () => 'Sending is up to you.';

function filledTitle(merged) {
  const fromAi = [];
  if (merged.entwuerfe) fromAi.push(`${count(merged.entwuerfe, 'draft', 'drafts')} by the AI`);
  if (merged.kiDateien) fromAi.push(`${count(merged.kiDateien, 'file', 'files')} assigned by the AI`);
  const first = `${count(merged.gefuellt, 'field', 'fields')} filled${fromAi.length ? `, of which ${fromAi.join(' and ')}` : ''}.`;
  const open = [`${merged.offen} open`];
  if (merged.einwilligungen) open.push(`${merged.einwilligungen} consent ${merged.einwilligungen === 1 ? 'box' : 'boxes'} to check yourself`);
  if (merged.ki) open.push('the AI is looking at open fields');
  return `${first} ${open.join(', ')}.`;
}

const loginBar = () => ({
  titel: 'This page needs a sign-in or an account.',
  text: 'That part is up to you. Filling in goes on afterwards.',
});

const noFormBar = () => ({
  titel: 'No form found here.',
  text: 'Open the form yourself and it will be filled in. Already sent? Then “Sent? Yes”.',
});

function newAddressBar(set, entry, host) {
  const names = [entry.firma, entry.stelle].filter(Boolean).join(', ');
  return {
    titel: `Application form found${names ? `: ${names}` : ''}.`,
    text: `New address: ${host}. The extension fills in what it knows. ${yoursToSend()}`,
  };
}

const folderText = () => 'The browser opens the file dialog. Choose this folder there:';

function sentBar(set, rav, now = new Date(), notes = []) {
  const next = rav ? 'Next step: enter it in Job-Room.' : 'Next step: wait for the reply. The app reminds you to follow up.';
  return { titel: `Recorded: applied on ${dayOf(now)}. The version sent is in the app.`, text: [next, ...notes].join(' ') };
}

const stoppedBar = () => ({ titel: 'Filling in stopped.', text: 'The values entered stay in the form.' });

const aiLimit = () => 'This tab has reached its limit of AI requests. Further fields are up to you.';

function ravEntryBar(set, position, total, entry) {
  const day = entry.beworben_am ? `, ${dayOf(new Date(`${entry.beworben_am}T12:00:00`))}` : '';
  return {
    titel: `Entry ${position} of ${total}: ${entry.firma}, ${entry.stelle}${day}.`,
    text: 'Check the entry. You sign in and save it yourself; that is how it goes to the RAV.',
  };
}

function watchingBar(set, portal) {
  return {
    titel: `Search running: ${portal}.`,
    text: "This tab belongs to the search right now. Please don't click anything or close it, or the search ends. You can keep working in another tab.",
  };
}

const UI = Object.freeze({
  sprache: 'en',
  knoepfe: Object.freeze({
    hier: 'Fill in here', nicht_hier: 'Not here', ordner: 'Show files in a folder', abgeschickt: 'Sent? Yes',
    stoppen: 'Stop filling in', suche_abbrechen: 'Cancel search', rav_ja: 'Entered? Yes', rav_ueberspringen: 'Skip',
    rav_stoppen: 'Finish', rav_formular: 'Go to form',
  }),
  legende: Object.freeze(['filled', 'open', 'confirm yourself', 'AI draft, please check']),
  kopieren: 'Copy folder path',
  kopiert: 'Copied',
  vonHand: 'Please select it by hand',
  pfadText: 'The browser opens the file dialog. Choose this folder there:',
  imDialog: 'Or drag the files from there into the form. In the file dialog this also helps: on Mac ⇧⌘G and paste the path, on Windows paste the path into the “File name” field.',
  nachOben: 'Move bar to top',
  nachUnten: 'Move bar to bottom',
  schliessen: 'Close bar',
});

const RAV = Object.freeze({
  waiting: 'Waiting for the job search efforts form…',
  noFormTitle: 'No form for the job search efforts.',
  noForm: 'Sign in to Job-Room if needed, then press “Go to form”. If it still does not appear, Job-Room has changed: please enter it by hand.',
  changed: 'The Job-Room form looks different than expected, so nothing was filled in. Please enter it by hand and save it yourself, or skip.',
  notRecorded: 'The entry is saved in Job-Room but not noted in the app:',
  failed: (firma, reason) => `${firma}: ${reason}`,
  noted: (firma) => `Noted: ${firma}.`,
  skipped: (firma) => `Skipped: ${firma}.`,
  next: (firma) => `Moving on to ${firma}…`,
  done: (entered, skipped) => ({ titel: `Done: ${entered} entered, ${skipped} skipped.`, text: 'The overview in the app shows it.' }),
});

export const ENGLISH = Object.freeze({
  yoursToSend, filledTitle, loginBar, noFormBar, newAddressBar, folderText, sentBar, stoppedBar, aiLimit, ravEntryBar,
  watchingBar, ui: UI, rav: RAV,
});
