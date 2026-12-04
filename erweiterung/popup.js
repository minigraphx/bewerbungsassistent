// Popup of the extension (design: Erweiterung-Popups, MIN-369): connection to the app, the search with its last result
// or its progress per portal, the ad of the open page. Texts follow the setup of the app (popup-view.js); the words of
// «App öffnen» follow the app's language (start-words.js, #409).
import { describePlan, describeRun } from './lib/progress.js';
import { lastSearch, portalRows, textSet, words } from './lib/popup-view.js';
import { START_KEY, openLink, startView } from './lib/app-start.js';
import { browserName } from './lib/local-app.js';
import { LINK_SYSTEMS, newLinkCode } from './lib/link-pairing.js';
import { popupLanguage, startWords, systemHint } from './lib/start-words.js';
import { lockPage, showOpenPage } from './page-panel.js';

const $ = (id) => document.getElementById(id);
let plan = null;
let appRunning = false;
let connected = false;
// What «App öffnen» opens and in which language the popup speaks: both from the last answer of the worker
let link = { browser: browserName(), pair: false, os: '' };
let said = null;

function browserLanguage() {
  return chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : '';
}

function wordsFor(answer) {
  const language = popupLanguage(answer && answer.sprache, browserLanguage());
  return startWords(language, (answer && answer.browser) || link.browser);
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
  const last = lastSearch(run);
  // Without the app nothing is known of the plan, and the notice above says what to do (#409)
  const line = last.text || (appRunning ? describePlan(plan).text : '');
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
    const rows = portalRows(plan, run);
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
    $('lauf-hinweis').textContent = rows.length ? words(set).keepBrowsing : describeRun(run).step;
    return;
  }
  showLine(run);
  const finished = run && run.zustand === 'fertig' ? describeRun(run) : { portals: [], hints: [] };
  const lines = [...finished.portals.filter((p) => p.problem), ...finished.hints.map((text) => ({ text }))];
  $('hinweise').replaceChildren(...lines.map((line) => el('li', line.problem ? 'fehler' : '', line.text)));
}

/** Title and text of the notice for an app that runs but does not know this extension (steps 8, 14, 19 and 20). */
function unpairedNotice(answer, view, os) {
  if (view === 'nicht-geklappt') return [said.linkFailed, ''];
  if (view === 'unsicher') return [said.unpairedTitle, said.linkUnsafe];
  if (answer.gekoppelt) return [said.keyRefusedTitle, said.keyRefused];
  return [said.unpairedTitle, os === 'linux' ? said.linuxCode : said.unpairedText];
}

/** The notice of steps 7, 8, 10, 14, 19 and 20: what stands, and the one button that opens the app's link. */
function showNotice(answer, os) {
  const view = startView(answer.start, Date.now());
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
  $('mit-code').textContent = said.codeButton;
}

/** Without an app the search and the page stay in view, their buttons locked until the app answers (step 7). */
async function showClosed(answer) {
  connected = false;
  said = wordsFor(answer);
  const os = await system();
  link = { browser: answer.browser || link.browser, pair: answer.zustand === 'nicht-gekoppelt' || !answer.gekoppelt, os };
  setConnection('fehlt', said.notConnected);
  $('fehlt').hidden = false;
  $('fuss').hidden = true;
  showNotice(answer, os);
  $('suche').hidden = false;
  $('suchen').disabled = true;
  showRun(answer.lauf || null);
  await showOpenPage(null, textSet(plan), { locked: true });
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
  $('fuss').hidden = false;
  $('suche').hidden = false;
  $('suche-titel').textContent = plan && plan.art === 'lehrstelle' ? describePlan(plan).button : words(set).title;
  // Not storage.session: a worker the browser stopped leaves „laeuft“ there; status() says what the page sees (#148).
  const run = answer.lauf || null;
  $('suchen').disabled = Boolean(run && run.zustand === 'laeuft');
  showRun(run);
  await showOpenPage(answer.app, set);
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
  $('lauf-hinweis').textContent = 'Die Suche hört nach dem laufenden Schritt auf.';
  await chrome.runtime.sendMessage({ art: 'suche-stoppen' }).catch(() => null);
});

// window.open, not a new tab: only a link from the popup lets the browser offer to always allow it (#404).
// The browser's dialog may close the popup, so the worker probes and keeps the outcome for the next one.
// Unpaired, the code goes into the link inside the click (#469), never under Linux, where the link becomes an
// argument every account can read; the worker gets the same code and keeps it in storage.session only.
$('verbinden').addEventListener('click', async () => {
  const code = link.pair && LINK_SYSTEMS.includes(link.os) ? newLinkCode() : null;
  window.open(openLink(link.browser, link.pair, code));
  $('fehlt-titel').textContent = (said || wordsFor(null)).waiting;
  $('fehlt-text').textContent = '';
  $('fehlt-warten').hidden = false;
  await chrome.runtime.sendMessage(code ? { art: 'app-warten', code } : { art: 'app-warten' }).catch((error) => {
    console.warn('app-warten not sent to the worker:', error && error.message);
  });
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
