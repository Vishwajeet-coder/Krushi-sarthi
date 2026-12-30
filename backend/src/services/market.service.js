import { ApiError } from '../utils/ApiError.js';

const API_BASE_URL = 'https://api.data.gov.in/resource';
const DEFAULT_TIMEOUT_MS = 10_000;
const PRICE_FIELDS = ['min_price', 'max_price', 'modal_price'];

function toPriceNumber(value, fieldName) {
  const price = Number(value);
  if (value === null || value === undefined || String(value).trim() === '' || !Number.isFinite(price)) {
    throw new ApiError(502, `AGMARKNET returned an invalid ${fieldName} value`);
  }
  return price;
}

function normalizeRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new ApiError(502, 'AGMARKNET returned a record with an invalid structure');
  }
  const sourcePricesInrPerQuintal = Object.fromEntries(
    PRICE_FIELDS.map((field) => [field, toPriceNumber(record[field], field)]),
  );
  return {
    commodity: record.commodity ?? null,
    variety: record.variety ?? null,
    grade: record.grade ?? null,
    market: record.market ?? null,
    state: record.state ?? null,
    district: record.district ?? null,
    reportDate: record.arrival_date ?? null,
    sourcePriceUnit: 'INR per quintal',
    sourcePricesInrPerQuintal,
    pricesInrPerKg: {
      minimum: sourcePricesInrPerQuintal.min_price / 100,
      maximum: sourcePricesInrPerQuintal.max_price / 100,
      modal: sourcePricesInrPerQuintal.modal_price / 100,
    },
  };
}

function validateQuery(query) {
  const allowedFields = new Set(['commodity', 'state', 'district', 'market', 'limit', 'offset']);
  const unknownField = Object.keys(query).find((field) => !allowedFields.has(field));
  if (unknownField) {
    throw new ApiError(400, `Unsupported query parameter: ${unknownField}`);
  }
  const filters = ['commodity', 'state', 'district', 'market'];
  const normalized = {};
  for (const field of filters) {
    if (query[field] !== undefined) {
      if (typeof query[field] !== 'string' || !query[field].trim()) {
        throw new ApiError(400, `${field} must be a non-empty string`);
      }
      normalized[field] = query[field].trim();
    }
  }
  const limit = query.limit === undefined ? 10 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(400, 'limit must be an integer between 1 and 100');
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ApiError(400, 'offset must be a non-negative integer');
  }
  return { filters: normalized, limit, offset };
}

/** Fetch one normalized page from AGMARKNET. fetchImpl is injectable for tests. */
export async function fetchAgmarknetPage(query = {}, options = {}) {
  const { filters, limit, offset } = validateQuery(query);
  const env = options.env ?? process.env;
  const apiKey = env.AGMARKNET_API_KEY;
  const resourceId = env.AGMARKNET_RESOURCE_ID;
  if (!apiKey || !resourceId) {
    throw new ApiError(500, 'AGMARKNET_API_KEY and AGMARKNET_RESOURCE_ID must be configured');
  }

  const url = new URL(`${API_BASE_URL}/${encodeURIComponent(resourceId)}`);
  url.searchParams.set('api-key', apiKey);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  for (const [field, value] of Object.entries(filters)) {
    url.searchParams.set(`filters[${field}]`, value);
  }

  let response;
  try {
    response = await (options.fetchImpl ?? fetch)(url, {
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    const codes = [error?.code, error?.cause?.code].filter(Boolean);
    if (error.name === 'TimeoutError' || error.name === 'AbortError' || codes.includes('ETIMEDOUT')) {
      throw new ApiError(504, 'AGMARKNET request timed out');
    }
    if (codes.some((code) => ['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(code))) throw new ApiError(502, 'AGMARKNET DNS resolution failed');
    if (codes.some((code) => ['ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE'].includes(code))) throw new ApiError(502, 'AGMARKNET network connectivity failed');
    throw new ApiError(502, 'AGMARKNET request failed before an HTTP response');
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new ApiError(502, 'AGMARKNET rejected the configured authorization');
    if (response.status === 429) throw new ApiError(503, 'AGMARKNET rate limit reached; retry later');
    throw new ApiError(502, `AGMARKNET request failed with status ${response.status}`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, 'AGMARKNET returned invalid JSON');
  }
  if (!payload || !Array.isArray(payload.records)) {
    throw new ApiError(502, 'AGMARKNET response did not contain a records array');
  }
  if (payload.records.length === 0) {
    return { total: Number(payload.total) || 0, count: 0, fetchedRecordCount: 0, providerInvalidRecordCount: 0, providerInvalidReasons: {}, limit, offset, records: [], datasetStatus: 'EMPTY_DATASET' };
  }
  const records = [];
  const invalidReasons = {};
  for (const record of payload.records) {
    try { records.push(normalizeRecord(record)); }
    catch (error) {
      const reason = /structure/i.test(error.message) ? 'INVALID_RECORD_STRUCTURE' : 'INVALID_PRICE';
      invalidReasons[reason] = (invalidReasons[reason] ?? 0) + 1;
    }
  }
  return {
    total: Number(payload.total) || 0,
    count: records.length,
    fetchedRecordCount: payload.records.length,
    providerInvalidRecordCount: payload.records.length - records.length,
    providerInvalidReasons: invalidReasons,
    limit,
    offset,
    records,
    datasetStatus: records.length === 0 ? 'INVALID_PROVIDER_RECORDS' : 'AVAILABLE',
  };
}

/** Retained as a provider-level helper for compatibility with existing callers. */
export const getMarketPrices = fetchAgmarknetPage;
