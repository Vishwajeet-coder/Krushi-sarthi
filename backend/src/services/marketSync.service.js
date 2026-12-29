import { fetchAgmarknetPage } from './market.service.js';
import { normalizeMarketRecord } from './marketRecord.js';
import { MarketPrice } from '../models/MarketPrice.js';
import { MarketSyncState } from '../models/MarketSyncState.js';
import { ApiError } from '../utils/ApiError.js';

const MAX_API_LIMIT = 100;
let synchronizationRunning = false;

function rejectionReason(error) {
  const message = String(error?.message ?? '').toLowerCase();
  if (message.includes('arrival date')) return 'INVALID_ARRIVAL_DATE';
  if (message.includes('price') || message.includes('modal')) return 'INVALID_PRICE';
  if (message.includes('unit')) return 'INVALID_UNIT';
  return 'MISSING_OR_INVALID_REQUIRED_FIELD';
}

function providerFailureReason(error) {
  if (error?.name === 'AbortError' || /timeout/i.test(String(error?.message ?? ''))) return 'PROVIDER_TIMEOUT';
  if (/status|http/i.test(String(error?.message ?? ''))) return 'PROVIDER_HTTP_FAILURE';
  return 'PROVIDER_REQUEST_FAILED';
}

function getWriteCounts(result = {}) {
  const writeResult = result.result ?? result;
  const insertedRecords = Number(result.upsertedCount ?? writeResult.upsertedCount ?? writeResult.nUpserted ?? 0);
  const updatedRecords = Number(result.modifiedCount ?? writeResult.modifiedCount ?? writeResult.nModified ?? 0);
  const matchedRecords = Number(result.matchedCount ?? writeResult.matchedCount ?? writeResult.nMatched ?? updatedRecords);
  return { insertedRecords, updatedRecords, unchangedRecords: Math.max(0, matchedRecords - updatedRecords) };
}

export async function synchronizeMarketData({
  fetchPage = fetchAgmarknetPage, model = MarketPrice, stateModel = MarketSyncState, env = process.env,
  commodities = (env.MARKET_SYNC_COMMODITIES ?? 'Pomegranate').split(',').map((v) => v.trim()).filter(Boolean),
  states = (env.MARKET_SYNC_STATES ?? 'Maharashtra').split(',').map((v) => v.trim()).filter(Boolean),
  pageSize = Math.min(MAX_API_LIMIT, Math.max(1, Number(env.MARKET_SYNC_PAGE_SIZE) || 100)),
  maxPages = Math.max(1, Number(env.MARKET_SYNC_MAX_PAGES) || 1000),
  now = () => new Date(),
} = {}) {
  const emptySummary = { totalFetched: 0, validRecords: 0, invalidRecords: 0, insertedRecords: 0, updatedRecords: 0, unchangedRecords: 0, failedRecords: 0, providerFailures: 0, invalidReasons: {}, providerFailureReasons: {} };
  if (synchronizationRunning) return { skipped: true, reason: 'already-running', syncStatus: 'SKIPPED', ...emptySummary };
  synchronizationRunning = true;
  const summary = { ...emptySummary };
  const lastFetchedAt = now();
  try {
    for (const commodity of commodities) for (const state of states) {
      let offset = 0;
      for (let page = 0; page < maxPages; page += 1) {
        let result;
        try { result = await fetchPage({ commodity, state, limit: Math.min(pageSize, MAX_API_LIMIT), offset }); }
        catch (error) {
          summary.providerFailures += 1;
          const reason = providerFailureReason(error);
          summary.providerFailureReasons[reason] = (summary.providerFailureReasons[reason] ?? 0) + 1;
          break;
        }
        const records = result.records ?? [];
        const pageRecordCount = Number.isInteger(result.fetchedRecordCount) && result.fetchedRecordCount >= records.length ? result.fetchedRecordCount : records.length;
        if (pageRecordCount === 0) break;
        summary.totalFetched += pageRecordCount;
        summary.invalidRecords += Number(result.providerInvalidRecordCount ?? 0);
        for (const [reason, count] of Object.entries(result.providerInvalidReasons ?? {})) {
          if (/^[A-Z_]+$/.test(reason) && Number.isInteger(count) && count > 0) summary.invalidReasons[reason] = (summary.invalidReasons[reason] ?? 0) + count;
        }
        const operationsByKey = new Map();
        for (const record of records) {
          let normalized;
          try { normalized = normalizeMarketRecord(record, lastFetchedAt); }
          catch (error) {
            summary.invalidRecords += 1;
            const reason = rejectionReason(error);
            summary.invalidReasons[reason] = (summary.invalidReasons[reason] ?? 0) + 1;
            continue;
          }
          summary.validRecords += 1;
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
          try {
            const result = await model.bulkWrite(operations, { ordered: false });
            Object.assign(summary, Object.fromEntries(Object.entries(getWriteCounts(result)).map(([key, value]) => [key, summary[key] + value])));
          } catch (error) {
            const partial = getWriteCounts(error?.result ?? error?.writeResult ?? {});
            Object.assign(summary, Object.fromEntries(Object.entries(partial).map(([key, value]) => [key, summary[key] + value])));
            const writeErrors = error?.writeErrors?.length ?? error?.result?.getWriteErrors?.().length ?? 0;
            summary.failedRecords += Math.max(writeErrors, operations.length - partial.insertedRecords - partial.updatedRecords - partial.unchangedRecords);
          }
        }
        if (pageRecordCount < Math.min(pageSize, MAX_API_LIMIT) || (Number.isFinite(result.total) && offset + pageRecordCount >= result.total)) break;
        offset += pageRecordCount;
      }
    }
    await stateModel.findOneAndUpdate({ key: 'market' }, { lastSynchronizationAt: lastFetchedAt }, { upsert: true, new: true });
    const wroteAny = summary.insertedRecords + summary.updatedRecords + summary.unchangedRecords > 0;
    const partial = summary.invalidRecords > 0 || summary.failedRecords > 0 || summary.providerFailures > 0;
    const syncStatus = !wroteAny && summary.providerFailures > 0 ? 'FAILED' : partial ? 'PARTIAL_SUCCESS' : 'SUCCESS';
    return {
      skipped: false, ...summary, syncStatus, lastFetchedAt,
      // Compatibility aliases retained for existing CLI consumers.
      recordsFetched: summary.totalFetched,
      recordsUpserted: summary.insertedRecords + summary.updatedRecords,
    };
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
