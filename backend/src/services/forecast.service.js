import { MarketPrice } from '../models/MarketPrice.js';
import { ApiError } from '../utils/ApiError.js';
import {
  classifyPriceTrend, coefficientOfVariation, evaluateForecastModels, historicalCoverage,
  linearRegressionForecast, normalizeHistoricalObservations, simpleMovingAverage,
  standardDeviation, weightedMovingAverage,
} from './forecast.utils.js';
import { getMarketFreshness } from './marketFreshness.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const FILTER_FIELDS = ['commodity', 'state', 'district', 'market', 'variety', 'grade'];

function exact(value) {
  return { $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' };
}

function positiveInteger(value, field, fallback, max = Number.MAX_SAFE_INTEGER) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) throw new ApiError(400, `${field} must be an integer between 1 and ${max}`);
  return parsed;
}

function parseExpectedDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, 'expectedDate must use YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, 'expectedDate must be a valid YYYY-MM-DD date');
  return date;
}

export function buildForecastSeriesPipeline(query) {
  const match = {};
  for (const field of FILTER_FIELDS) if (query[field] !== undefined) match[field] = exact(query[field].trim());
  return [
    { $match: match },
    { $sort: { arrivalDate: 1, _id: 1 } },
    { $group: {
      _id: { state: '$state', district: '$district', market: '$market', commodity: '$commodity', variety: '$variety', grade: '$grade' },
      observations: { $push: { date: '$arrivalDate', modalPrice: '$modalPrice', unit: '$unit' } },
      reportDates: { $addToSet: '$arrivalDate' },
      earliestReportDate: { $min: '$arrivalDate' },
      latestReportDate: { $max: '$arrivalDate' },
    } },
    { $project: {
      _id: 0,
      state: '$_id.state', district: '$_id.district', market: '$_id.market', commodity: '$_id.commodity', variety: '$_id.variety', grade: '$_id.grade',
      observations: 1,
      observationCount: { $size: '$reportDates' },
      earliestReportDate: 1,
      latestReportDate: 1,
    } },
    { $sort: { observationCount: -1, latestReportDate: -1, variety: 1, grade: 1 } },
    { $limit: 1 },
  ];
}

function outputBacktest(backtest) {
  if (backtest.status !== 'EVALUATED') return { status: backtest.status, horizonDays: backtest.horizonDays, evaluationCount: backtest.evaluationCount, candidates: null };
  return {
    status: backtest.status,
    horizonDays: backtest.horizonDays,
    evaluationCount: backtest.evaluationCount,
    candidates: Object.fromEntries(Object.entries(backtest.candidates).map(([method, metrics]) => [method, {
      MAE: metrics.MAE, RMSE: metrics.RMSE, evaluationCount: metrics.evaluationCount,
    }])),
  };
}

function errorEnvelope(baselinePrice, backtest, historicalMin, historicalMax) {
  const wma = backtest.candidates?.WEIGHTED_MOVING_AVERAGE;
  if (backtest.status === 'EVALUATED' && wma?.absoluteErrors?.length) {
    const errors = [...wma.absoluteErrors].sort((left, right) => left - right);
    const p90AbsoluteError = errors[Math.ceil(errors.length * 0.9) - 1];
    return {
      method: 'BACKTEST_ERROR_RANGE',
      lowerPrice: Math.max(0, baselinePrice - p90AbsoluteError),
      upperPrice: baselinePrice + p90AbsoluteError,
      historicalBacktestCount: errors.length,
      label: 'Indicative error envelope from historical backtests; not a guaranteed future price range',
    };
  }
  return {
    method: 'HISTORICAL_SCENARIO_ONLY',
    lowerPrice: historicalMin,
    upperPrice: historicalMax,
    historicalBacktestCount: 0,
    label: 'Observed historical minimum and maximum only; not a guaranteed future price range',
  };
}

export async function estimateMarketPrice(query = {}, {
  model = MarketPrice, env = process.env, now = new Date(),
} = {}) {
  const allowed = new Set([...FILTER_FIELDS, 'daysAhead', 'expectedDate']);
  const unknown = Object.keys(query).find((field) => !allowed.has(field));
  if (unknown) throw new ApiError(400, `Unsupported query parameter: ${unknown}`);
  for (const field of ['commodity', 'state', 'district', 'market']) {
    if (typeof query[field] !== 'string' || !query[field].trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  }
  for (const field of ['variety', 'grade']) {
    if (query[field] !== undefined && (typeof query[field] !== 'string' || !query[field].trim())) throw new ApiError(400, `${field} must be a non-empty string`);
  }
  if (query.expectedDate !== undefined && query.daysAhead !== undefined) throw new ApiError(400, 'Provide either expectedDate or daysAhead, not both');
  const maxDaysAhead = positiveInteger(env.FORECAST_MAX_DAYS_AHEAD, 'FORECAST_MAX_DAYS_AHEAD', 365, 3650);
  const daysAhead = query.expectedDate === undefined ? positiveInteger(query.daysAhead, 'daysAhead', 1, maxDaysAhead) : null;
  const windowSize = positiveInteger(env.FORECAST_WINDOW_SIZE, 'FORECAST_WINDOW_SIZE', 7, 365);
  const minimumObservations = positiveInteger(env.FORECAST_MIN_OBSERVATIONS, 'FORECAST_MIN_OBSERVATIONS', windowSize, 365);
  const minBacktestCases = positiveInteger(env.FORECAST_BACKTEST_MIN_TESTS, 'FORECAST_BACKTEST_MIN_TESTS', 3, 1000);

  const [series = null] = await model.aggregate(buildForecastSeriesPipeline(query)).allowDiskUse(true).exec();
  const { observations, invalidCount } = normalizeHistoricalObservations(series?.observations ?? []);
  const coverage = historicalCoverage(observations.map(({ date, price }) => ({ arrivalDate: date, modalPrice: price, unit: 'INR per kg' })));
  const observationCount = observations.length;
  const latest = observations.at(-1) ?? null;
  let targetDate = query.expectedDate === undefined ? null : parseExpectedDate(query.expectedDate);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (targetDate && targetDate < today) throw new ApiError(400, 'expectedDate must not be in the past');
  if (latest && !targetDate) targetDate = new Date(latest.date.getTime() + daysAhead * DAY_MS);
  if (latest && targetDate && targetDate <= latest.date) throw new ApiError(400, 'Forecast date must be after the latest report date');
  const forecastHorizonDays = latest && targetDate ? Math.round((targetDate - latest.date) / DAY_MS) : (daysAhead ?? null);
  if (forecastHorizonDays !== null && forecastHorizonDays > maxDaysAhead) throw new ApiError(400, `Forecast horizon cannot exceed ${maxDaysAhead} days`);

  const dataAvailabilityStatus = observationCount === 0 ? 'NO_HISTORICAL_DATA'
    : observationCount < minimumObservations ? 'INSUFFICIENT_HISTORY' : 'SUFFICIENT_HISTORY';
  const prices = observations.map((item) => item.price);
  const historicalMinimumPrice = prices.length ? Math.min(...prices) : null;
  const historicalMaximumPrice = prices.length ? Math.max(...prices) : null;
  const baselinePrice = dataAvailabilityStatus === 'SUFFICIENT_HISTORY' ? weightedMovingAverage(prices, windowSize) : null;
  const regression = observationCount >= 2 && targetDate ? linearRegressionForecast(observations, targetDate) : null;
  const backtest = evaluateForecastModels(observations, {
    horizonDays: forecastHorizonDays ?? daysAhead ?? 1,
    windowSize,
    minimumTrainingObservations: Math.max(2, Math.min(windowSize, minimumObservations)),
    minimumEvaluationCount: minBacktestCases,
  });

  return {
    market: series ? { state: series.state, district: series.district, market: series.market, commodity: series.commodity, variety: series.variety, grade: series.grade } : {
      state: query.state, district: query.district, market: query.market, commodity: query.commodity, variety: query.variety ?? null, grade: query.grade ?? null,
    },
    latestReportedPrice: latest ? { amount: latest.price, unit: 'INR/kg' } : null,
    estimatedBaselinePrice: baselinePrice === null ? null : { amount: baselinePrice, unit: 'INR/kg', method: 'WEIGHTED_MOVING_AVERAGE_BASELINE', windowSize: Math.min(windowSize, observationCount) },
    linearRegressionForecastCandidate: regression !== null && regression > 0 ? { amount: regression, unit: 'INR/kg', method: 'LINEAR_REGRESSION_CANDIDATE', outsideHistoricalRange: regression < historicalMinimumPrice || regression > historicalMaximumPrice } : null,
    historicalMinimumPrice: historicalMinimumPrice === null ? null : { amount: historicalMinimumPrice, unit: 'INR/kg' },
    historicalMaximumPrice: historicalMaximumPrice === null ? null : { amount: historicalMaximumPrice, unit: 'INR/kg' },
    standardDeviation: prices.length ? { amount: standardDeviation(prices), unit: 'INR/kg' } : null,
    coefficientOfVariationPercent: prices.length ? coefficientOfVariation(prices) : null,
    priceTrend: observationCount >= 2 ? classifyPriceTrend(observations) : 'INSUFFICIENT_HISTORY',
    observationCount,
    invalidRecordCount: invalidCount,
    earliestReportDate: coverage.earliestReportDate,
    latestReportDate: coverage.latestReportDate,
    ...getMarketFreshness(coverage.latestReportDate, { env, now }),
    historicalObservationCount: observationCount,
    expectedSellingDate: targetDate,
    forecastHorizonDays,
    dataAvailabilityStatus,
    forecastMethodUsed: 'WEIGHTED_MOVING_AVERAGE_BASELINE',
    backtesting: outputBacktest(backtest),
    uncertainty: baselinePrice === null
      ? { method: 'INSUFFICIENT_HISTORY', lowerPrice: null, upperPrice: null, historicalBacktestCount: 0, label: 'Insufficient historical observations to estimate a price scenario' }
      : errorEnvelope(baselinePrice, backtest, historicalMinimumPrice, historicalMaximumPrice),
  };
}
