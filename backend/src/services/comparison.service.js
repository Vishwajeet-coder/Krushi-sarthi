import { findAllEligibleMarkets } from './marketDiscovery.service.js';
import { estimateMarketPrice } from './forecast.service.js';
import { estimateSellingCosts, resolveSellingCostConfiguration } from './costEstimate.service.js';
import { getTransportationCost } from './transport.service.js';
import { calculateSellingCosts } from './costCalculation.service.js';
import { chooseOverallRecommendation, classifyMarketDecision, explainRecommendation, rankMarkets } from './recommendation.service.js';
import { ApiError } from '../utils/ApiError.js';
import { getMarketFreshness } from './marketFreshness.js';

const COST_OVERRIDE_FIELDS = new Set(['sortingRate', 'boxCapacity', 'costPerBox', 'transportQuotation', 'loadingCost', 'unloadingCost', 'fixedMarketCharges', 'marketChargePercentage', 'lossPercentage', 'preDispatchLossPercentage', 'transitLossPercentage', 'otherExpenses']);
const SCOPES = new Set(['DISTRICT', 'STATE', 'MULTIPLE_STATES', 'ALL_INDIA']);

function text(value, field, required = true) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value.trim().replace(/\s+/g, ' ');
}

function finiteNumber(value, field, { minimum = 0, maximum = Infinity, minimumExclusive = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new ApiError(400, `${field} must be a number`);
  if ((minimumExclusive && value <= minimum) || (!minimumExclusive && value < minimum) || value > maximum) throw new ApiError(400, `${field} is outside the allowed range`);
  return value;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, 'expectedSellingDate must use YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, 'expectedSellingDate must be a valid YYYY-MM-DD date');
  return date;
}

function parseRequest(body, env, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Request body must be a JSON object');
  const allowed = new Set(['commodity', 'variety', 'grade', 'quantity', 'localOffer', 'location', 'scope', 'states', 'expectedSellingDate', 'daysAhead', 'minimumGainPercentage', 'costOverridesByMarket', 'sortBy', 'page', 'limit', 'allowDemoRates']);
  const unknown = Object.keys(body).find((field) => !allowed.has(field));
  if (unknown) throw new ApiError(400, `Unsupported input field: ${unknown}`);
  const commodity = text(body.commodity, 'commodity');
  const variety = text(body.variety, 'variety', false);
  const grade = text(body.grade, 'grade');
  const quantity = finiteNumber(body.quantity, 'quantity', { minimum: 0, minimumExclusive: true });
  const localOffer = finiteNumber(body.localOffer, 'localOffer');
  if (!body.location || typeof body.location !== 'object' || Array.isArray(body.location)) throw new ApiError(400, 'location must include farmer state and district');
  const unknownLocationField = Object.keys(body.location).find((field) => !['state', 'district'].includes(field));
  if (unknownLocationField) throw new ApiError(400, `Unsupported location field: ${unknownLocationField}`);
  const state = text(body.location.state, 'location.state');
  const district = text(body.location.district, 'location.district');
  const scope = text(body.scope, 'scope').toUpperCase();
  if (!SCOPES.has(scope)) throw new ApiError(400, `scope must be one of ${[...SCOPES].join(', ')}`);
  let states;
  if (scope === 'MULTIPLE_STATES') {
    if (!Array.isArray(body.states) || body.states.length === 0) throw new ApiError(400, 'MULTIPLE_STATES scope requires a non-empty states array');
    states = [...new Set(body.states.map((value, index) => text(value, `states[${index}]`)))];
  } else if (body.states !== undefined) throw new ApiError(400, 'states is only valid with MULTIPLE_STATES scope');
  const expectedSellingDate = body.expectedSellingDate === undefined ? undefined : validDate(body.expectedSellingDate);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (expectedSellingDate && expectedSellingDate < today) throw new ApiError(400, 'expectedSellingDate must not be in the past');
  if (expectedSellingDate && body.daysAhead !== undefined) throw new ApiError(400, 'Provide either expectedSellingDate or daysAhead, not both');
  const daysAhead = expectedSellingDate ? undefined : body.daysAhead === undefined ? 1 : finiteNumber(body.daysAhead, 'daysAhead', { minimum: 0, maximum: Number(env.FORECAST_MAX_DAYS_AHEAD) || 365, minimumExclusive: true });
  if (daysAhead !== undefined && !Number.isInteger(daysAhead)) throw new ApiError(400, 'daysAhead must be a positive integer');
  const minimumGainPercentage = body.minimumGainPercentage === undefined
    ? finiteNumber(Number(env.COMPARISON_MIN_GAIN_PERCENTAGE ?? 5), 'COMPARISON_MIN_GAIN_PERCENTAGE', { maximum: 100 })
    : finiteNumber(body.minimumGainPercentage, 'minimumGainPercentage', { maximum: 100 });
  const sortBy = body.sortBy ?? 'EXPECTED_NET_INCOME';
  if (!['EXPECTED_NET_INCOME', 'DOWNSIDE_NET_INCOME'].includes(sortBy)) throw new ApiError(400, 'sortBy must be EXPECTED_NET_INCOME or DOWNSIDE_NET_INCOME');
  const page = body.page === undefined ? 1 : finiteNumber(body.page, 'page', { minimum: 1 });
  const limit = body.limit === undefined ? 20 : finiteNumber(body.limit, 'limit', { minimum: 1, maximum: 100 });
  if (!Number.isInteger(page) || !Number.isInteger(limit)) throw new ApiError(400, 'page and limit must be integers');
  const allowDemoRates = body.allowDemoRates ?? false;
  if (typeof allowDemoRates !== 'boolean') throw new ApiError(400, 'allowDemoRates must be a boolean');
  const costOverridesByMarket = body.costOverridesByMarket ?? {};
  if (!costOverridesByMarket || typeof costOverridesByMarket !== 'object' || Array.isArray(costOverridesByMarket)) throw new ApiError(400, 'costOverridesByMarket must be an object keyed by market');
  for (const [key, overrides] of Object.entries(costOverridesByMarket)) {
    if (!key.trim() || !overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new ApiError(400, 'Each market cost override must be a named object');
    const badField = Object.keys(overrides).find((field) => !COST_OVERRIDE_FIELDS.has(field));
    if (badField) throw new ApiError(400, `Unsupported cost override: ${badField}`);
    for (const [field, value] of Object.entries(overrides)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new ApiError(400, `${key}.${field} must be a number`);
      if (field === 'boxCapacity' ? value <= 0 : value < 0) throw new ApiError(400, `${key}.${field} is outside the allowed range`);
      if (['lossPercentage', 'preDispatchLossPercentage', 'transitLossPercentage', 'marketChargePercentage'].includes(field) && value >= 100) throw new ApiError(400, `${key}.${field} must be less than 100`);
    }
  }
  return { commodity, variety, grade, quantity, localOffer, location: { state, district }, scope, states, expectedSellingDate, daysAhead, minimumGainPercentage, sortBy, page, limit, allowDemoRates, costOverridesByMarket };
}

function makeEligibleQuery(input) {
  const query = { commodity: input.commodity, scope: input.scope, includeStale: 'true', ...(input.variety ? { variety: input.variety } : {}) };
  if (input.scope === 'DISTRICT') Object.assign(query, { state: input.location.state, district: input.location.district });
  if (input.scope === 'STATE') query.state = input.location.state;
  if (input.scope === 'MULTIPLE_STATES') query.states = input.states.join(',');
  return query;
}

function getMarketOverrides(overrides, market) {
  const fullKey = `${market.state}|${market.district}|${market.market}`;
  return overrides[fullKey] ?? overrides[market.market] ?? {};
}

async function mapWithConcurrency(items, maxConcurrency, operation) {
  const output = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      try { output[index] = await operation(items[index], index); }
      catch (error) { output[index] = { failed: true, error }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(maxConcurrency, items.length) }, () => worker()));
  return output;
}

function classifyError(error) {
  if (/cost configuration is missing or incomplete/i.test(error.message)) return 'MISSING_COST_CONFIGURATION';
  if (/transport/i.test(error.message)) return 'MISSING_OR_INVALID_TRANSPORT_COST';
  if (/grade/i.test(error.message)) return 'INCOMPATIBLE_GRADE';
  if (/date|horizon/i.test(error.message)) return 'INVALID_MARKET_FORECAST_HORIZON';
  return 'MARKET_EVALUATION_FAILED';
}

function forecastRequest(input, market, travelDays) {
  const common = {
    commodity: market.commodity, state: market.state, district: market.district, market: market.market,
    variety: market.variety, grade: market.grade,
  };
  if (input.expectedSellingDate) {
    const arrival = new Date(input.expectedSellingDate.getTime() + travelDays * 86400000);
    return { ...common, expectedDate: arrival.toISOString().slice(0, 10) };
  }
  return { ...common, daysAhead: input.daysAhead + travelDays };
}

function reprice(costResult, input, price) {
  const apmc = costResult.directApmc;
  const expenses = apmc.expenses;
  return calculateSellingCosts({
    commodity: input.commodity, quantity: input.quantity, localOffer: input.localOffer, marketPrice: price,
    sortingRate: expenses.sorting.ratePerKg, boxCapacity: expenses.packaging.boxCapacityKg,
    costPerBox: expenses.packaging.costPerBox, loadingCost: expenses.loadingCost, unloadingCost: expenses.unloadingCost,
    fixedMarketCharges: expenses.fixedMarketCharges, marketChargePercentage: expenses.marketChargePercentage,
    preDispatchLossPercentage: apmc.produce.preDispatchLossPercentage,
    transitLossPercentage: apmc.produce.transitLossPercentage, otherExpenses: expenses.otherExpenses,
  }, {
    ...expenses.transportation, status: 'AVAILABLE', totalCost: expenses.transportation.amount,
  });
}

async function evaluateMarket(market, input, dependencies) {
  if (input.grade.toLocaleLowerCase('en-IN') !== String(market.grade).toLocaleLowerCase('en-IN')) {
    return { excluded: true, reason: 'INCOMPATIBLE_GRADE', market: market.market, state: market.state, district: market.district, actualGrade: market.grade, requestedGrade: input.grade };
  }
  if (market.freshnessStatus !== 'FRESH') return { excluded: true, reason: 'STALE_MARKET_REPORT', market: market.market, state: market.state, district: market.district };
  const overrides = getMarketOverrides(input.costOverridesByMarket, market);
  const costInput = {
    commodity: input.commodity, quantity: input.quantity, localOffer: input.localOffer, marketPrice: 0,
    sourceState: input.location.state, sourceDistrict: input.location.district,
    destinationState: market.state, destinationDistrict: market.district, destinationMarket: market.market,
    ...overrides,
  };
  const resolvedCostConfiguration = await dependencies.resolveCosts(costInput, { requireCompleteCostInputs: true });
  const costConfig = resolvedCostConfiguration.costs;
  const dispatchedQuantity = input.quantity * (1 - costConfig.preDispatchLossPercentage / 100);
  const transportResult = await dependencies.getTransport({
    sourceState: input.location.state, sourceDistrict: input.location.district,
    destinationState: market.state, destinationDistrict: market.district, destinationMarket: market.market,
    commodity: input.commodity, quantityKg: dispatchedQuantity,
    transportQuotation: overrides.transportQuotation,
  });
  const travelDays = Number.isFinite(transportResult.travelTimeDays) && transportResult.travelTimeDays >= 0 ? Math.ceil(transportResult.travelTimeDays) : 0;
  const forecast = await dependencies.forecast(forecastRequest(input, market, travelDays), { env: dependencies.env, now: dependencies.now });
  const freshness = getMarketFreshness(forecast.latestReportDate, { env: dependencies.env, now: dependencies.now });
  if (freshness.freshnessStatus !== 'FRESH') {
    return { excluded: true, reason: 'STALE_MARKET_REPORT', market: market.market, state: market.state, district: market.district, latestReportDate: forecast.latestReportDate };
  }
  if (forecast.dataAvailabilityStatus !== 'SUFFICIENT_HISTORY' || !forecast.estimatedBaselinePrice) {
    return {
      excluded: true, reason: 'INSUFFICIENT_HISTORICAL_DATA', market: market.market, state: market.state,
      district: market.district, grade: market.grade, observationCount: forecast.observationCount,
      forecastReliability: forecast.backtesting?.status, transportStatus: transportResult.status,
      latestReportDate: forecast.latestReportDate,
    };
  }
  const demoRate = transportResult.source === 'STORED_ESTIMATE' && /\bDEMO\b/i.test(transportResult.rateSource ?? '');
  if (demoRate && !input.allowDemoRates) {
    return { excluded: true, reason: 'DEMO_TRANSPORT_RATE_REQUIRES_SIMULATION_MODE', market: market.market, state: market.state, district: market.district, rateSource: transportResult.rateSource };
  }
  costInput.marketPrice = forecast.estimatedBaselinePrice.amount;
  const cost = await dependencies.estimateCosts(costInput, {
    transportResult, resolvedCosts: costConfig,
    resolvedConfigurationSource: resolvedCostConfiguration.costConfigurationSource,
    requireCompleteCostInputs: true,
  });
  if (cost.directApmc.status !== 'ESTIMATED') return { excluded: true, reason: 'MISSING_TRANSPORT_COST', market: market.market, state: market.state, district: market.district, costs: cost.directApmc.expenses };
  const scenario = forecast.uncertainty;
  const scenarioAvailable = Number.isFinite(scenario?.lowerPrice) && Number.isFinite(scenario?.upperPrice) && scenario.lowerPrice >= 0 && scenario.upperPrice >= scenario.lowerPrice;
  const downside = scenarioAvailable ? reprice(cost, input, scenario.lowerPrice) : null;
  const upside = scenarioAvailable ? reprice(cost, input, scenario.upperPrice) : null;
  const statisticallySupported = scenarioAvailable && scenario.method === 'BACKTEST_ERROR_RANGE' && forecast.backtesting?.status === 'EVALUATED';
  const localIncome = cost.localAgent.income;
  const expectedNetIncome = cost.directApmc.netIncome;
  const expectedGain = expectedNetIncome - localIncome;
  const gainPercentage = localIncome > 0 ? (expectedGain / localIncome) * 100 : null;
  const recommendation = classifyMarketDecision({
    localAgentIncome: localIncome, expectedNetIncome,
    downsideNetIncome: downside?.directApmc.netIncome,
    downsideSupported: statisticallySupported,
    downsideEvidenceStatus: statisticallySupported ? 'BACKTEST_ERROR_RANGE' : scenarioAvailable ? 'HISTORICAL_SCENARIO_ONLY' : 'INSUFFICIENT_HISTORY',
    minimumGainPercentage: input.minimumGainPercentage,
    dataAdequate: true,
  });
  return {
    market: market.market, state: market.state, district: market.district,
    commodity: market.commodity, variety: market.variety, grade: market.grade,
    expectedPrice: forecast.estimatedBaselinePrice.amount,
    expectedNetIncome,
    expectedGainComparedWithLocalAgent: expectedGain,
    gainPercentage,
    downsideNetIncome: downside?.directApmc.netIncome ?? null,
    upsideNetIncome: upside?.directApmc.netIncome ?? null,
    downsideDifferenceFromLocalAgent: downside ? downside.directApmc.netIncome - localIncome : null,
    priceScenarioSource: scenario?.method ?? 'UNAVAILABLE',
    priceScenarioLabel: scenario?.label ?? 'No supported downside scenario is available',
    downsideSupported: statisticallySupported,
    riskEvidenceStatus: statisticallySupported ? 'BACKTEST_ERROR_RANGE' : scenarioAvailable ? 'HISTORICAL_SCENARIO_ONLY' : 'INSUFFICIENT_HISTORY',
    breakEvenSellingPrice: cost.directApmc.breakEvenSellingPricePerKg,
    costs: cost.directApmc,
    localAgentIncome: localIncome,
    priceTrend: forecast.priceTrend,
    volatility: forecast.coefficientOfVariationPercent,
    observationCount: forecast.observationCount,
    latestReportDate: forecast.latestReportDate,
    priceFreshnessStatus: freshness.freshnessStatus,
    dataAgeDays: freshness.dataAgeDays,
    forecastHorizonDays: forecast.forecastHorizonDays,
    expectedSellingDate: input.expectedSellingDate ?? new Date(new Date(forecast.latestReportDate).getTime() + input.daysAhead * 86400000),
    expectedArrivalDate: forecast.expectedSellingDate,
    travelTimeDays: transportResult.travelTimeDays ?? null,
    travelTimeStatus: Number.isFinite(transportResult.travelTimeDays) ? 'ESTIMATED' : 'UNAVAILABLE',
    forecastMethod: forecast.forecastMethodUsed,
    forecastReliability: forecast.backtesting?.status === 'EVALUATED' ? 'BACKTEST_EVALUATED' : 'INSUFFICIENT_BACKTEST_HISTORY',
    backtesting: forecast.backtesting,
    transportSource: transportResult.source,
    transportRateSource: transportResult.rateSource,
    isSimulation: demoRate,
    recommendation,
  };
}

export async function compareSellingOptions(body = {}, {
  findMarkets = findAllEligibleMarkets,
  forecast = estimateMarketPrice,
  getTransport = getTransportationCost,
  estimateCosts = estimateSellingCosts,
  resolveCosts = resolveSellingCostConfiguration,
  env = process.env,
  concurrency = 4,
  now = new Date(),
} = {}) {
  const input = parseRequest(body, env, now);
  const marketQuery = makeEligibleQuery(input);
  const candidates = await findMarkets(marketQuery, { env, now });
  if (!Array.isArray(candidates)) throw new Error('Eligible market service returned an invalid result');
  const localAgentIncome = input.quantity * input.localOffer;
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('concurrency must be a positive integer');
  const processed = await mapWithConcurrency(candidates, Math.max(1, Math.min(8, concurrency)), (market) => evaluateMarket(market, input, { forecast, getTransport, estimateCosts, resolveCosts, env, now }));
  const evaluated = [];
  const excluded = [];
  processed.forEach((item, index) => {
    if (item?.failed) excluded.push({
      market: candidates[index]?.market ?? 'Unknown market', state: candidates[index]?.state ?? null, district: candidates[index]?.district ?? null,
      reason: classifyError(item.error),
      message: item.error.isOperational ? item.error.message : 'This market could not be evaluated due to a service error.',
    });
    else if (item.excluded) excluded.push(item);
    else evaluated.push(item);
  });
  const ranked = rankMarkets(evaluated, input.sortBy);
  const overall = chooseOverallRecommendation(ranked);
  const start = (input.page - 1) * input.limit;
  const pageMarkets = ranked.slice(start, start + input.limit);
  const highestExpectedReturn = [...evaluated].sort((a, b) => b.expectedNetIncome - a.expectedNetIncome)[0] ?? null;
  const withDownside = evaluated.filter((item) => item.downsideSupported && Number.isFinite(item.downsideNetIncome));
  const bestSupportedDownside = withDownside.sort((a, b) => b.downsideNetIncome - a.downsideNetIncome)[0] ?? null;
  const simulation = evaluated.some((item) => item.isSimulation);
  const recommendation = { ...overall, explanation: explainRecommendation(overall, { localAgentIncome, minimumGainPercentage: input.minimumGainPercentage }) };
  return {
    farmerInput: {
      commodity: input.commodity, variety: input.variety ?? null, grade: input.grade,
      quantity: input.quantity, localOffer: input.localOffer, location: input.location,
      scope: input.scope, states: input.states ?? null,
      expectedSellingDate: input.expectedSellingDate ?? null, daysAhead: input.daysAhead ?? null,
      minimumGainPercentage: input.minimumGainPercentage,
      minimumGainThresholdNote: 'Prototype setting; not scientifically validated',
    },
    localAgentIncome,
    eligibleMarketCount: candidates.length,
    marketsEvaluated: evaluated.length,
    marketsExcluded: excluded.length,
    totalRankedMarkets: ranked.length,
    page: input.page, limit: input.limit, totalPages: Math.ceil(ranked.length / input.limit), sortBy: input.sortBy,
    highestExpectedReturn: highestExpectedReturn ? { market: highestExpectedReturn.market, state: highestExpectedReturn.state, district: highestExpectedReturn.district, netIncome: highestExpectedReturn.expectedNetIncome } : null,
    bestSupportedDownside: bestSupportedDownside ? { market: bestSupportedDownside.market, state: bestSupportedDownside.state, district: bestSupportedDownside.district, netIncome: bestSupportedDownside.downsideNetIncome, scenarioSource: bestSupportedDownside.priceScenarioSource } : null,
    overallRecommendation: recommendation,
    explanation: recommendation.explanation,
    rankedMarkets: pageMarkets,
    excludedMarkets: excluded,
    missingDataWarnings: excluded.map((item) => ({ market: item.market, reason: item.reason, message: item.message ?? `Market excluded: ${item.reason}` })),
    comparisonMode: simulation ? 'SIMULATION' : 'ESTIMATE',
    simulationDisclaimer: simulation ? 'One or more results use DEMO transport data and are for simulation only.' : null,
    estimateStatement: 'All market prices and net incomes are estimates based on stored historical data and entered or configured costs.',
  };
}
