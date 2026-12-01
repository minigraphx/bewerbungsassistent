// Every configured place searches every keyword (#175, G43: no limit, stages instead), with invented places and terms.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildQueries } from '../lib/queries.js';

const KEYWORDS = ['Python', 'TypeScript', 'Go', 'Rust', 'Kotlin', 'Swift', 'SQL', 'Linux', 'Docker', 'Kubernetes',
  'Terraform', 'Ansible', 'React', 'Vue', 'Angular'];
const NICHES = ['EdTech', 'GovTech', 'MedTech', 'CleanTech', 'FinTech', 'LegalTech'];
const PLAN = {
  portale: ['jobs.ch', 'jobscout24'], stichworte: KEYWORDS, nischen: NICHES, kantone: ['BE', 'SO'],
  orte: ['Bern', 'Thun', 'Biel', 'Solothurn'], plz: ['3000', '3600', '2500', '4500'], kantone_jobscout24: ['BE', 'SO'],
  regionen: [], max_abfragen: 30, max_alter_tage: 45,
};

/** Keywords searched per place, in the order the queries run. */
function perPlace(queries, key) {
  const found = new Map();
  for (const query of queries.filter((q) => q[key] !== undefined)) {
    found.set(query[key], [...(found.get(query[key]) || []), query.keyword]);
  }
  return found;
}

test('jobs.ch searches every place with its top keywords in profile order', () => {
  const found = perPlace(buildQueries('jobs.ch', PLAN).queries, 'place');
  assert.deepEqual([...found.keys()].sort(), [...PLAN.orte].sort());
  for (const [place, keywords] of found) {
    assert.deepEqual(keywords, KEYWORDS, `${place} searches every keyword in profile order`);
  }
});

test('jobs.ch runs every query beyond the old limit of the plan', () => {
  const { queries } = buildQueries('jobs.ch', PLAN);
  assert.equal(queries.length, KEYWORDS.length * PLAN.orte.length + NICHES.length);
  assert.ok(queries.length > PLAN.max_abfragen);
});

test('jobscout24 searches every keyword once in profile order, in the cantons of all postcodes (#462)', () => {
  const { queries } = buildQueries('jobscout24', PLAN);
  assert.deepEqual(queries.map((q) => q.keyword), KEYWORDS);
  assert.ok(queries.every((q) => q.cantons.join() === 'BE,SO' && q.postalCode === undefined));
});

test('jobs.ch still searches every niche once without a place', () => {
  const { queries } = buildQueries('jobs.ch', PLAN);
  assert.deepEqual(queries.filter((q) => q.place === undefined).map((q) => q.keyword), NICHES);
});

test('the home still comes first', () => {
  const { queries } = buildQueries('jobs.ch', PLAN);
  assert.deepEqual(queries.slice(0, 2).map((q) => [q.keyword, q.place]), [['Python', 'Bern'], ['TypeScript', 'Bern']]);
});
