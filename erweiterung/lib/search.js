// One search run: plan from the app, per portal a background tab, result lists, screening by the app,
// full texts of the new hits, hits to the app, summary. Only started by the person (popup or app page).

// What happened is stored as codes (`notizen`, run-notes.js, #547); only a text the app wrote stays text, in `problem`.
import { ADAPTERS, buildQueries, chunks, hitKey, pagesOf, placeOf } from './queries.js';
import { followKey, searchSites } from './sites.js';
import { NOTE, distinct, note, queryNote } from './run-notes.js';
import { REASONS, reasonOf, screen, stopIfCancelled } from './steps.js';

export const DELAY_MS = 600; // between requests to a portal, to stay gentle
// G43: per portal at most this many searches in a row, then a longer pause; the plan of the app may set both.
export const STAGE_SIZE = 30;
export const STAGE_PAUSE_S = 60;
const PAUSE_SLICE_S = 5; // G43: the progress line changes at least this often
export const SEND_SIZE = 10;
export const AGE_MARGIN_DAYS = 2; // G123: a date-sorted query reads this many days past the last run
const COMMON = 'portals/common.js';

/** The scripts of the portal, and with „Zuschauen“ the message that the browser is being steered (again after each page). */
async function loadPortal(portal, plan, tab, deps) {
  await deps.browser.inject(tab, [COMMON, ADAPTERS[portal].file]);
  if (plan.zuschauen) await deps.browser.showWatching(tab, portal);
}

/** A changed page ends the portal's run (#498): its remaining searches would only meet the same page. */
function changedError(message) {
  return Object.assign(new Error(message), { changed: true });
}

// #498: a portal that ignores term or place answers every search alike, so the run sets it aside (`ausgesetzt`). The
// app adds from when the next run catches up, as for every portal with a problem.
const repeatedError = () => Object.assign(new Error('same hits'), { repeated: true });

/**
 * Whether this search found exactly the hits of an earlier one on the portal, and else notes them. Only a full list
 * counts: two searches with few or no hits may well find the same ads.
 */
function repeatsEarlier(seen, listed) {
  if (!listed.full || !listed.keys.size) return false;
  const fingerprint = [...listed.keys].sort().join('\n');
  if (seen.has(fingerprint)) return true;
  seen.add(fingerprint);
  return false;
}

// G124: the portal's own search failed and a page came from its plainer one, which finds fewer ads (NOTE.fallback).
// The reason stays out of the line; support finds it in the log of the extension's service worker.

/** For portals that fill their list in the page: the tab goes to the list of this query, adapters loaded anew. */
async function openResults(portal, plan, query, tab, deps) {
  const target = await deps.browser.run(tab, portal, 'searchUrl', [query]);
  if (!target.ok) return target;
  await deps.browser.navigate(tab, target.value);
  await loadPortal(portal, plan, tab, deps);
  return target;
}

/**
 * Whether a date-sorted list has gone past the last run (G123): its oldest regular ad is older than the query's
 * days plus a margin, so the pages after it hold only older ads. A page without an age, or a query without days,
 * never stops. The margin covers ads dated a day late and a run that ended just before midnight.
 */
function pastLastRun(portal, query, page) {
  if (!ADAPTERS[portal].dateSorted) return false;
  if (!Number.isFinite(query.maxAge) || !Number.isFinite(page.oldest)) return false;
  return page.oldest > query.maxAge + AGE_MARGIN_DAYS;
}

/** The hit with the query that found it (G103); a hit found by several queries keeps them all, each once. */
function withQuery(earlier, hit, asked) {
  const queries = earlier?.abfragen || [];
  const known = queries.some((q) => q.stichwort === asked.stichwort && q.ort === asked.ort);
  return { ...hit, abfragen: known ? queries : [...queries, asked] };
}

/**
 * One query, page by page; the note of the problem it ran into (#547), or null. `position` says where it stands in the
 * stages. Its own words go only to the log of the service worker.
 * A query that ran to its end goes into `log` with the hits its list had, none too (G103). `listed` gets the keys of
 * its hits and whether its first page was full (#498).
 */
async function searchOne(portal, plan, query, tab, found, position, deps, log, listed) {
  if (ADAPTERS[portal].opensPages) {
    stopIfCancelled(deps);
    const opened = await openResults(portal, plan, query, tab, deps);
    await deps.sleep(DELAY_MS);
    if (!opened.ok) {
      if (opened.changed) throw changedError(opened.fehler);
      return failedQuery(portal, opened, query);
    }
  }
  const place = placeOf(query);
  const where = place ? { ort: place } : {};
  const asked = { stichwort: query.keyword, ort: place };
  let count = 0;
  let fallback = '';
  const pages = pagesOf(query, plan);  // a jobscout24 region search reads more (G107)
  for (let page = 1; page <= pages; page += 1) {
    stopIfCancelled(deps);
    deps.report({ portal, phase: 'suche', stichwort: query.keyword, ...where, seite: page, gefunden: found.size, ...position });
    const result = await deps.browser.run(tab, portal, 'list', [query, page]);
    await deps.sleep(DELAY_MS);
    if (!result.ok) {
      if (result.changed) throw changedError(result.fehler);
      return failedQuery(portal, result, query);
    }
    for (const hit of result.value.hits) {
      found.set(hitKey(hit), withQuery(found.get(hitKey(hit)), hit, asked));
      listed.keys.add(hitKey(hit));
    }
    count += result.value.hits.length;
    if (page === 1) listed.full = Boolean(result.value.more);
    if (result.value.fallback && !fallback) {
      fallback = result.value.fallback;
      console.warn(`${portal}: semantic search failed, page ${page} came from the classic API: ${fallback}`);
    }
    if (!result.value.more || pastLastRun(portal, query, result.value)) break;
  }
  log.push({ ...asked, treffer: count });
  return fallback ? note(NOTE.fallback) : null;
}

function failedQuery(portal, result, query) {
  console.warn(`${portal}: a search failed: ${result.fehler}`);
  return queryNote(result, query);
}

/**
 * The longer pause before a stage, in slices: each slice reports the time left, so the progress moves and a
 * cancel takes effect within a slice.
 */
async function stagePause(portal, stage, stages, seconds, deps) {
  for (let left = seconds; left > 0; left -= PAUSE_SLICE_S) {
    stopIfCancelled(deps);
    deps.report({ portal, phase: 'pause', etappe: stage, etappen: stages, sekunden: left });
    await deps.sleep(Math.min(PAUSE_SLICE_S, left) * 1000);
  }
}

/**
 * Every query of the portal (G43), never all at once: stages of at most the plan's size, a longer pause between them.
 * Each hit goes into `found` as it comes, so a portal that stops later still counts what it found (#555).
 */
async function listAll(portal, plan, tab, deps, log, found) {
  const { queries, problem: unsearched, notizen: notSearchable } = buildQueries(portal, plan);
  // #462: what the portal cannot search makes the run no success, even when no query runs at all
  const notes = [...(notSearchable || [])];
  const size = plan.etappe_abfragen || STAGE_SIZE;
  const stages = chunks(queries, size);
  const seen = new Set();
  for (const [index, stage] of stages.entries()) {
    if (index > 0) await stagePause(portal, index + 1, stages.length, plan.etappe_pause_sekunden ?? STAGE_PAUSE_S, deps);
    for (const [offset, query] of stage.entries()) {
      const position = { nummer: index * size + offset + 1, abfragen: queries.length, etappe: index + 1, etappen: stages.length };
      const listed = { keys: new Set(), full: false };
      notes.push(await searchOne(portal, plan, query, tab, found, position, deps, log, listed));
      if (repeatsEarlier(seen, listed)) throw repeatedError();
    }
  }
  // The same problem on every query, like a fallback for the whole run, is said once.
  const said = distinct(notes.filter(Boolean));
  return { problem: unsearched || '', notizen: said, fellBack: said.some((item) => item.code === NOTE.fallback) };
}

/** Hits to the app; `taken` counts them and what the app took as new, so a stop later still says so (#555). */
async function post(hits, deps, taken) {
  if (!hits.length) return;
  const answer = await deps.app.request('POST', '/api/suche/treffer', { treffer: hits });
  taken.sent += hits.length;
  taken.neu += answer.neu;
  hits.forEach((hit) => taken.posted.add(hitKey(hit)));
}

/**
 * Full texts, then the hits to the app. An ad that did not load (e.g. too many requests) is not sent, so the
 * next search tries again; an ad whose page has no readable text is sent without text. A part read but not yet sent
 * waits in `taken.read`, so a stop while reading still sends it with its texts (#576).
 */
async function sendWithTexts(portal, hits, tab, deps, taken) {
  let missing = 0;
  let failed = 0;
  let done = 0;
  for (const part of chunks(hits, SEND_SIZE)) {
    for (const hit of part) {
      stopIfCancelled(deps);
      deps.report({ portal, phase: 'texte', fertig: done, von: hits.length });
      done += 1;
      const result = await deps.browser.run(tab, portal, 'details', [hit]);
      await deps.sleep(DELAY_MS);
      if (!result.ok) {
        if (result.changed) throw changedError(result.fehler);
        failed += 1;
        continue;
      }
      if (!result.value.text) missing += 1;
      taken.read.push({ ...hit, text: result.value.text || '' });
    }
    await post(taken.read, deps, taken);
    taken.read = [];
  }
  return { missing, failed };
}

/**
 * #576: after a stop, the wanted hits found so far still go to the app, within the run's limit of texts. One whose
 * text was not read, or did not load, goes without text, like an ad without readable text; the app loads it later
 * (G37). The portal's tab is not used again. False when the app could not take them.
 */
async function sendAfterStop(portal, plan, found, deps, taken) {
  try {
    const wanted = taken.wanted || await screen(found, deps.app);
    const limit = plan.max_texte || wanted.length;
    const read = new Map(taken.read.map((hit) => [hitKey(hit), hit]));
    const rest = wanted.slice(0, limit).filter((hit) => !taken.posted.has(hitKey(hit)))
      .map((hit) => read.get(hitKey(hit)) || { ...hit, text: '' });
    for (const part of chunks(rest, SEND_SIZE)) await post(part, deps, taken);
    return true;
  } catch (error) {
    console.warn(`${portal}: hits found before the stop did not reach the app: ${error.message}`);
    return false;
  }
}

/** Search one portal; problems end up in the summary instead of stopping the run. */
export async function searchPortal(portal, plan, deps) {
  // The queries that ran stay in the summary also when the portal stops later on (G103).
  const log = [];
  const found = new Map();
  // what went to the app, and what the run screened and read but has not sent yet
  const taken = { sent: 0, neu: 0, posted: new Set(), wanted: null, read: [] };
  const summary = { treffer: 0, neu: 0, problem: '', notizen: [], abfragen: log };
  const adapter = ADAPTERS[portal];
  if (!adapter) return { ...summary, grund: REASONS.unknown };
  let tab = null;
  try {
    tab = await deps.browser.openTab(adapter.start, Boolean(plan.zuschauen));
    await loadPortal(portal, plan, tab, deps);
    const { problem, notizen, fellBack } = await listAll(portal, plan, tab, deps, log, found);
    const wanted = await screen(found, deps.app);
    taken.wanted = wanted;
    const limit = plan.max_texte || wanted.length;
    const later = Math.max(0, wanted.length - limit);
    const { missing, failed } = await sendWithTexts(portal, wanted.slice(0, limit), tab, deps, taken);
    const counted = [[NOTE.later, later], [NOTE.unreadable, missing], [NOTE.notLoaded, failed]]
      .filter(([, anzahl]) => anzahl).map(([code, anzahl]) => note(code, { anzahl }));
    // `rueckfall` lets the popup say that the next run catches up; the app keeps counts, problem and notes.
    const fallback = fellBack ? { rueckfall: true } : {};
    return { ...summary, ...fallback, treffer: found.size, neu: taken.neu, problem, notizen: [...notizen, ...counted] };
  } catch (error) {
    // #576: a stop still sends what the portal found so far; a portal set aside (#498) sends nothing, as in a full run
    const reached = error.repeated ? taken.sent > 0 : await sendAfterStop(portal, plan, found, deps, taken);
    // #555: a stop keeps what the portal found so far and what the app took as new, never «0 gefunden»; hits the app
    // could not take are `nicht_uebernommen`, so the popup does not say «0 neu» as if the app knew them all
    const dropped = found.size > 0 && !reached && taken.sent === 0 ? { nicht_uebernommen: true } : {};
    const sofar = { ...summary, treffer: found.size, neu: taken.neu, ...dropped };
    // Closing the tab is a way to cancel too: then the error is only about the tab being gone.
    if (error.cancelled || deps.cancelled?.()) return { ...sofar, notizen: [note(NOTE.cancelled)] };
    // `ausgesetzt` lets the popup word it as a portal set aside; the app gets the note (#498)
    if (error.repeated) return { ...sofar, ausgesetzt: true, notizen: [note(NOTE.setAside)] };
    return { ...sofar, grund: reasonOf(portal, error) };
  } finally {
    if (tab !== null) await deps.browser.closeTab(tab).catch(() => {});
  }
}

/** The whole run. Errors before the first portal (no app, no search profile) are thrown. */
export async function runSearch(deps) {
  const { plan } = await deps.app.request('GET', '/api/suche/plan');
  if (deps.access) await followKey(plan, deps.access);
  const portals = {};
  for (const portal of plan.portale) {
    if (deps.cancelled?.()) break;
    portals[portal] = await searchPortal(portal, plan, deps);
  }
  const all = { ...portals, ...(deps.cancelled?.() ? {} : await searchSites(plan, deps)) };
  await deps.app.request('POST', '/api/suche/abschluss', { portale: all });
  return { portale: all, hinweise: plan.hinweise || [], abgebrochen: Boolean(deps.cancelled?.()) };
}
