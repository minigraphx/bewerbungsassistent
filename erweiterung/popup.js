// Popup of the extension (design: Erweiterung-Popups, MIN-369): connection to the app, the search with its last result
// or its progress per portal, the ad of the open page. Texts follow the setup of the app (popup-view.js); the words of
// «App öffnen» follow the app's language (start-words.js, #409).
import { describePlan, describeRun } from './lib/progress.js';
import { lastSearch, portalRows, textSet, words } from './lib/popup-view.js';
import { popupWords } from './lib/popup-words.js';
import { START_KEY, openLink, startView } from './lib/app-start.js';
import { browserName } from './lib/local-app.js';
import { LINK_SYSTEMS, newLinkCode } from './lib/link-pairing.js';
import { popupLanguage, startWords, systemHint } from './lib/start-words.js';
import { CODE_VIEW_KEY, codeOffer, readCode, reopens } from './lib/code-input.js';
import { lockPage, showOpenPage } from './page-panel.js';

const $ = (id) => document.getElementById(id);
const CODE_DONE_MS = 2000; // «Verbunden. …» stays this long, then the popup is as usual (step 15)
const INTRO_WORDS = { linux: 'linuxCode', unsicher: 'linkUnsafe' }; // the line above the view (steps 14 and 19)
let plan = null;
let codeInstead = false; // unpaired under Linux: «Verbinden» opens the view instead of a link
let appRunning = false;
let connected = false;
// What «App öffnen» opens and in which language the popup speaks: both from the last answer of the worker
let link = { browser: browserName(), pair: false, os: '' };
let said = null;

function browserLanguage() {
  return chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : '';
}

// The language the popup speaks, also for a portal's line after a run (#520)
let spoken = 'de';

function wordsFor(answer) {
  spoken = popupLanguage(answer && answer.sprache, browserLanguage());
  showFixedWords();
  return startWords(spoken, (answer && answer.browser) || link.browser);
}

/** The words popup.html holds in German, in the popup's language (#547); the page says which (WCAG 3.1.1). */
function showFixedWords() {
  const said = popupWords(spoken);
  document.documentElement.lang = spoken;
  $('abbrechen').textContent = said.searchAbort;
  $('suchen').textContent = said.searchStart;
  $('seite-h').textContent = said.thisPage;
  $('seite-korrigieren').textContent = said.correct;
  $('seite-stelle-name').textContent = said.jobLabel;
  $('seite-firma-name').textContent = said.companyLabel;
  $('seite-fuss').textContent = said.ratingFoot;
  $('oeffnen').textContent = said.openHits;
}

async function system() {
  const info = await chrome.runtime.getPlatformInfo().catch((error) => {
    console.info('platform of the browser unknown:', error && error.message);
    return null;
  });
  return info ? info.os : '';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function setConnection(state, text) {
  $('verbindung').dataset.state = state;
  $('verbindung').textContent = text;
}

function showLine(run) {
  const last = lastSearch(run, new Date(), spoken);
  // Without the app nothing is known of the plan, and the notice above says what to do (#409)
  const line = last.text || (appRunning ? describePlan(plan, spoken).text : '');
  $('suche-zeile').textContent = line;
  $('suche-zeile').classList.toggle('fehler', last.problem);
}

function showRun(run) {
  const set = textSet(plan);
  const running = Boolean(run && run.zustand === 'laeuft');
  $('lauf').hidden = !running;
  $('suchen').hidden = running;
  $('suche-zeile').hidden = running;
  if (running) {
    const rows = portalRows(plan, run, spoken);
    $('balken').replaceChildren(...rows.map((row) => {
      const part = el('span');
      part.dataset.state = row.state;
      return part;
    }));
    $('portale').replaceChildren(...rows.map((row) => {
      const item = el('li');
      item.dataset.state = row.state;
      item.append(el('span', '', row.name), el('span', 'portal__state', row.text));
      return item;
    }));
    $('lauf-hinweis').textContent = rows.length ? words(set, spoken).keepBrowsing : describeRun(run, spoken).step;
    return;
  }
  showLine(run);
  const finished = run && run.zustand === 'fertig' ? describeRun(run, spoken) : { portals: [], hints: [] };
  const lines = [...finished.portals.filter((p) => p.problem), ...finished.hints.map((text) => ({ text }))];
  $('hinweise').replaceChildren(...lines.map((line) => {
    const item = el('li', line.level || '', line.text);
    if (line.lang) item.setAttribute('lang', line.lang);
    return item;
  }));
}

/** Title and text of the notice for an app that runs but does not know this extension (steps 8, 14, 19 and 20). */
function unpairedNotice(answer, view, os) {
  if (view === 'nicht-geklappt') return [said.linkFailed, ''];
  if (view === 'unsicher') return [said.unpairedTitle, said.linkUnsafe];
  if (answer.gekoppelt) return [said.keyRefusedTitle, said.keyRefused];
  return [said.unpairedTitle, os === 'linux' ? said.linuxCode : said.unpairedText];
}

/** The notice of steps 7, 8, 10, 14, 19 and 20: what stands, and the one button that opens the app's link. */
function showNotice(answer, os, view) {
  const unpaired = answer.zustand === 'nicht-gekoppelt';
  let [title, text] = unpaired ? unpairedNotice(answer, view, os) : [said.closedTitle, ''];
  if (view === 'wartet') [title, text] = [said.waiting, ''];
  if (view === 'still') [title, text] = [said.silent, systemHint(said, os)];
  $('fehlt-titel').textContent = title;
  $('fehlt-text').textContent = text;
  $('fehlt-warten').hidden = view !== 'wartet';
  $('verbinden').textContent = unpaired && view !== 'still' ? said.connectButton : said.openButton;
  $('fehlt-dialog').textContent = said.browserAsks;
  $('fehlt-immer').textContent = said.alwaysAllow;
}

/** Step 14: «Mit Code verbinden» last and quiet, or first with «Verbinden» second, or not at all. */
function showOffer(offer) {
  for (const id of ['mit-code-oben', 'mit-code']) $(id).textContent = said.codeButton;
  $('mit-code-oben').hidden = offer !== 'zuerst';
  $('mit-code').hidden = offer !== 'leise';
  $('verbinden').classList.toggle('zweitrangig', offer === 'zuerst');
}

async function codeViewSince() {
  const kept = await chrome.storage.session.get(CODE_VIEW_KEY).catch((error) => {
    console.info('time of the code view unknown:', error && error.message);
    return {};
  });
  return kept[CODE_VIEW_KEY];
}

/** The notice, or the view of step 15 when the state asks for it; a view already open keeps what is typed. */
async function showOfferOrView(answer, os, view) {
  const offer = codeOffer({
    zustand: answer.zustand, gekoppelt: Boolean(answer.gekoppelt), view, os, reopened: reopens(await codeViewSince(), Date.now()),
  });
  codeInstead = answer.zustand === 'nicht-gekoppelt' && os === 'linux';
  // «Verbinden» opens no link then, so the browser asks nothing
  $('fehlt-dialog').hidden = codeInstead;
  $('fehlt-immer').hidden = codeInstead;
  showOffer(offer.offer);
  const open = !$('code').hidden;
  if (offer.show === 'code' && open) {
    $('fehlt').hidden = true;
    return;
  }
  if (offer.show === 'code') {
    await openCodeView(offer.intro);
    return;
  }
  if (!(open && answer.zustand === 'nicht-gekoppelt')) $('code').hidden = true;
  $('fehlt').hidden = !$('code').hidden;
}

/** Without an app the search and the page stay in view, their buttons locked until the app answers (step 7). */
async function showClosed(answer) {
  connected = false;
  said = wordsFor(answer);
  const os = await system();
  link = { browser: answer.browser || link.browser, pair: answer.zustand === 'nicht-gekoppelt' || !answer.gekoppelt, os };
  setConnection('fehlt', said.notConnected);
  $('fuss').hidden = true;
  const view = startView(answer.start, Date.now());
  showNotice(answer, os, view);
  await showOfferOrView(answer, os, view);
  $('suche').hidden = false;
  $('suchen').disabled = true;
  showRun(answer.lauf || null);
  await showOpenPage(null, textSet(plan), { locked: true, spoken });
}

async function connect() {
  // While the popup checks, nothing may look as if the app answered (#409)
  setConnection('', (said || wordsFor(null)).checking);
  $('suchen').disabled = true;
  lockPage(true);
  const answer = await chrome.runtime.sendMessage({ art: 'status' }).catch(() => null);
  if (!answer || !answer.verbunden) {
    await showClosed(answer || { zustand: 'nicht-offen', gekoppelt: false, start: null, lauf: null });
    return;
  }
  connected = true;
  said = wordsFor(answer);
  plan = answer.plan;
  appRunning = Boolean(answer.app);
  const set = textSet(plan);
  setConnection('ok', said.connected);
  $('fehlt').hidden = true;
  $('code').hidden = true;
  $('fuss').hidden = false;
  $('suche').hidden = false;
  $('suche-titel').textContent = plan && plan.art === 'lehrstelle' ? describePlan(plan, spoken).button : words(set, spoken).title;
  // Not storage.session: a worker the browser stopped leaves „laeuft“ there; status() says what the page sees (#148).
  const run = answer.lauf || null;
  $('suchen').disabled = Boolean(run && run.zustand === 'laeuft');
  showRun(run);
  await showOpenPage(answer.app, set, { spoken });
}

$('suchen').addEventListener('click', async () => {
  $('suchen').disabled = true;
  const answer = await chrome.runtime.sendMessage({ art: 'suche-starten' });
  if (answer && answer.fehler) {
    $('suche-zeile').textContent = answer.fehler;
    $('suche-zeile').classList.add('fehler');
    $('suchen').disabled = false;
  }
});

$('abbrechen').addEventListener('click', async () => {
  $('abbrechen').disabled = true;
  $('lauf-hinweis').textContent = popupWords(spoken).stopping;
  await chrome.runtime.sendMessage({ art: 'suche-stoppen' }).catch(() => null);
});

// window.open, not a new tab: only a link from the popup lets the browser offer to always allow it (#404).
// The browser's dialog may close the popup, so the worker probes and keeps the outcome for the next one.
// Unpaired, the code goes into the link inside the click (#469), never under Linux, where the link becomes an
// argument every account can read; the worker gets the same code and keeps it in storage.session only.
$('verbinden').addEventListener('click', async () => {
  // Step 20 under Linux, where no link carries a code: «Verbinden» leads to the view of step 15
  if (codeInstead) {
    await openCodeView(null);
    return;
  }
  const code = link.pair && LINK_SYSTEMS.includes(link.os) ? newLinkCode() : null;
  window.open(openLink(link.browser, link.pair, code));
  $('fehlt-titel').textContent = (said || wordsFor(null)).waiting;
  $('fehlt-text').textContent = '';
  $('fehlt-warten').hidden = false;
  await chrome.runtime.sendMessage(code ? { art: 'app-warten', code } : { art: 'app-warten' }).catch((error) => {
    console.warn('app-warten not sent to the worker:', error && error.message);
  });
});

/** Step 15: the view with the field, empty and in focus; the time it opened lets it open again for 10 minutes. */
async function openCodeView(intro) {
  $('fehlt').hidden = true;
  $('code').hidden = false;
  $('code-hinweis').hidden = !intro;
  $('code-hinweis-titel').textContent = intro ? said.unpairedTitle : '';
  $('code-hinweis-text').textContent = intro ? said[INTRO_WORDS[intro]] : '';
  $('code-titel').textContent = said.codeButton;
  $('code-wo').textContent = said.codeWhere;
  $('code-label').textContent = said.codeLabel;
  $('code-verbinden').textContent = said.connectButton;
  $('code-abbrechen').textContent = said.codeCancel;
  // Under the Linux line the view is the only way to pair, so nothing to go back to
  $('code-abbrechen').hidden = intro === 'linux';
  $('code-pruefung-text').textContent = said.codeChecking;
  $('code-wo').hidden = false;
  $('code-form').hidden = false;
  $('code-erfolg').hidden = true;
  $('code-feld').value = '';
  codeMessage('');
  checking(false);
  $('code-feld').focus();
  await chrome.storage.session.set({ [CODE_VIEW_KEY]: Date.now() }).catch((error) => {
    console.info('the code view will not open again:', error && error.message);
  });
}

function checking(on) {
  $('code-pruefung').hidden = !on;
  $('code-verbinden').disabled = on;
  $('code-abbrechen').disabled = on;
  $('code-feld').readOnly = on;
}

/** The line under the field; while it stands, the field is marked invalid for screen readers. */
function codeMessage(text) {
  $('code-meldung').textContent = text;
  if (text) $('code-feld').setAttribute('aria-invalid', 'true');
  else $('code-feld').removeAttribute('aria-invalid');
}

/**
 * What is wrong goes under the field; the input stays for another look, the focus in the field. A spent code is
 * selected, so the new one replaces it.
 */
function codeProblem(text, { replace = false } = {}) {
  codeMessage(text);
  $('code-feld').focus();
  if (replace) $('code-feld').select();
}

async function forgetCodeView() {
  await chrome.storage.session.remove(CODE_VIEW_KEY).catch((error) => {
    console.info('the code view may open again:', error && error.message);
  });
}

async function showCodePaired() {
  setConnection('ok', said.connected);
  $('code-hinweis').hidden = true;
  $('code-wo').hidden = true;
  $('code-form').hidden = true;
  $('code-feld').value = '';
  $('code-erfolg').textContent = said.codeDone;
  $('code-erfolg').hidden = false;
  await forgetCodeView();
  setTimeout(connect, CODE_DONE_MS);
}

for (const id of ['mit-code', 'mit-code-oben']) $(id).addEventListener('click', () => openCodeView(null));

$('code-feld').addEventListener('input', () => codeMessage(''));

$('code-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const typed = readCode($('code-feld').value);
  if (!typed.code) {
    codeProblem(typed.fehler === 'laenge' ? said.codeLength.replace('{anzahl}', String(typed.anzahl)) : said.codeCharacters);
    return;
  }
  codeMessage('');
  checking(true);
  const answer = await chrome.runtime.sendMessage({ art: 'code-verbinden', code: typed.code }).catch((error) => {
    console.warn('code-verbinden not answered by the worker:', error && error.message);
    return null;
  });
  checking(false);
  if (answer && answer.stand === 'verbunden') {
    await showCodePaired();
    return;
  }
  const spent = Boolean(answer && answer.stand === 'gilt-nicht-mehr');
  codeProblem(spent ? said.codeSpent : said.codeNoMatch, { replace: spent });
});

$('code-abbrechen').addEventListener('click', async () => {
  $('code').hidden = true;
  $('fehlt').hidden = false;
  await forgetCodeView();
});

$('oeffnen').addEventListener('click', async () => {
  const answer = await chrome.runtime.sendMessage({ art: 'app-oeffnen' });
  if (answer && answer.fehler) {
    setConnection('fehlt', (said || wordsFor(null)).notConnected);
    $('fehlt').hidden = false;
    $('fehlt-titel').textContent = '';
    $('fehlt-text').textContent = answer.fehler;
  } else {
    window.close();
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return;
  // The worker found the app or gave up: show what stands now
  if (changes[START_KEY] && changes[START_KEY].newValue && changes[START_KEY].newValue.zustand !== 'wartet') connect();
  if (!changes.lauf) return;
  const run = changes.lauf.newValue;
  // A broken run may mean the app is gone: check at once, so the header never says «verbunden» beside the break
  if (run && run.zustand === 'fehler') {
    connect();
    return;
  }
  $('suchen').disabled = !connected || Boolean(run && run.zustand === 'laeuft');
  $('abbrechen').disabled = false;
  showRun(run);
});

connect();
