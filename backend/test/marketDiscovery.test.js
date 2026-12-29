import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEARCH_SCOPES, buildEligibleMarketMatch, createEligibleMarketPipeline,
  findEligibleMarkets, findAllEligibleMarkets, listMarketOptions,
} from '../src/services/marketDiscovery.service.js';

const now = new Date('2026-12-29T12:00:00.000Z');

test('builds a DISTRICT scope filter using only literal geography values', () => {
  const match = buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'DISTRICT', state: 'Maharashtra', district: 'Pune' });
  assert.deepEqual(match, {
    commodity: { $regex: '^Pomegranate$', $options: 'i' },
    state: { $regex: '^Maharashtra$', $options: 'i' },
    district: { $regex: '^Pune$', $options: 'i' },
  });
});

test('builds STATE, MULTIPLE_STATES and ALL_INDIA scope filters', () => {
  assert.equal(SEARCH_SCOPES.length, 4);
  assert.equal(buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'STATE', state: 'Maharashtra' }).state.$regex, '^Maharashtra$');
  const multi = buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'MULTIPLE_STATES', states: 'Maharashtra, Karnataka, Maharashtra' });
  assert.equal(multi.state.$in.length, 2);
  assert.equal(multi.state.$in[1].test('Karnataka'), true);
  assert.deepEqual(buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'ALL_INDIA' }), { commodity: { $regex: '^Pomegranate$', $options: 'i' } });
});

test('validates required geography for each scope and rejects Mongo operator input', () => {
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'DISTRICT', state: 'Maharashtra' }), /requires state and district/);
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'STATE' }), /requires state/);
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'MULTIPLE_STATES', states: ' , ' }), /non-empty states list/);
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'ALL_INDIA', state: 'Maharashtra' }), /does not accept geographical filters/);
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'STATE', state: { $ne: 'Maharashtra' } }), /state must be a non-empty string/);
  assert.throws(() => buildEligibleMarketMatch({ commodity: 'Pomegranate', scope: 'ALL_INDIA', '$where': 'true' }), /Unsupported query parameter/);
});

test('aggregation keeps the latest row per identity, counts distinct report dates and marks stale by report date', () => {
  const pipeline = createEligibleMarketPipeline({ commodity: 'Pomegranate', scope: 'ALL_INDIA' }, { env: { MARKET_DATA_FRESHNESS_DAYS: '3' }, now });
  assert.ok(pipeline.some((stage) => stage.$match));
  assert.deepEqual(pipeline[1].$sort, { arrivalDate: -1, lastFetchedAt: -1, _id: -1 });
  assert.deepEqual(pipeline[2].$group._id, {
    state: '$state', district: '$district', market: '$market', commodity: '$commodity', variety: '$variety', grade: '$grade',
  });
  assert.deepEqual(pipeline[2].$group.reportDates, { $addToSet: '$arrivalDate' });
  assert.deepEqual(pipeline[3].$project.availableReportDateCount, { $size: '$reportDates' });
  assert.deepEqual(pipeline[3].$project.freshnessStatus.$cond[2].$cond[0], { $gte: ['$latestRecord.arrivalDate', new Date('2026-12-26T12:00:00.000Z')] });
  assert.equal(pipeline[4].$facet.results[0].$match.freshnessStatus, 'FRESH');
});

test('includeStale keeps stale groups and pagination is deterministic', () => {
  const pipeline = createEligibleMarketPipeline({ commodity: 'Pomegranate', scope: 'ALL_INDIA', includeStale: 'true', page: '2', limit: '5' }, { env: {}, now });
  assert.deepEqual(pipeline[4].$facet.results[0].$sort, { market: 1, state: 1, district: 1, commodity: 1, variety: 1, grade: 1 });
  assert.deepEqual(pipeline[4].$facet.results[1], { $skip: 5 });
  assert.deepEqual(pipeline[4].$facet.results[2], { $limit: 5 });
  assert.deepEqual(pipeline[4].$facet.metadata, [{ $count: 'total' }]);
});

test('returns an empty markets array with pagination metadata when no eligible record exists', async () => {
  let usedPipeline;
  const model = { aggregate(pipeline) { usedPipeline = pipeline; return { allowDiskUse() { return this; }, exec: async () => [{ results: [], metadata: [] }] }; } };
  const result = await findEligibleMarkets({ commodity: 'Pomegranate', scope: 'ALL_INDIA' }, { model, env: {}, now });
  assert.deepEqual(result.markets, []);
  assert.equal(result.total, 0);
  assert.ok(usedPipeline);
});

test('returns aggregated duplicate groups as one latest market result with history count', async () => {
  const latest = { market: 'Pune Market', state: 'Maharashtra', district: 'Pune', commodity: 'Pomegranate', variety: 'Bhagwa', grade: 'FAQ', minPrice: 5000, maxPrice: 8000, modalPrice: 6500, unit: 'INR per quintal', latestReportDate: new Date('2026-12-28T00:00:00Z'), availableReportDateCount: 4, freshnessStatus: 'FRESH' };
  const model = { aggregate: () => ({ allowDiskUse() { return this; }, exec: async () => [{ results: [latest], metadata: [{ total: 1 }] }] }) };
  const result = await findEligibleMarkets({ commodity: 'Pomegranate', scope: 'DISTRICT', state: 'Maharashtra', district: 'Pune' }, { model, env: {}, now });
  assert.equal(result.markets.length, 1);
  assert.equal(result.markets[0].modalPrice, 6500);
  assert.equal(result.markets[0].availableReportDateCount, 4);
  assert.equal(result.markets[0].grade, 'FAQ');
});

test('requires a crop and rejects invalid pagination', () => {
  assert.throws(() => createEligibleMarketPipeline({ scope: 'ALL_INDIA' }), /commodity must be a non-empty string/);
  assert.throws(() => createEligibleMarketPipeline({ commodity: 'Pomegranate', scope: 'ALL_INDIA', page: '0' }), /page must be an integer/);
  assert.throws(() => createEligibleMarketPipeline({ commodity: 'Pomegranate', scope: 'ALL_INDIA', limit: '101' }), /limit must be an integer/);
});

test('option endpoints query only MongoDB distinct values and sort results', async () => {
  const calls = [];
  const model = { distinct: async (field, filter) => { calls.push({ field, filter }); return ['Pune', 'Nashik'].reverse(); } };
  const values = await listMarketOptions('districts', { state: 'Maharashtra' }, model);
  assert.equal(calls[0].field, 'district');
  assert.equal(calls[0].filter.state.$regex, '^Maharashtra$');
  assert.deepEqual(values, ['Nashik', 'Pune']);
  await assert.rejects(listMarketOptions('districts', {}, model), /state is required/);
});

test('grade and variety discovery applies optional commodity and geography filters', async () => {
  const calls = [];
  const model = { distinct: async (field, filter) => { calls.push({ field, filter }); return field === 'grade' ? ['FAQ', 'Local'] : ['Other', 'Bhagwa']; } };
  assert.deepEqual(await listMarketOptions('grades', { commodity: 'Pomegranate', state: 'Maharashtra', market: 'Pune' }, model), ['FAQ', 'Local']);
  assert.deepEqual(await listMarketOptions('varieties', { commodity: 'Pomegranate', district: 'Pune' }, model), ['Bhagwa', 'Other']);
  assert.equal(calls[0].field, 'grade');
  assert.equal(calls[0].filter.state.$regex, '^Maharashtra$');
  assert.equal(calls[1].field, 'variety');
});

test('comparison market query reuses discovery filters without page truncation', async () => {
  let pipeline;
  const model = { aggregate(value) { pipeline = value; return { allowDiskUse() { return this; }, exec: async () => [{ results: [{ market: 'A' }, { market: 'B' }] }] }; } };
  const results = await findAllEligibleMarkets({ commodity: 'Pomegranate', scope: 'ALL_INDIA', includeStale: 'true' }, { model, env: {}, now: new Date('2026-12-29T00:00:00Z') });
  assert.equal(results.length, 2);
  assert.equal(pipeline.at(-1).$facet.results.some((stage) => '$skip' in stage || '$limit' in stage), false);
});
