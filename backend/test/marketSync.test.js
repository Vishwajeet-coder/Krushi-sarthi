import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, normalizeMarketRecord, parseArrivalDate } from '../src/services/marketRecord.js';
import { synchronizeMarketData, createMarketPriceFilter, getStoredMarketPrices } from '../src/services/marketSync.service.js';
import { MarketPrice } from '../src/models/MarketPrice.js';

const record = (overrides = {}) => ({
  state: ' MAHARASHTRA ', district: 'PUNE', market: 'Pune Market', commodity: 'pomegranate',
  variety: 'Bhagwa', grade: 'FAQ', arrival_date: '22/12/2026', min_price: '5,000', max_price: '8000', modal_price: '6500',
  ...overrides,
});

test('normalizes market names consistently and parses DD/MM/YYYY as a UTC calendar date', () => {
  assert.equal(normalizeName('  north   MAHARASHTRA ', 'state'), 'North Maharashtra');
  assert.equal(parseArrivalDate('22/12/2026').toISOString(), '2026-12-22T00:00:00.000Z');
  assert.throws(() => parseArrivalDate('31/02/2026'), /invalid arrival date/);
  const normalized = normalizeMarketRecord(record());
  assert.equal(normalized.minPrice, 5000);
  assert.equal(normalized.unit, 'INR per quintal');
});

test('MarketPrice schema has the unique compound daily identity index', () => {
  const indexes = MarketPrice.schema.indexes();
  const [keys, options] = indexes.find(([, indexOptions]) => indexOptions.name === 'market_daily_record_unique');
  assert.deepEqual(Object.keys(keys), ['state', 'district', 'market', 'commodity', 'variety', 'grade', 'arrivalDate']);
  assert.equal(options.unique, true);
});

test('sync paginates to exhaustion, caps API page size and collapses duplicate daily keys', async () => {
  const calls = []; const writes = [];
  const rows = [record(), record({ state: 'maharashtra' })];
  const result = await synchronizeMarketData({
    env: {}, commodities: ['Pomegranate'], states: ['Maharashtra'], pageSize: 2,
    fetchPage: async (query) => { calls.push(query); return calls.length === 1 ? { records: rows, total: 3 } : { records: [record({ arrival_date: '23/12/2026' })], total: 3 }; },
    model: { bulkWrite: async (ops) => { writes.push(ops); return { upsertedCount: ops.length, modifiedCount: 0 }; } },
    stateModel: { findOneAndUpdate: async () => ({}) },
  });
  assert.deepEqual(calls.map(({ limit, offset }) => [limit, offset]), [[2, 0], [2, 2]]);
  assert.equal(writes[0].length, 1);
  assert.equal(writes[0][0].updateOne.upsert, true);
  assert.equal(result.recordsFetched, 3);
  assert.equal(result.recordsUpserted, 2);
});

test('sync stops at an empty page and never exceeds the provider limit', async () => {
  const calls = []; const writes = [];
  await synchronizeMarketData({
    env: {}, commodities: ['Pomegranate'], states: ['Maharashtra'], pageSize: 1,
    fetchPage: async (query) => { calls.push(query); return calls.length === 1 ? { records: [record()], total: 999999 } : { records: [], total: 999999 }; },
    model: { bulkWrite: async (ops) => { writes.push(ops); return { upsertedCount: 1, modifiedCount: 0 }; } },
    stateModel: { findOneAndUpdate: async () => ({}) },
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].limit, 1);
  assert.equal(writes.length, 1);
});

test('a concurrent synchronization is skipped while another run is active', async () => {
  let begin;
  const pending = new Promise((resolve) => { begin = resolve; });
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const running = synchronizeMarketData({
    env: {}, commodities: ['Pomegranate'], states: ['Maharashtra'],
    fetchPage: async () => { begin(); await blocked; return { records: [], total: 0 }; },
    model: { bulkWrite: async () => ({ upsertedCount: 0, modifiedCount: 0 }) },
    stateModel: { findOneAndUpdate: async () => ({}) },
  });
  await pending;
  const skipped = await synchronizeMarketData({ env: {} });
  assert.equal(skipped.skipped, true);
  release();
  await running;
});

test('builds database filters and returns paginated stored data plus freshness metadata', async () => {
  const filter = createMarketPriceFilter({ commodity: 'Pomegranate', state: 'Maharashtra', district: 'Pune', market: 'Pune', fromDate: '2026-12-01', toDate: '2026-12-31' });
  assert.equal(filter.commodity.$options, 'i');
  assert.equal(filter.arrivalDate.$gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(filter.arrivalDate.$lte.toISOString(), '2026-12-31T23:59:59.999Z');

  const calls = {};
  const records = [{ arrivalDate: new Date('2026-12-22T00:00:00Z') }];
  const findChain = { sort(value) { calls.sort = value; return this; }, skip(value) { calls.skip = value; return this; }, limit(value) { calls.limit = value; return this; }, lean: async () => records };
  const latestReportChain = { sort() { return this; }, select() { return this; }, lean: async () => ({ arrivalDate: new Date('2026-12-22T00:00:00Z') }) };
  const latestSnapshotChain = { sort() { return this; }, select() { return this; }, lean: async () => ({ arrivalDate: new Date('2026-12-23T00:00:00Z') }) };
  const stateChain = { select() { return this; }, lean: async () => ({ lastSynchronizationAt: new Date('2026-12-23T00:00:00Z') }) };
  let findCount = 0;
  const model = { find(value) { calls.filter = value; return findChain; }, countDocuments: async () => 21, findOne: () => (++findCount === 1 ? latestReportChain : latestSnapshotChain) };
  const stateModel = { findOne: () => stateChain };
  const result = await getStoredMarketPrices({ state: 'Maharashtra', page: '2', limit: '10' }, model, stateModel);
  assert.equal(calls.skip, 10);
  assert.equal(calls.limit, 10);
  assert.equal(result.total, 21);
  assert.equal(result.reportDate.toISOString(), '2026-12-22T00:00:00.000Z');
  assert.equal(result.latestDailySnapshotDate.toISOString(), '2026-12-23T00:00:00.000Z');
  assert.equal(result.lastSynchronizationAt.toISOString(), '2026-12-23T00:00:00.000Z');
});
