// Which searches run per portal: keyword × place from the plan of the app.

/**
 * Portal → its adapter file and the page the search tab opens.
 * `dateSorted` (G123): the list comes newest first and each page reports its oldest regular ad, so a query may stop
 * paging once that ad is older than the last run. job-room filters by age on the server already.
 */
export const ADAPTERS = {
  'job-room': { file: 'portals/jobroom.js', start: 'https://www.job-room.ch/home/job-seeker' },
  'jobs.ch': { file: 'portals/jobsch.js', start: 'https://www.jobs.ch/de/', dateSorted: true },
  // Not date-sorted since the rebuilt site (#462): a search with a term comes by relevance only.
  jobscout24: { file: 'portals/jobscout24.js', start: 'https://www.jobscout24.ch/de/jobs/' },
  ictjobs: { file: 'portals/ictjobs.js', start: 'https://ictjobs.ch/' },
  // LENA fills its list in the page: each search opens its own address there (adapter method searchUrl).
  LENA: { file: 'portals/lena.js', start: 'https://www.berufsberatung.ch/de/suche/lehrstellen?mode=city', opensPages: true },
  yousty: { file: 'portals/yousty.js', start: 'https://www.yousty.ch/de-CH/lehrstellen' },
};

// How the popup names a portal (UI/UX on #513), as the app does; a portal not listed is named by its key.
const PORTAL_NAMES = Object.freeze({ 'job-room': 'Job-Room' });

/** The name the popup shows for a portal's key, «job-room» → «Job-Room». */
export const portalName = (key) => PORTAL_NAMES[key] || key;

const APPRENTICESHIP_PORTALS = new Set(['LENA', 'yousty']);

/** Where each portal takes the place from: field of the plan and field of the query. */
const PLACE = {
  'jobs.ch': ['orte', 'place'],
  jobscout24: ['plz', 'postalCode'],
  ictjobs: ['regionen', 'region'],
};

/** Every profession around the place of residence, or without one in each canton. */
function apprenticeshipQueries(plan) {
  const years = plan.lehrbeginn_jahre || [];
  const area = (plan.orte || []).length
    ? plan.orte.map((place) => ({ place, radius: plan.umkreis_km }))
    : (plan.kantone || []).map((canton) => ({ canton }));
  const offers = (plan.angebote || []).length ? plan.angebote : ['lehrstelle'];
  return offers.flatMap((offer) => (plan.stichworte || []).flatMap((keyword) => area.map((where) => (
    offer === 'schnupperlehre' ? { keyword, years: [], trial: true, ...where } : { keyword, years, ...where }))));
}

/**
 * Whether a term runs on this portal: a term the profile limits to some portals (G105, `nur_portale`) only there.
 * An older app sends no limits, so every term runs everywhere.
 * @param {object} plan
 * @param {string} term
 * @param {string} portal
 * @returns {boolean}
 */
export function runsOn(plan, term, portal) {
  const limits = plan.nur_portale;
  const only = limits && typeof limits === 'object' && Object.hasOwn(limits, term) ? limits[term] : null;
  return !Array.isArray(only) || only.includes(portal);
}

/** The jobscout24 regions of the plan (G107), each with id and name; an older app sends none. */
function jobscout24Regions(plan) {
  const regions = Array.isArray(plan.regionen_jobscout24) ? plan.regionen_jobscout24 : [];
  return regions.filter((region) => region && typeof region.id === 'string' && region.id);
}

/** The cantons jobscout24 searches (#462): the app takes them from the regions, or else from the postcodes. */
function jobscout24Cantons(plan) {
  const cantons = Array.isArray(plan.kantone_jobscout24) ? plan.kantone_jobscout24 : [];
  return cantons.filter((canton) => typeof canton === 'string' && canton);
}

function regionPages(plan) {
  return Number.isInteger(plan.max_seiten_regionen) ? { maxPages: plan.max_seiten_regionen } : {};
}

// #462: an app from before the rebuilt jobscout24 sends regions or postcodes, which the site no longer searches, and no cantons.
export const JOBSCOUT24_OLDER_APP = 'jobscout24: Die Erweiterung ist neuer als die App und sucht darum diesmal nicht '
  + 'auf jobscout24. Nach dem nächsten Update der App geht es wieder.';

/**
 * Whether an older app named places for jobscout24 that this extension cannot search (#462): it sends no cantons,
 * so its regions and postcodes would become a silent search of all Switzerland. Without either it searched all of
 * Switzerland on purpose, and still does.
 */
function olderAppPlaces(plan) {
  return !Array.isArray(plan.kantone_jobscout24) && (jobscout24Regions(plan).length > 0 || (plan.plz || []).length > 0);
}

/**
 * What jobscout24 cannot search (#462), as a problem of the run, so the run does not count as a success and the next
 * one still reaches back to the last real one (G32): the postcodes the app knows no canton for, or the places of an
 * older app.
 */
function jobscout24Problem(plan) {
  const named = Array.isArray(plan.probleme_jobscout24) ? plan.probleme_jobscout24.filter((text) => typeof text === 'string') : [];
  if (named.length) return named.join(' ');
  return olderAppPlaces(plan) ? JOBSCOUT24_OLDER_APP : '';
}

/** One search in all regions: jobscout24 searches their cantons at once, and reads more pages than at one postcode. */
function regionsOf(regions, plan) {
  return { regionIds: regions.map((region) => region.id), regionNames: regions.map((region) => region.name || region.id).join(', '), ...regionPages(plan) };
}

/**
 * jobscout24's searches of one round (G107, #462): one per keyword in its regions, or else in the cantons of its
 * postcodes. Postcodes without a canton give none; the app names them in its hints.
 */
function jobscout24Round(plan, keywords, maxAge) {
  const regions = jobscout24Regions(plan);
  const cantons = jobscout24Cantons(plan);
  if (regions.length) return keywords.map((keyword) => ({ keyword, ...regionsOf(regions, plan), cantons, maxAge }));
  if (cantons.length) return keywords.map((keyword) => ({ keyword, cantons, ...regionPages(plan), maxAge }));
  return [];
}

/**
 * Queries of one portal, all of them (G43): the search runs them in stages instead of leaving some out.
 * job-room searches all cantons at once; the others once per place, the home first.
 * Niche keywords run without place on jobs.ch only: on jobscout24 and ictjobs they would need one to stay few.
 * jobscout24 runs one query per keyword in its regions (G107) or the cantons of its postcodes (#462).
 * A keyword limited to other portals (runsOn) has no query here. `problem` names what the portal cannot search.
 * bewerbungen/search_stages.py counts them the same way for the announcement (tests/fixtures/run-size.json).
 * @param {string} portal
 * @param {object} plan  as /api/suche/plan returns it
 * @returns {{queries: Array<object>, problem: string}}
 */
export function buildQueries(portal, plan) {
  // The days since this portal's last successful run (G32); an older app sends only the window.
  const maxAge = plan.max_alter_tage_portale?.[portal] ?? plan.max_alter_tage;
  const keywords = (plan.stichworte || []).filter((keyword) => runsOn(plan, keyword, portal));
  const niches = plan.nischen || [];
  if (APPRENTICESHIP_PORTALS.has(portal)) return { queries: apprenticeshipQueries(plan) };
  if (portal === 'job-room') {
    return { queries: [
      ...keywords.map((keyword) => ({ keyword, cantons: plan.kantone || [], maxAge })),
      ...niches.map((keyword) => ({ keyword, cantons: [], maxAge })),
    ] };
  }
  if (!PLACE[portal]) return { queries: [] };
  if (portal === 'jobscout24' && olderAppPlaces(plan)) return { queries: [], problem: JOBSCOUT24_OLDER_APP };
  const [field, key] = PLACE[portal];
  const free = portal === 'jobs.ch' ? niches.map((keyword) => ({ keyword, maxAge })) : [];
  const round = portal === 'jobscout24' ? jobscout24Round(plan, keywords, maxAge) : [];
  const rounds = portal === 'jobscout24'
    ? [round].filter((queries) => queries.length)
    : (plan[field] || []).map((place) => keywords.map((keyword) => ({ keyword, [key]: place, maxAge })));
  // #462: jobscout24's postcodes without a canton are not searched as the whole of Switzerland
  const unplaced = portal === 'jobscout24' && !rounds.length && (plan[field] || []).length > 0;
  // No place for this portal, or no region chosen at all: the whole of Switzerland, right after the home.
  const everywhere = plan.schweizweit || (!rounds.length && !unplaced) ? keywords.map((keyword) => ({ keyword, maxAge })) : [];
  const problem = portal === 'jobscout24' ? jobscout24Problem(plan) : '';
  return { queries: [...(rounds[0] || []), ...free, ...everywhere, ...rounds.slice(1).flat()], problem };
}

/**
 * The result pages a query reads at most: a jobscout24 search in regions or cantons its own limit (G107, #462),
 * every other the plan's.
 * bewerbungen/search_stages.py weighs the time estimate by these pages (#391, tests/fixtures/run-size.json).
 * @param {object} query  as buildQueries returns it
 * @param {object} plan
 * @returns {number}
 */
export function pagesOf(query, plan) {
  return query.maxPages || plan.max_seiten;
}

/**
 * The place a query searches, for the progress (G43): its town, postcode, region or cantons; '' for a query without one.
 * @param {object} query  as buildQueries returns it
 * @returns {string}
 */
export function placeOf(query) {
  const single = query.place || query.postalCode || query.region || query.regionNames || query.canton;
  if (single) return String(single);
  return (query.cantons || []).join(', ');
}

/** Split a list into parts of at most `size` items. */
export function chunks(items, size) {
  const parts = [];
  for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
  return parts;
}

/** Key of a hit as the app uses it in `holen`. */
export function hitKey(hit) {
  return `${hit.portal}:${hit.portal_id}`;
}
