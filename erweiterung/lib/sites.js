// Further sites the person named (MIN-348): no adapter, the AI of the app reads the list from the page's text.
// The person enters only an address (MIN-387): the search uses the search form of that page if it finds one.
// Only with an own API key, only after the person started the search. Sign-ins and checks stay with the person:
// a page that asks for one ends the search on that site. The text of a page is data, nothing here acts on it.

import { chunks, hitKey } from './queries.js';
import { NOTE, note } from './run-notes.js';
import { reasonOf, screen, stopIfCancelled } from './steps.js';

export const MAX_SITE_QUERIES = 10; // pages per run on one site, the start page included
export const MAX_SITE_TEXTS = 30;
const SETTLE_MS = 1500; // lists of such pages often appear after the load event
const SITE_DELAY_MS = 3000; // gentler than on the portals: nobody agreed on anything with these sites
const SEND_SIZE = 10;
// What stops a site is a note with a code (run-notes.js, #547); a sign-in or a check, by the wall the page shows
const WALLS = Object.freeze({ anmeldung: NOTE.login, pruefung: NOTE.check });
const MAX_HOST = 100;

function searchTerms(plan) {
  return [...new Set([...(plan.stichworte || []), ...(plan.nischen || [])])];
}

function hasPlaceholders(site) {
  return /\{(begriff|ort)\}/.test(site.adresse);
}

/** Term × place of the plan, as far as the address has places for them. */
export function siteQueries(site, plan) {
  const terms = searchTerms(plan);
  const wantsTerm = site.adresse.includes('{begriff}');
  const wantsPlace = site.adresse.includes('{ort}');
  const places = wantsPlace && (plan.orte || []).length ? plan.orte : [''];
  const combos = wantsTerm
    ? terms.flatMap((keyword) => places.map((place) => ({ keyword, place })))
    : places.map((place) => ({ keyword: '', place }));
  const queries = combos.map(({ keyword, place }) => ({
    keyword,
    place,
    url: site.adresse.replaceAll('{begriff}', encodeURIComponent(keyword)).replaceAll('{ort}', encodeURIComponent(place)),
  }));
  return { queries: queries.slice(0, MAX_SITE_QUERIES), skipped: Math.max(0, queries.length - MAX_SITE_QUERIES) };
}

/**
 * The addresses for the search form of a page: the same as typing into it, without touching the page.
 * One place only, so the limit goes to the terms; in a search all over Switzerland none, hits near the home come first anyway.
 */
export function formQueries(form, plan) {
  const place = form.place && !plan.schweizweit ? (plan.orte || [])[0] : '';
  const queries = searchTerms(plan).map((keyword) => {
    const url = new URL(form.action);
    form.hidden.forEach(([name, value]) => url.searchParams.set(name, value));
    url.searchParams.set(form.term, keyword);
    if (place) url.searchParams.set(form.place, place);
    return { keyword, place, url: url.href };
  });
  const limit = MAX_SITE_QUERIES - 1;
  return { queries: queries.slice(0, limit), skipped: Math.max(0, queries.length - limit) };
}

/** Runs inside the tab through scripting.executeScript, so it must stay self-contained. */
export function readOpenPage() {
  const maxText = 30000;
  const maxLinks = 2000;
  const maxLinkText = 200;
  const visible = (element) => Boolean(element && element.offsetParent);
  const loginAddress = /\/(login|signin|sign-in|anmelden|authwall|checkpoint)\b/i;
  const checkTitle = /just a moment|nur einen moment|security check|sicherheitsprüfung|verify you are human/i;
  const termField = /(^|[^a-z])(q|query|keywords?|search|suche?n?|suchbegriff|begriff|stichw\w*|what|was|jobtitle|beruf|titel|title)([^a-z]|$)/i;
  const placeField = /(^|[^a-z])(l|where|wo|ort|location|city|place|plz|zip|region|standort)([^a-z]|$)/i;
  const notSearch = /log-?in|log-?out|sign-?in|sign-?out|anmeld|abmeld|newsletter|subscribe|abonn|kontakt|contact/i;
  const describe = (input) => [input.name, input.id, input.placeholder, input.getAttribute('aria-label')].filter(Boolean).join(' ');

  // Only forms that open a page with GET: the same as a link, nothing gets sent. A form without such fields is no search.
  const toSearchForm = (form) => {
    const action = form.getAttribute('action') || location.href;
    if ((form.getAttribute('method') || 'get').toLowerCase() !== 'get' || notSearch.test(action)) return null;
    const inputs = [...form.querySelectorAll('input')];
    if (inputs.some((input) => input.type === 'password')) return null;
    const fields = inputs.filter((input) => input.name && (input.type === 'search' || input.type === 'text'));
    const isPlace = (input) => placeField.test(describe(input));
    const term = fields.find((input) => termField.test(describe(input)) && !isPlace(input))
      || fields.find((input) => input.type === 'search' && !isPlace(input));
    if (!term) return null;
    const url = new URL(action, location.href);
    if (url.protocol !== 'https:' || url.port) return null;
    const hidden = inputs.filter((input) => input.type === 'hidden' && input.name).slice(0, 20);
    return {
      action: `${url.origin}${url.pathname}`,
      term: term.name,
      place: fields.find((input) => input !== term && isPlace(input))?.name || '',
      hidden: hidden.map((input) => [input.name, String(input.value || '').slice(0, 200)]),
    };
  };
  const main = document.querySelector('main, [role="main"]');
  const links = new Map();
  // The main part first: on larger sites menus and footers would use up the limit of the app.
  const inMain = main?.querySelectorAll ? [...main.querySelectorAll('a[href]')] : [];
  for (const link of [...inMain, ...document.querySelectorAll('a[href]')].slice(0, maxLinks)) {
    const text = (link.innerText || link.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, maxLinkText);
    if (text && /^https:/.test(link.href) && !links.has(link.href)) links.set(link.href, { text, href: link.href });
  }
  let wall = '';
  if (loginAddress.test(new URL(location.href).pathname) || visible(document.querySelector('input[type="password"]'))) wall = 'anmeldung';
  else if (checkTitle.test(document.title || '') || visible(document.querySelector('iframe[src*="captcha"], .g-recaptcha, .h-captcha, .cf-turnstile, #captcha, #challenge-form'))) wall = 'pruefung';
  return {
    title: (document.title || '').slice(0, 300),
    text: ((main && main.innerText) || document.body?.innerText || '').slice(0, maxText),
    links: [...links.values()],
    wall,
    host: location.hostname,
    searchForm: [...document.querySelectorAll('form')].map((form) => {
      try {
        return toSearchForm(form);
      } catch {
        return null; // an action that is no address
      }
    }).find(Boolean) || null,
  };
}

function onSite(page, site) {
  return !page.host || page.host === site.portal || page.host.endsWith(`.${site.portal}`);
}

/** Why this page cannot be used, or null: a login, a check, or a redirect, whose text would not belong to the site. */
function pageProblem(page, site) {
  if (page.wall) return note(WALLS[page.wall] || NOTE.login);
  if (!onSite(page, site)) return note(NOTE.redirect, { host: String(page.host).slice(0, MAX_HOST) });
  return null;
}

/** A tab that starts on the first query's page. */
function pageOpener(plan, site, deps) {
  let tab = null;
  return {
    tab: () => tab,
    async go(url) {
      if (tab === null) tab = await deps.browser.openTab(url, Boolean(plan.zuschauen));
      else await deps.browser.navigate(tab, url);
      if (plan.zuschauen) await deps.browser.showWatching(tab, site.portal);
      await deps.sleep(SETTLE_MS);
      return deps.browser.readOpen(tab);
    },
  };
}

/** One page into the list of hits; returns what stops this site, or ''. */
async function visit({ url, keyword, place }, site, found, pages, deps) {
  stopIfCancelled(deps);
  const where = place ? { ort: place } : {};
  deps.report({ portal: site.portal, phase: 'suche', stichwort: keyword || site.portal, ...where, seite: 1, gefunden: found.size });
  const page = await pages.go(url);
  const stop = pageProblem(page, site);
  if (stop) return { stop };
  try {
    const answer = await deps.app.request('POST', '/api/suche/seite-lesen', { portal: site.portal, titel: page.title, text: page.text, links: page.links });
    for (const hit of answer.treffer) found.set(hitKey(hit), hit);
  } catch (error) {
    // Only the app's own message, in the app language, is shown; any other text becomes a code (#520)
    return error.appMessage ? { problem: error.message } : { grund: reasonOf(site.portal, error) };
  }
  await deps.sleep(SITE_DELAY_MS);
  return { page };
}

/** The notes of the queries, the app's own message as `problem`; `grund` when one ended the site early. */
async function runQueries({ queries, skipped }, site, found, pages, deps) {
  const notes = skipped ? [note(NOTE.skipped, { anzahl: skipped, hoechstens: queries.length })] : [];
  for (const query of queries) {
    const { stop, problem, grund } = await visit(query, site, found, pages, deps);
    if (grund) return { notes, grund };
    if (stop) return { notes: [...notes, stop] };
    if (problem) return { notes, problem };
  }
  return { notes };
}

/** Only the address: the page itself, then its search form, if that stays on the site. */
async function listFromAddress(site, plan, found, pages, deps) {
  const { page, stop, problem, grund } = await visit({ url: site.adresse, keyword: '' }, site, found, pages, deps);
  if (grund) return { notes: [], grund };
  if (stop) return { notes: [stop] };
  if (problem) return { notes: [], problem };
  const form = page.searchForm;
  if (!form || !onSite({ host: new URL(form.action).hostname }, site)) return { notes: [] };
  return runQueries(formQueries(form, plan), site, found, pages, deps);
}

/** The hits of the site's list pages go into `found` as they come, so a stop later keeps them (#589). */
async function listAll(site, plan, found, pages, deps) {
  if (!hasPlaceholders(site)) return { found, ...(await listFromAddress(site, plan, found, pages, deps)) };
  const planned = siteQueries(site, plan);
  if (!planned.queries.length) return { found, notes: [note(NOTE.noTerms)] };
  return { found, ...(await runQueries(planned, site, found, pages, deps)) };
}

/** A fixed list can hold anything: what fits the search goes first, so the limit of texts takes those. */
function fittingFirst(hits, plan) {
  const terms = searchTerms(plan).map((term) => term.toLowerCase());
  const fits = (hit) => terms.some((term) => String(hit.stelle || '').toLowerCase().includes(term));
  return [...hits.filter(fits), ...hits.filter((hit) => !fits(hit))];
}

/** Hits to the app; `taken` counts them and what the app took as new, so a stop later still says so (#589). */
async function post(hits, deps, taken) {
  if (!hits.length) return;
  const answer = await deps.app.request('POST', '/api/suche/treffer', { treffer: hits });
  taken.sent += hits.length;
  taken.neu += answer.neu;
  hits.forEach((hit) => taken.posted.add(hitKey(hit)));
}

/**
 * Full texts, then the hits to the app. A part read but not yet sent waits in `taken.read`, so a stop while reading
 * still sends it with its texts (#589). Returns the note of a page that stopped the reading, or null.
 */
async function sendTexts(site, wanted, pages, deps, taken) {
  let done = 0;
  let missing = 0;
  for (const part of chunks(wanted, SEND_SIZE)) {
    for (const hit of part) {
      stopIfCancelled(deps);
      deps.report({ portal: site.portal, phase: 'texte', fertig: done, von: wanted.length });
      done += 1;
      const page = await pages.go(hit.link);
      await deps.sleep(SITE_DELAY_MS);
      const stopped = pageProblem(page, site);
      if (stopped) return { missing, stopped };
      if (!page.text) missing += 1;
      taken.read.push({ ...hit, text: page.text || '' });
    }
    await post(taken.read, deps, taken);
    taken.read = [];
  }
  return { missing, stopped: null };
}

/**
 * #589, as #576 for portals: the wanted hits found before a stop that have not reached the app, within the run's limit
 * of texts. One read goes with its text; one not read goes without, like an ad without readable text. The site's
 * pages are not opened again.
 */
async function sendRest(found, plan, deps, taken) {
  const wanted = taken.wanted || fittingFirst(await screen(found, deps.app), plan);
  const read = new Map(taken.read.map((hit) => [hitKey(hit), hit]));
  const rest = wanted.slice(0, MAX_SITE_TEXTS).filter((hit) => !taken.posted.has(hitKey(hit)))
    .map((hit) => read.get(hitKey(hit)) || { ...hit, text: '' });
  taken.read = [];
  for (const part of chunks(rest, SEND_SIZE)) await post(part, deps, taken);
}

/** After an error: the hits found so far still go to the app; false when the app could not take them. */
async function sendAfterStop(site, plan, found, deps, taken) {
  try {
    await sendRest(found, plan, deps, taken);
    return true;
  } catch (error) {
    console.warn(`${site.portal}: hits found before the stop did not reach the app: ${error.message}`);
    return false;
  }
}

/** The summary of a site that stopped with an error: what it found and the app took, never «0 gefunden» (#589). */
async function stoppedSummary(site, plan, error, found, deps, taken) {
  const reached = await sendAfterStop(site, plan, found, deps, taken);
  // hits the app could not take are `nicht_uebernommen`, so the popup does not say «0 neu» as if the app knew them all
  const dropped = found.size > 0 && !reached && taken.sent === 0 ? { nicht_uebernommen: true } : {};
  const sofar = { treffer: found.size, neu: taken.neu, problem: '', notizen: [], ...dropped };
  if (error.cancelled || deps.cancelled?.()) return { ...sofar, notizen: [note(NOTE.cancelled)] };
  // Only the app's own message, in the app language, stays text (#520)
  if (error.appMessage) return { ...sofar, problem: `${site.portal}: ${error.message}` };
  return { ...sofar, grund: reasonOf(site.portal, error) };
}

/** Search one further site; problems end up in the summary. */
export async function searchSite(site, plan, deps) {
  const pages = pageOpener(plan, site, deps);
  const found = new Map();
  // what went to the app, and what the run screened and read but has not sent yet
  const taken = { sent: 0, neu: 0, posted: new Set(), wanted: null, read: [] };
  try {
    const { notes, problem = '', grund } = await listAll(site, plan, found, pages, deps);
    taken.wanted = fittingFirst(await screen(found, deps.app), plan);
    const left = taken.wanted.length - MAX_SITE_TEXTS;
    const { missing, stopped } = await sendTexts(site, taken.wanted.slice(0, MAX_SITE_TEXTS), pages, deps, taken);
    if (stopped) await sendRest(found, plan, deps, taken);
    const nothing = !found.size && !notes.length && !problem && !grund ? note(NOTE.nothingFound) : null;
    const notizen = [...notes, nothing, stopped, missing ? note(NOTE.unreadable, { anzahl: missing }) : null,
      left > 0 ? note(NOTE.siteLater, { anzahl: left }) : null].filter(Boolean);
    return { treffer: found.size, neu: taken.neu, problem, notizen, ...(grund ? { grund } : {}) };
  } catch (error) {
    return await stoppedSummary(site, plan, error, found, deps, taken);
  } finally {
    if (pages.tab() !== null) await deps.browser.closeTab(pages.tab()).catch(() => {});
  }
}

/** All further sites of the plan. The browser only asks for the access after a click: without it, one page explains. */
export async function searchSites(plan, deps) {
  const sites = plan.weitere_seiten || [];
  if (!sites.length) return {};
  if (!(await deps.browser.hasAllPages())) {
    await deps.browser.askAllPages();
    return Object.fromEntries(sites.map((site) => [site.portal, { treffer: 0, neu: 0, problem: '', notizen: [note(NOTE.noAccess)] }]));
  }
  const results = {};
  for (const site of sites) {
    if (deps.cancelled?.()) break;
    results[site.portal] = await searchSite(site, plan, deps);
  }
  return results;
}

/**
 * The access to all pages goes with the key. Forms may have asked for it without a key: it is only given back
 * when this extension has seen a key before, also when the app was not reachable at the moment of removing it.
 * `eigener_schluessel` is null when the keychain cannot tell (locked): that changes nothing. A failure here must not
 * stop a search; the next contact with the app tries again, because the mark is only cleared after giving back.
 */
export async function followKey(plan, access) {
  if (!plan) return;
  try {
    if (plan.eigener_schluessel === true) await access.remember();
    else if (plan.eigener_schluessel === false && await access.remembered()) await access.release();
  } catch {
    // see above
  }
}
