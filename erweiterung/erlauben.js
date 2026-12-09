// The browser asks for the access only after a click on a page of the extension (MIN-346); design MIN-369.
// The words follow the setup of the app, which the service worker remembers when it reads the plan, and the app's
// language (#96), which it remembers when the app greets it.
import { permissionText } from './lib/permission-text.js';

const $ = (id) => document.getElementById(id);
const say = (text) => { $('meldung').textContent = text; };
const forSearch = new URLSearchParams(location.search).get('fuer') === 'suche';

function list(id, lines) {
  $(id).replaceChildren(...lines.map((line) => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
}

const { textsatz, sprache } = await chrome.storage.local.get(['textsatz', 'sprache']).catch(() => ({}));
const words = permissionText(forSearch ? 'suche' : 'formulare', textsatz, sprache);
document.documentElement.lang = words.page.sprache;
document.title = words.page.title;
$('tut-h').textContent = words.page.doesTitle;
$('nie-h').textContent = words.page.neverTitle;
$('erlauben').textContent = words.page.allow;
$('ablehnen').textContent = words.page.refuse;
$('frage').textContent = words.question;
$('text').textContent = words.text;
list('tut', words.does);
list('nie', words.never);
$('fuss').textContent = words.foot;

$('ablehnen').addEventListener('click', () => say(words.refused));

$('erlauben').addEventListener('click', async () => {
  try {
    const granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
    if (!granted) {
      say(words.refused);
      return;
    }
    if (forSearch) {
      say(words.page.allowedSearch);
      return;
    }
    const answer = await chrome.runtime.sendMessage({ art: 'bewerben-weiter' });
    if (answer && answer.fehler) {
      say(answer.fehler);
      return;
    }
    window.close();
  } catch (error) {
    say(words.page.failed(error.message));
  }
});
