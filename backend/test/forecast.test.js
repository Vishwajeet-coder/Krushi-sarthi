import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPriceTrend, coefficientOfVariation, evaluateForecastModels, historicalCoverage,
  linearRegressionForecast, linearRegressionSlope, normalizeHistoricalObservations,
  normalizeModalPriceToInrPerKg, simpleMovingAverage, standardDeviation, weightedMovingAverage,
} from '../src/services/forecast.utils.js';
import { buildForecastSeriesPipeline, estimateMarketPrice } from '../src/services/forecast.service.js';

const dated = (prices, start = '2026-01-01') => prices.map((price, index) => ({
  date: new Date(Date.parse(`${start}T00:00:00.000Z`) + index * 86400000), price,
}));
const query = { commodity: 'Pomegranate', state: 'Maharashtra', district: 'Pune', market: 'Pune' };

test('simple and weighted moving averages calculate using full precision and recent weights', () => {
  const values = [58, 59, 60, 62, 61, 64, 65];
  assert.equal(simpleMovingAverage(values), 61.285714285714285);
  assert.ok(Math.abs(weightedMovingAverage(values) - 62.4285714286) < 1e-9);
  assert.equal(weightedMovingAverage([1, 2, 3], 2), 2.6666666666666665);
});

test('classifies increasing, decreasing, stable and highly volatile price series', () => {
  assert.equal(classifyPriceTrend(dated([50, 55, 60, 65])), 'INCREASING');
  assert.equal(classifyPriceTrend(dated([65, 60, 55, 50])), 'DECREASING');
  assert.equal(classifyPriceTrend(dated([60, 60, 60, 60])), 'STABLE');
  assert.equal(classifyPriceTrend(dated([40, 60, 40, 60])), 'VOLATILE');
});

test('uses actual date gaps in regression and handles missing dates', () => {
  const observations = [
    { date: '2026-01-01', price: 10 }, { date: '2026-01-03', price: 30 }, { date: '2026-01-06', price: 60 },
  ];
  assert.ok(Math.abs(linearRegressionSlope(observations) - 10) < 1e-10);
  assert.ok(Math.abs(linearRegressionForecast(observations, '2026-01-08') - 80) < 1e-10);
});

test('calculates population standard deviation and coefficient of variation safely', () => {
  assert.equal(standardDeviation([10, 10, 10]), 0);
  assert.equal(coefficientOfVariation([10, 10, 10]), 0);
  assert.equal(standardDeviation([]), null);
  assert.throws(() => standardDeviation([1, 0, 2]), /positive finite/);
});

test('deduplicates report dates, excludes invalid records and normalizes known units to INR/kg', () => {
  const result = normalizeHistoricalObservations([
    { arrivalDate: '2026-01-02', modalPrice: 6000, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-01', modalPrice: 5000, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-02T10:00:00Z', modalPrice: 7000, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-03', modalPrice: 0, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-04', modalPrice: 100, unit: 'unconfirmed unit' },
    { arrivalDate: 'not-a-date', modalPrice: 100, unit: 'INR/kg' },
  ]);
  assert.equal(result.observations.length, 2);
  assert.deepEqual(result.observations.map((item) => item.price), [50, 65]);
  assert.equal(result.invalidCount, 3);
  assert.equal(normalizeModalPriceToInrPerKg(65, 'INR per kg'), 65);
});

test('reports distinct historical coverage dates only', () => {
  const coverage = historicalCoverage([
    { arrivalDate: '2026-01-01', modalPrice: 5000, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-01T12:00:00Z', modalPrice: 5100, unit: 'INR per quintal' },
    { arrivalDate: '2026-01-04', modalPrice: 6000, unit: 'INR per quintal' },
  ]);
  assert.equal(coverage.observationCount, 2);
  assert.equal(coverage.earliestReportDate.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(coverage.latestReportDate.toISOString(), '2026-01-04T00:00:00.000Z');
});

test('rolling backtest scores all candidates at one horizon using only earlier observations', () => {
  const result = evaluateForecastModels(dated([10, 20, 30, 40]), {
    horizonDays: 1, windowSize: 2, minimumTrainingObservations: 2, minimumEvaluationCount: 1,
  });
  assert.equal(result.status, 'EVALUATED');
  assert.equal(result.evaluationCount, 2);
  assert.equal(result.candidates.LAST_OBSERVED.MAE, 10);
  assert.equal(result.candidates.SIMPLE_MOVING_AVERAGE.MAE, 15);
  assert.ok(Math.abs(result.candidates.WEIGHTED_MOVING_AVERAGE.MAE - 40 / 3) < 1e-10);
  assert.equal(result.candidates.LINEAR_REGRESSION.MAE, 0);
});

test('backtest returns INSUFFICIENT_HISTORY when same-horizon test cases are unavailable', () => {
  const result = evaluateForecastModels(dated([10, 20, 30, 40]), {
    horizonDays: 2, windowSize: 2, minimumTrainingObservations: 2, minimumEvaluationCount: 2,
  });
  assert.equal(result.status, 'INSUFFICIENT_HISTORY');
  assert.equal(result.evaluationCount, 0);
});

test('forecast query pipeline uses exact requested series filters including grade', () => {
  const pipeline = buildForecastSeriesPipeline({ ...query, variety: 'Bhagwa', grade: 'FAQ' });
  assert.equal(pipeline[0].$match.grade.$regex, '^FAQ$');
  assert.equal(pipeline[1].$sort.arrivalDate, 1);
  assert.deepEqual(pipeline[2].$group.reportDates, { $addToSet: '$arrivalDate' });
  assert.equal(pipeline.at(-1).$limit, 1);
});

test('forecast service returns an explicitly labelled WMA baseline and requested horizon', async () => {
  const rows = dated([58, 59, 60, 62, 61, 64, 65]).map(({ date, price }) => ({ date, modalPrice: price * 100, unit: 'INR per quintal' }));
  const model = { aggregate: () => ({ allowDiskUse() { return this; }, exec: async () => [{
    state: 'Maharashtra', district: 'Pune', market: 'Pune', commodity: 'Pomegranate', variety: 'Bhagwa', grade: 'FAQ', observations: rows,
  }] }) };
  const result = await estimateMarketPrice({ ...query, variety: 'Bhagwa', grade: 'FAQ', daysAhead: '2' }, { model, env: {}, now: new Date('2026-01-08T00:00:00Z') });
  assert.equal(result.estimatedBaselinePrice.method, 'WEIGHTED_MOVING_AVERAGE_BASELINE');
  assert.ok(Math.abs(result.estimatedBaselinePrice.amount - 62.4285714286) < 1e-9);
  assert.equal(result.forecastHorizonDays, 2);
  assert.equal(result.expectedSellingDate.toISOString(), '2026-01-09T00:00:00.000Z');
  assert.equal(result.observationCount, 7);
  assert.equal(result.dataAvailabilityStatus, 'SUFFICIENT_HISTORY');
  assert.equal(result.freshnessStatus, 'FRESH');
  assert.equal(result.historicalObservationCount, 7);
  assert.equal(result.dataAgeDays, 1);
});

test('forecast service returns insufficient history instead of fabricating a baseline', async () => {
  const model = { aggregate: () => ({ allowDiskUse() { return this; }, exec: async () => [{ observations: dated([50, 52, 53]).map(({ date, price }) => ({ date, modalPrice: price, unit: 'INR/kg' })) }] }) };
  const result = await estimateMarketPrice(query, { model, env: {}, now: new Date('2026-01-08T00:00:00Z') });
  assert.equal(result.dataAvailabilityStatus, 'INSUFFICIENT_HISTORY');
  assert.equal(result.estimatedBaselinePrice, null);
  assert.equal(result.uncertainty.method, 'INSUFFICIENT_HISTORY');
});

test('forecast freshness uses report dates and reports stale and unknown states', async () => {
  const datedRows = (date) => [{ date: new Date(date), modalPrice: 6500, unit: 'INR per quintal' }];
  const buildModel = (observations) => ({ aggregate: () => ({ allowDiskUse() { return this; }, exec: async () => [{ observations }] }) });
  const stale = await estimateMarketPrice(query, { model: buildModel(datedRows('2026-01-01T00:00:00Z')), env: { MARKET_DATA_FRESHNESS_DAYS: '3' }, now: new Date('2026-01-10T00:00:00Z') });
  assert.equal(stale.freshnessStatus, 'STALE');
  assert.equal(stale.dataAgeDays, 9);
  assert.equal(stale.latestReportDate.toISOString(), '2026-01-01T00:00:00.000Z');
  const unknown = await estimateMarketPrice(query, { model: buildModel([]), now: new Date('2026-01-10T00:00:00Z') });
  assert.equal(unknown.freshnessStatus, 'UNKNOWN');
  assert.equal(unknown.dataAgeDays, null);
  assert.equal(unknown.historicalObservationCount, 0);
});

test('forecast validates missing scope fields, grade inputs and horizon', async () => {
  const model = { aggregate: () => assert.fail('invalid query should not run aggregate') };
  await assert.rejects(estimateMarketPrice({ commodity: 'Pomegranate' }, { model }), /state must be/);
  await assert.rejects(estimateMarketPrice({ ...query, grade: { $ne: 'FAQ' } }, { model }), /grade must be/);
  await assert.rejects(estimateMarketPrice({ ...query, daysAhead: '0' }, { model }), /daysAhead/);
});
