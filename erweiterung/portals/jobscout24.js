// jobscout24.ch as rebuilt in November 2026 (#462): result pages rendered on the server, read with DOMParser.
// The hits come from the page's structured data (SearchResultsPage), the place from the rendered card.
(function () {
  const common = globalThis.bewerbungsbegleiterCommon || require('./common.js');
  const PAGE_SIZE = 20;
  const ORIGIN = 'https://www.jobscout24.ch';
  const LD_JSON = 'script[type="application/ld+json"]';
  const CARDS = '[data-testid="vacancy-search-result"]';
  const JOB_PATH = /\/job\/([^/?#]+)\/?$/;
  // Same margin as the age stop in lib/search.js: ads dated a day late, a run that ended just before midnight.
  const AGE_MARGIN_DAYS = 2;
  // The site's publication filters; past_month goes back one calendar month, so at least 28 days.
  const PUBLISHED = [[7, 'past_week'], [28, 'past_month']];
  const NO_POSTCODE = 'jobscout24 sucht nicht mehr nach PLZ. Wähle unter Region die Regionen für jobscout24, '
    + 'dann sucht die App dort wieder.';
  const NO_TEXT = 'Das Inserat hat keinen lesbaren Text.';

  // The cantons as the site's place search knows them (its geo shapes, from its own location type-ahead).
  const CANTON_SHAPES = {
    AG: 'E11CD2CA-2E2D-415C-8789-C10D7C26E441', AI: '3F24991F-68F8-42E5-81EA-D4C8C3E21FE4',
    AR: '5B0F52B1-5FE2-465F-835E-0F18F2E348CE', BE: 'DDD56CEF-0E61-4EED-85ED-F67A459C93ED',
    BL: 'F78C655C-6AE1-49EA-BA30-575F195C8AEC', BS: '52CABC6F-FA42-4B84-996D-1165C5EB0B99',
    FR: 'B01E1FB4-9A9B-48AC-BCA3-7D6D93BA23F3', GE: 'C0A13B16-7F38-4093-AE0D-D3483C1C6C34',
    GL: '5AB3C7C0-CAA5-4B89-8712-E77E2A06F4D9', GR: '0B2364ED-49E0-4D53-A33C-C684DD530B57',
    JU: '1581348F-0FAF-44B1-A462-0550A3DE2B9E', LU: 'A7C284E4-45C4-44E2-ABAF-D1A0EAB10397',
    NE: 'A633EA6B-EA4F-4510-A2B2-477BE4A8E794', NW: 'E62B8D02-0D76-4D8D-B602-3AEAEEEF2BB5',
    OW: 'A0B4BCED-C1F9-47C6-831F-54282BFBA3CE', SG: '05D55405-466B-4ECC-83C7-A906DEB0D607',
    SH: '37148FC1-F279-421F-B212-B4617507DFAD', SO: 'DF94DB80-AADE-4B0C-91C2-26BA907753FD',
    SZ: 'F06DD902-ABC6-4331-81F5-19B85D091E5E', TG: '87370D3F-DBBE-4D05-AF85-C358C3924B3D',
    TI: '95F10F52-8B2F-4D6A-AF7E-D4F915E42F89', UR: 'E7A83048-1B67-44C8-9558-E52777CC4022',
    VD: '921DFEF2-6D91-4CB8-9CFC-2A831C412020', VS: '54B25E50-30A7-4995-ADE3-5FFF6E13A995',
    ZG: '1808E458-6C81-435D-8BF0-20047723927D', ZH: 'FB7105B8-6D7C-4787-846E-17B2BC145C6E',
  };

  // The old region ids the app sends (G107, bewerbungen/jobscout24_regions.py) by the cantons in their names. The site
  // searches several cantons at once but no smaller area, so a region covering part of a canton (JuraBE) takes all of it.
  // Ausland (11) and Homeoffice / Remote (14) have no canton: they search the whole of Switzerland.
  const REGION_CANTONS = {
    1: ['AG', 'BL', 'BS', 'SO'], 2: ['AG', 'SH', 'ZG', 'ZH'], 3: ['BE', 'FR', 'SO'], 13: ['AG', 'BE', 'SO'],
    4: ['AI', 'AR', 'GL', 'SG', 'SH', 'TG'], 5: ['LU', 'NW', 'OW', 'SZ', 'UR', 'ZG'], 6: ['GR'], 7: ['VS'],
    8: ['GE', 'VD'], 9: ['FR', 'JU', 'BE', 'NE'], 10: ['TI'],
  };

  /** The geo shapes of the chosen regions, each once; none when a region has no canton, as it reaches beyond them. */
  function regionShapes(regionIds) {
    const cantons = regionIds.map((id) => REGION_CANTONS[id]);
    if (cantons.some((list) => !list)) return [];
    return [...new Set(cantons.flat().map((canton) => CANTON_SHAPES[canton]))];
  }

  /** The site's publication filter for the days since the last run, or null when the run goes back further. */
  function publishedSince(maxAge) {
    if (!Number.isFinite(maxAge)) return null;
    const found = PUBLISHED.find(([days]) => maxAge + AGE_MARGIN_DAYS <= days);
    return found ? found[1] : null;
  }

  /** The objects of the page's JSON-LD blocks, those in an @graph included; a block that is no JSON counts as none. */
  function structured(doc) {
    return [...doc.querySelectorAll(LD_JSON)].flatMap((script) => {
      try {
        const data = JSON.parse(script.textContent);
        return [data, ...(Array.isArray(data && data['@graph']) ? data['@graph'] : [])];
      } catch (error) {
        return [];
      }
    }).filter((data) => data && typeof data === 'object');
  }

  function property(item, name) {
    const found = (Array.isArray(item.additionalProperty) ? item.additionalProperty : []).find((p) => p && p.name === name);
    return found && typeof found.value === 'string' ? found.value.trim() : '';
  }

  /** "80-100%" or "100%" as "80–100 %" or "100 %". */
  function pensum(text) {
    const [low, high] = (text.match(/\d+/g) || []).map(Number);
    return low === undefined ? '' : common.workload(low, high ?? low);
  }

  /** The place each card shows below the company, by the id of its ad. */
  function cardPlaces(doc) {
    const places = new Map();
    for (const card of doc.querySelectorAll(CARDS)) {
      const link = card.querySelector('a[href*="/job/"]');
      const match = link && JOB_PATH.exec(link.getAttribute('href') || '');
      const place = common.textOf([...card.querySelectorAll('[class*="companydetails"] p')][1]);
      if (match && place) places.set(match[1], place);
    }
    return places;
  }

  function toHit(entry, places = new Map(), today = new Date()) {
    const item = entry && entry.item && typeof entry.item === 'object' ? entry.item : {};
    const link = item.url || (entry && entry.url) || '';
    const match = JOB_PATH.exec(String(link));
    if (!match || !item.name) return null;
    const company = (Array.isArray(item.about) ? item.about : []).find((about) => about && about['@type'] === 'Organization');
    return {
      portal: 'jobscout24',
      portal_id: match[1],
      stelle: String(item.name).trim(),
      firma: (company && company.name) || '',
      ort: places.get(match[1]) || property(item, 'location'),
      pensum: pensum(property(item, 'workload')),
      link: new URL(link, ORIGIN).href,
      alter_tage: common.ageFromDate(item.datePublished, today),
    };
  }

  /**
   * Hits of a result page and whether more follow. Only the structured data counts: an empty search shows cards it
   * recommends, which are no hits. The list is sorted by relevance, so a page reports no oldest ad (G123).
   */
  function parseList(doc, page = 1, today = new Date()) {
    const results = structured(doc).find((data) => data['@type'] === 'SearchResultsPage');
    const list = results && results.mainEntity && results.mainEntity.itemListElement;
    if (!Array.isArray(list)) throw new common.PortalChanged('Die Trefferliste wurde nicht gefunden.');
    const places = cardPlaces(doc);
    const hits = list.map((entry) => toHit(entry, places, today)).filter(Boolean);
    if (list.length && !hits.length) throw new common.PortalChanged('Die Treffer haben eine unbekannte Form.');
    const total = Number(results.mainEntity.numberOfItems);
    const more = Number.isFinite(total) ? page * PAGE_SIZE < total : list.length >= PAGE_SIZE;
    return { hits, more };
  }

  async function list(query, page) {
    const regionIds = query.regionIds || [];
    if (query.postalCode && !regionIds.length) throw new Error(NO_POSTCODE);
    const params = new URLSearchParams({ term: query.keyword });
    // G107: one search in all chosen regions; the site's router writes the shapes as one JSON list.
    const shapes = regionShapes(regionIds);
    if (shapes.length) params.set('geo_shapes', JSON.stringify(shapes));
    const published = publishedSince(query.maxAge);
    if (published) params.set('publication_date', published);
    if (page > 1) params.set('page', String(page));
    return parseList(await common.fetchPage(`/de/jobs/?${params}`), page);
  }

  /** The ad text: the description in the page's structured data, which holds the whole ad. */
  function parseDetails(doc) {
    const pages = structured(doc).filter((data) => data['@type'] === 'WebPage' && 'description' in data);
    if (!pages.length) throw new common.PortalChanged('Das Inserat hat eine unbekannte Form.');
    const text = common.htmlToText(pages.map((data) => String(data.description || '')).find((d) => d.trim()) || '');
    if (!text) throw new Error(NO_TEXT);
    return { text };
  }

  async function details(hit) {
    return parseDetails(await common.fetchPage(new URL(hit.link).pathname));
  }

  const adapter = { name: 'jobscout24', start: `${ORIGIN}/de/jobs/`, list, details, toHit, parseList, parseDetails };
  globalThis.bewerbungsbegleiterPortals = globalThis.bewerbungsbegleiterPortals || {};
  globalThis.bewerbungsbegleiterPortals.jobscout24 = adapter;
  if (typeof module !== 'undefined') module.exports = adapter;
})();
