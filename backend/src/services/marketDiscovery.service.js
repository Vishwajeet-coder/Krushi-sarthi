import { MarketPrice } from '../models/MarketPrice.js';
import { ApiError } from '../utils/ApiError.js';
import { getMarketFreshness } from './marketFreshness.js';

export const SEARCH_SCOPES = Object.freeze(['DISTRICT', 'STATE', 'MULTIPLE_STATES', 'ALL_INDIA']);

function text(value, field, { required = false } = {}) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value.trim().replace(/\s+/g, ' ');
}

function escapedExact(value) {
  return { $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' };
}

function escapedRegExp(value) {
  return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

function positiveInteger(value, field, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) throw new ApiError(400, `${field} must be an integer between 1 and ${maximum}`);
  return parsed;
}

function booleanQuery(value, field, fallback = false) {
  if (value === undefined) return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new ApiError(400, `${field} must be true or false`);
}

export function buildEligibleMarketMatch(query = {}) {
  const allowed = new Set(['commodity', 'scope', 'state', 'district', 'states', 'variety', 'grade', 'page', 'limit', 'includeStale']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) throw new ApiError(400, `Unsupported query parameter: ${unknown}`);

  const commodity = text(query.commodity, 'commodity', { required: true });
  const scope = text(query.scope, 'scope', { required: true }).toUpperCase();
  if (!SEARCH_SCOPES.includes(scope)) throw new ApiError(400, `scope must be one of ${SEARCH_SCOPES.join(', ')}`);
  const match = { commodity: escapedExact(commodity) };
  const state = text(query.state, 'state');
  const district = text(query.district, 'district');
  const variety = text(query.variety, 'variety');
  const grade = text(query.grade, 'grade');
  const statesText = text(query.states, 'states');

  if (scope === 'DISTRICT') {
    if (!state || !district) throw new ApiError(400, 'DISTRICT scope requires state and district');
    if (statesText) throw new ApiError(400, 'states is only valid with MULTIPLE_STATES scope');
    match.state = escapedExact(state);
    match.district = escapedExact(district);
  } else if (scope === 'STATE') {
    if (!state) throw new ApiError(400, 'STATE scope requires state');
    if (district || statesText) throw new ApiError(400, 'STATE scope does not accept district or states');
    match.state = escapedExact(state);
  } else if (scope === 'MULTIPLE_STATES') {
    if (!statesText) throw new ApiError(400, 'MULTIPLE_STATES scope requires a non-empty states list');
    if (state || district) throw new ApiError(400, 'MULTIPLE_STATES scope accepts states instead of state or district');
    const states = [...new Set(statesText.split(',').map((item) => item.trim()).filter(Boolean))];
    if (states.length === 0) throw new ApiError(400, 'MULTIPLE_STATES scope requires a non-empty states list');
    match.state = { $in: states.map(escapedRegExp) };
  } else if (state || district || statesText) {
    throw new ApiError(400, 'ALL_INDIA scope does not accept geographical filters');
  }

  if (variety) match.variety = escapedExact(variety);
  // Grade is an exact source value. For example, FAQ is not rewritten as Grade A.
  if (grade) match.grade = escapedExact(grade);
  return match;
}

export function createEligibleMarketPipeline(query = {}, { env = process.env, now = new Date() } = {}) {
  const match = buildEligibleMarketMatch(query);
  const page = positiveInteger(query.page, 'page', 1);
  const limit = positiveInteger(query.limit, 'limit', 20, 100);
  const includeStale = booleanQuery(query.includeStale, 'includeStale');
  const freshness = getMarketFreshness(now, { env, now });
  const freshnessCutoff = new Date(now.getTime() - freshness.freshnessThresholdDays * 24 * 60 * 60 * 1000);

  return [
    { $match: match },
    { $sort: { arrivalDate: -1, lastFetchedAt: -1, _id: -1 } },
    { $group: {
      _id: { state: '$state', district: '$district', market: '$market', commodity: '$commodity', variety: '$variety', grade: '$grade' },
      latestRecord: { $first: '$$ROOT' },
      reportDates: { $addToSet: '$arrivalDate' },
    } },
    { $project: {
      _id: 0,
      market: '$latestRecord.market',
      state: '$latestRecord.state',
      district: '$latestRecord.district',
      commodity: '$latestRecord.commodity',
      variety: '$latestRecord.variety',
      grade: '$latestRecord.grade',
      minPrice: '$latestRecord.minPrice',
      maxPrice: '$latestRecord.maxPrice',
      modalPrice: '$latestRecord.modalPrice',
      unit: '$latestRecord.unit',
      latestReportDate: '$latestRecord.arrivalDate',
      availableReportDateCount: { $size: '$reportDates' },
      freshnessStatus: { $cond: [
        { $eq: ['$latestRecord.arrivalDate', null] }, 'UNKNOWN',
        { $cond: [{ $gte: ['$latestRecord.arrivalDate', freshnessCutoff] }, 'FRESH', 'STALE'] },
      ] },
      dataAgeDays: { $cond: [
        { $eq: ['$latestRecord.arrivalDate', null] }, null,
        { $max: [0, { $divide: [{ $subtract: [now, '$latestRecord.arrivalDate'] }, 86400000] }] },
      ] },
    } },
    { $facet: {
      results: [
        ...(includeStale ? [] : [{ $match: { freshnessStatus: 'FRESH' } }]),
        { $sort: { market: 1, state: 1, district: 1, commodity: 1, variety: 1, grade: 1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
      ],
      metadata: [
        ...(includeStale ? [] : [{ $match: { freshnessStatus: 'FRESH' } }]),
        { $count: 'total' },
      ],
    } },
  ];
}

export async function findEligibleMarkets(query = {}, { model = MarketPrice, env = process.env, now = new Date() } = {}) {
  const pipeline = createEligibleMarketPipeline(query, { env, now });
  const [result = { results: [], metadata: [] }] = await model.aggregate(pipeline).allowDiskUse(true).exec();
  const page = positiveInteger(query.page, 'page', 1);
  const limit = positiveInteger(query.limit, 'limit', 20, 100);
  const total = result.metadata[0]?.total ?? 0;
  return {
    markets: result.results,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    freshnessThresholdDays: getMarketFreshness(now, { env, now }).freshnessThresholdDays,
    includeStale: booleanQuery(query.includeStale, 'includeStale'),
  };
}

/** Same filters and freshness rules as the public list, without page truncation. */
export async function findAllEligibleMarkets(query = {}, { model = MarketPrice, env = process.env, now = new Date() } = {}) {
  const pipeline = createEligibleMarketPipeline({ ...query, page: 1, limit: 100 }, { env, now });
  const facet = pipeline.at(-1).$facet;
  facet.results = facet.results.filter((stage) => !('$skip' in stage) && !('$limit' in stage));
  const [result = { results: [] }] = await model.aggregate(pipeline).allowDiskUse(true).exec();
  return result.results;
}

export async function listMarketOptions(kind, query = {}, model = MarketPrice) {
  const allowed = new Set(['commodity', 'state', 'district', 'market']);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) throw new ApiError(400, `Unsupported query parameter: ${unknown}`);
  const match = {};
  for (const key of ['commodity', 'state', 'district', 'market']) {
    if (query[key] !== undefined) match[key] = escapedExact(text(query[key], key, { required: true }));
  }
  if (kind === 'districts' && !query.state) throw new ApiError(400, 'state is required');
  const field = { states: 'state', districts: 'district', crops: 'commodity', grades: 'grade', varieties: 'variety' }[kind];
  if (!field) throw new Error(`Unsupported market option type: ${kind}`);
  const values = await model.distinct(field, match);
  return values.filter((value) => typeof value === 'string' && value.trim()).sort((left, right) => left.localeCompare(right));
}
