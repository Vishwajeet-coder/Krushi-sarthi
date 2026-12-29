import { fetchAgmarknetPage } from './market.service.js';
import { normalizeMarketRecord } from './marketRecord.js';
import { MarketPrice } from '../models/MarketPrice.js';
import { MarketSyncState } from '../models/MarketSyncState.js';
import { ApiError } from '../utils/ApiError.js';

const MAX_API_LIMIT = 100;
let synchronizationRunning = false;

export async function synchronizeMarketData({
  fetchPage = fetchAgmarknetPage, model = MarketPrice, stateModel = MarketSyncState, env = process.env,
  commodities = (env.MARKET_SYNC_COMMODITIES ?? 'Pomegranate').split(',').map((v) => v.trim()).filter(Boolean),
  states = (env.MARKET_SYNC_STATES ?? 'Maharashtra').split(',').map((v) => v.trim()).filter(Boolean),
  pageSize = Math.min(MAX_API_LIMIT, Math.max(1, Number(env.MARKET_SYNC_PAGE_SIZE) || 100)),
  maxPages = Math.max(1, Number(env.MARKET_SYNC_MAX_PAGES) || 1000),
  now = () => new Date(),
} = {}) {
  if (synchronizationRunning) return { skipped: true, reason: 'already-running', recordsFetched: 0, recordsUpserted: 0 };
  synchronizationRunning = true;
  let recordsFetched = 0;
  let recordsUpserted = 0;
  const lastFetchedAt = now();
  try {
    for (const commodity of commodities) for (const state of states) {
      let offset = 0;
      for (let page = 0; page < maxPages; page += 1) {
        const result = await fetchPage({ commodity, state, limit: Math.min(pageSize, MAX_API_LIMIT), offset });
        const records = result.records ?? [];
        if (records.length === 0) break;
        recordsFetched += records.length;
        const operationsByKey = new Map();
        for (const record of records) {
          const normalized = normalizeMarketRecord(record, lastFetchedAt);
          const { state: rowState, district, market, commodity: rowCommodity, variety, grade, arrivalDate, ...values } = normalized;
          const key = [rowState, district, market, rowCommodity, variety, grade, arrivalDate.toISOString()].join('|');
          operationsByKey.set(key, { updateOne: {
            filter: { state: rowState, district, market, commodity: rowCommodity, variety, grade, arrivalDate },
            update: { $set: values, $setOnInsert: { state: rowState, district, market, commodity: rowCommodity, variety, grade, arrivalDate } },
            upsert: true,
          } });
        }
        const operations = [...operationsByKey.values()];
        if (operations.length) {
          const result = await model.bulkWrite(operations, { ordered: false });
          recordsUpserted += result.upsertedCount + result.modifiedCount;
        }
        if (records.length < Math.min(pageSize, MAX_API_LIMIT) || (Number.isFinite(result.total) && offset + records.length >= result.total)) break;
        offset += records.length;
      }
    }
    await stateModel.findOneAndUpdate({ key: 'market' }, { lastSynchronizationAt: lastFetchedAt }, { upsert: true, new: true });
    return { skipped: false, recordsFetched, recordsUpserted, lastFetchedAt };
  } finally { synchronizationRunning = false; }
}

export function createMarketPriceFilter(query = {}) {
  const filter = {};
  for (const field of ['commodity', 'state', 'district', 'market']) if (query[field]) filter[field] = { $regex: `^${escapeRegex(query[field].trim())}$`, $options: 'i' };
  if (query.fromDate || query.toDate) {
    filter.arrivalDate = {};
    if (query.fromDate) filter.arrivalDate.$gte = new Date(`${query.fromDate}T00:00:00.000Z`);
    if (query.toDate) filter.arrivalDate.$lte = new Date(`${query.toDate}T23:59:59.999Z`);
  }
  return filter;
}

function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export async function getStoredMarketPrices(query = {}, model = MarketPrice, stateModel = MarketSyncState) {
  const allowed = new Set(['commodity', 'state', 'district', 'market', 'fromDate', 'toDate', 'page', 'limit']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) throw new ApiError(400, `Unsupported query parameter: ${unknown}`);
  for (const key of ['commodity', 'state', 'district', 'market']) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || !query[key].trim())) throw new ApiError(400, `${key} must be a non-empty string`);
  }
  const page = Number(query.page ?? 1); const limit = Number(query.limit ?? 20);
  if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'page must be a positive integer');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ApiError(400, 'limit must be an integer between 1 and 100');
  for (const key of ['fromDate', 'toDate']) {
    if (!query[key]) continue;
    const parsed = new Date(`${query[key]}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(query[key]) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== query[key]) throw new ApiError(400, `${key} must use a valid YYYY-MM-DD date`);
  }
  if (query.fromDate && query.toDate && query.fromDate > query.toDate) throw new ApiError(400, 'fromDate must be on or before toDate');
  const filter = createMarketPriceFilter(query);
  const [records, total, latestReport, latestSnapshot, syncState] = await Promise.all([
    model.find(filter).sort({ arrivalDate: -1, state: 1, market: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    model.countDocuments(filter),
    model.findOne(filter).sort({ arrivalDate: -1 }).select({ arrivalDate: 1 }).lean(),
    model.findOne({}).sort({ arrivalDate: -1 }).select({ arrivalDate: 1 }).lean(),
    stateModel.findOne({ key: 'market' }).select({ lastSynchronizationAt: 1 }).lean(),
  ]);
  return {
    records, total, page, limit, totalPages: Math.ceil(total / limit),
    reportDate: latestReport?.arrivalDate ?? null,
    latestDailySnapshotDate: latestSnapshot?.arrivalDate ?? null,
    lastSynchronizationAt: syncState?.lastSynchronizationAt ?? null,
  };
}
