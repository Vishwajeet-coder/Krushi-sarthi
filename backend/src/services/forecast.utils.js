const DAY_MS = 24 * 60 * 60 * 1000;

function readPrice(item) {
  const price = typeof item === 'number' ? item : item?.price;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) throw new TypeError('Prices must be positive finite numbers');
  return price;
}

function windowLength(value, count) {
  const size = value ?? count;
  if (!Number.isInteger(size) || size < 1) throw new TypeError('windowSize must be a positive integer');
  return Math.min(size, count);
}

function sortedValidObservations(observations) {
  if (!Array.isArray(observations)) throw new TypeError('observations must be an array');
  const parsed = observations.map((item) => {
    const price = readPrice(item);
    const dateValue = item?.date ?? item?.arrivalDate;
    const date = dateValue instanceof Date ? new Date(dateValue) : new Date(dateValue);
    if (!Number.isFinite(date.getTime())) throw new TypeError('Each observation must have a valid report date');
    return { date: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())), price };
  }).sort((left, right) => left.date - right.date);
  const byDate = new Map();
  for (const item of parsed) {
    const key = item.date.toISOString().slice(0, 10);
    const group = byDate.get(key) ?? { date: item.date, sum: 0, count: 0 };
    group.sum += item.price;
    group.count += 1;
    byDate.set(key, group);
  }
  return [...byDate.values()].map(({ date, sum, count }) => ({ date, price: sum / count }));
}

function sequencePrices(values) {
  if (!Array.isArray(values)) throw new TypeError('prices must be an array');
  if (values.length > 0 && typeof values[0] !== 'number') return sortedValidObservations(values).map((item) => item.price);
  return values.map(readPrice);
}

export function simpleMovingAverage(values, windowSize) {
  const prices = sequencePrices(values);
  if (prices.length === 0) return null;
  const size = windowLength(windowSize, prices.length);
  const window = prices.slice(-size);
  return window.reduce((sum, price) => sum + price, 0) / window.length;
}

export function weightedMovingAverage(values, windowSize) {
  const prices = sequencePrices(values);
  if (prices.length === 0) return null;
  const size = windowLength(windowSize, prices.length);
  const window = prices.slice(-size);
  let weightedTotal = 0;
  let totalWeight = 0;
  window.forEach((price, index) => {
    const weight = index + 1;
    weightedTotal += price * weight;
    totalWeight += weight;
  });
  return weightedTotal / totalWeight;
}

export function linearRegressionSlope(observations) {
  const rows = sortedValidObservations(observations);
  if (rows.length < 2) return null;
  const origin = rows[0].date.getTime();
  const xs = rows.map((row) => (row.date.getTime() - origin) / DAY_MS);
  const ys = rows.map((row) => row.price);
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  const numerator = xs.reduce((sum, x, i) => sum + (x - meanX) * (ys[i] - meanY), 0);
  const denominator = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  return denominator === 0 ? null : numerator / denominator;
}

export function linearRegressionForecast(observations, targetDate) {
  const rows = sortedValidObservations(observations);
  if (rows.length < 2) return null;
  const target = targetDate instanceof Date ? targetDate : new Date(targetDate);
  if (!Number.isFinite(target.getTime())) throw new TypeError('targetDate must be a valid date');
  const origin = rows[0].date.getTime();
  const xs = rows.map((row) => (row.date.getTime() - origin) / DAY_MS);
  const ys = rows.map((row) => row.price);
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  const slope = linearRegressionSlope(rows);
  const intercept = meanY - slope * meanX;
  return intercept + slope * ((target.getTime() - origin) / DAY_MS);
}

export function standardDeviation(values) {
  const prices = sequencePrices(values);
  if (prices.length === 0) return null;
  const mean = prices.reduce((sum, value) => sum + value, 0) / prices.length;
  const variance = prices.reduce((sum, value) => sum + (value - mean) ** 2, 0) / prices.length;
  return Math.sqrt(variance);
}

export function coefficientOfVariation(values) {
  const prices = sequencePrices(values);
  if (prices.length === 0) return null;
  const mean = prices.reduce((sum, value) => sum + value, 0) / prices.length;
  if (mean === 0) return null;
  return (standardDeviation(prices) / mean) * 100;
}

export function classifyPriceTrend(observations, { volatileCvPercent = 15, trendChangePercent = 3 } = {}) {
  const rows = sortedValidObservations(observations);
  if (rows.length < 2) return 'INSUFFICIENT_HISTORY';
  const values = rows.map((row) => row.price);
  const cv = coefficientOfVariation(values);
  if (cv >= volatileCvPercent) return 'VOLATILE';
  const elapsedDays = (rows.at(-1).date - rows[0].date) / DAY_MS;
  const changePercent = elapsedDays > 0 ? (linearRegressionSlope(rows) * elapsedDays / (values.reduce((a, b) => a + b, 0) / values.length)) * 100 : 0;
  if (changePercent > trendChangePercent) return 'INCREASING';
  if (changePercent < -trendChangePercent) return 'DECREASING';
  return 'STABLE';
}

export function normalizeHistoricalObservations(records = []) {
  const valid = [];
  let invalidCount = 0;
  for (const record of records) {
    try {
      const price = normalizeModalPriceToInrPerKg(record.modalPrice, record.unit);
      const date = record.arrivalDate ?? record.date;
      if (!Number.isFinite(new Date(date).getTime())) throw new TypeError('Invalid report date');
      valid.push({ date, price });
    } catch { invalidCount += 1; }
  }
  const observations = sortedValidObservations(valid);
  return { observations, invalidCount };
}

export function normalizeModalPriceToInrPerKg(value, unit) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new TypeError('Price must be positive and finite');
  if (typeof unit !== 'string') throw new TypeError('Price unit is missing');
  const normalizedUnit = unit.toLowerCase().replace(/[₹]/g, 'inr').replace(/\s+/g, ' ').trim();
  if (/^(inr|rs\.?|rupees?)\s*(per\s*)?(kg|kilogram)s?$/.test(normalizedUnit) || /^(inr|rs\.?)\s*\/\s*kg$/.test(normalizedUnit)) return value;
  if (/^(inr|rs\.?|rupees?)\s*(per\s*)?(quintal|qtl)s?$/.test(normalizedUnit) || /^(inr|rs\.?)\s*\/\s*(quintal|qtl)$/.test(normalizedUnit)) return value / 100;
  throw new TypeError('Price unit is not a supported INR/kg or INR/quintal unit');
}

export function evaluateForecastModels(observations, {
  horizonDays = 1, windowSize = 7, minimumTrainingObservations = windowSize, minimumEvaluationCount = 3,
} = {}) {
  if (!Number.isInteger(horizonDays) || horizonDays < 1) throw new TypeError('horizonDays must be a positive integer');
  const rows = sortedValidObservations(observations);
  const forecasts = { LAST_OBSERVED: [], SIMPLE_MOVING_AVERAGE: [], WEIGHTED_MOVING_AVERAGE: [], LINEAR_REGRESSION: [] };
  for (let index = Math.max(2, minimumTrainingObservations); index < rows.length; index += 1) {
    const training = rows.slice(0, index);
    const actual = rows[index];
    const gap = Math.round((actual.date - training.at(-1).date) / DAY_MS);
    if (gap !== horizonDays) continue;
    const targetDate = actual.date;
    const predictions = {
      LAST_OBSERVED: training.at(-1).price,
      SIMPLE_MOVING_AVERAGE: simpleMovingAverage(training.map((item) => item.price), windowSize),
      WEIGHTED_MOVING_AVERAGE: weightedMovingAverage(training.map((item) => item.price), windowSize),
      LINEAR_REGRESSION: linearRegressionForecast(training, targetDate),
    };
    for (const [method, prediction] of Object.entries(predictions)) {
      if (Number.isFinite(prediction)) forecasts[method].push({ actual: actual.price, predicted: prediction, error: actual.price - prediction });
    }
  }
  const evaluationCount = forecasts.LAST_OBSERVED.length;
  if (evaluationCount < minimumEvaluationCount) return { status: 'INSUFFICIENT_HISTORY', horizonDays, evaluationCount, candidates: null };
  const candidates = Object.fromEntries(Object.entries(forecasts).map(([method, rowsForMethod]) => {
    const errors = rowsForMethod.map((item) => item.error);
    const mae = errors.reduce((sum, error) => sum + Math.abs(error), 0) / errors.length;
    const rmse = Math.sqrt(errors.reduce((sum, error) => sum + error ** 2, 0) / errors.length);
    return [method, { MAE: mae, RMSE: rmse, evaluationCount: errors.length, absoluteErrors: errors.map(Math.abs) }];
  }));
  return { status: 'EVALUATED', horizonDays, evaluationCount, candidates };
}

export function historicalCoverage(records = []) {
  const { observations, invalidCount } = normalizeHistoricalObservations(records);
  return {
    observationCount: observations.length,
    earliestReportDate: observations[0]?.date ?? null,
    latestReportDate: observations.at(-1)?.date ?? null,
    invalidRecordCount: invalidCount,
    observations,
  };
}
