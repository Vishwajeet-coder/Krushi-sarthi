import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSellingOptions } from '../src/services/comparison.service.js';
import { estimateSellingCosts } from '../src/services/costEstimate.service.js';
import { classifyMarketDecision, chooseOverallRecommendation, rankMarkets } from '../src/services/recommendation.service.js';

const request = {
  commodity: 'Pomegranate', variety: 'Bhagwa', grade: 'A', quantity: 100,
  localOffer: 50, location: { state: 'Maharashtra', district: 'Pune' }, scope: 'ALL_INDIA',
  minimumGainPercentage: 5, daysAhead: 2,
};
const market = (name, state = 'Maharashtra', grade = 'A') => ({
  market: name, state, district: 'Pune', commodity: 'Pomegranate', variety: 'Bhagwa', grade,
  freshnessStatus: 'FRESH', latestReportDate: new Date('2026-01-01T00:00:00Z'),
});
const config = {
  commodity: 'Pomegranate', destinationMarket: null, sortingRate: 0, boxCapacity: 20, costPerBox: 0,
  loadingCost: 0, unloadingCost: 0, fixedMarketCharges: 0, marketChargePercentage: 0,
  lossPercentage: 0, otherExpenses: 0,
};
const dependencies = ({ markets = [market('Market A')], prices = {}, transport = {}, configRows = [config], failMarket } = {}) => ({
  now: new Date('2026-01-03T00:00:00Z'),
  findMarkets: async (query) => { assert.equal(query.scope, request.scope); return markets; },
  getTransport: async ({ destinationMarket, transportQuotation }) => {
    if (transportQuotation !== undefined) return { status: 'AVAILABLE', source: 'MANUAL', totalCost: transportQuotation, rateSource: 'Farmer-entered quotation', isEstimated: false };
    if (transport[destinationMarket]) return transport[destinationMarket];
    return { status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost: 100, ratePerKg: 1, minimumCharge: 0, rateSource: 'verified route table', isEstimated: false };
  },
  resolveCosts: async (body) => {
    const stored = configRows.find((row) => !row.destinationMarket || row.destinationMarket === body.destinationMarket) ?? {};
    const fields = ['sortingRate', 'boxCapacity', 'costPerBox', 'loadingCost', 'unloadingCost', 'fixedMarketCharges', 'marketChargePercentage', 'otherExpenses'];
    const costs = Object.fromEntries(fields.map((field) => [field, body[field] ?? stored[field] ?? (field === 'boxCapacity' ? undefined : 0)]));
    costs.preDispatchLossPercentage = body.preDispatchLossPercentage ?? stored.preDispatchLossPercentage ?? 0;
    costs.transitLossPercentage = body.transitLossPercentage ?? body.lossPercentage ?? stored.transitLossPercentage ?? stored.lossPercentage ?? 0;
    costs.lossPercentage = costs.transitLossPercentage;
    if (costs.boxCapacity === undefined) throw Object.assign(new Error('A selling cost configuration is missing or incomplete'), { isOperational: true });
    return { costs, costConfigurationSource: 'TEST_CONFIGURATION' };
  },
  forecast: async (query) => {
    if (query.market === failMarket) throw new Error('mock failure');
    const result = prices[query.market] ?? { expected: 70, lower: 52, upper: 80, observations: 10, reliability: 'EVALUATED' };
    return {
      dataAvailabilityStatus: result.status ?? 'SUFFICIENT_HISTORY',
      estimatedBaselinePrice: result.status && result.status !== 'SUFFICIENT_HISTORY' ? null : { amount: result.expected, method: 'WEIGHTED_MOVING_AVERAGE_BASELINE' },
      uncertainty: { method: result.scenarioMethod ?? 'BACKTEST_ERROR_RANGE', lowerPrice: result.lower, upperPrice: result.upper, label: 'test scenario' },
      priceTrend: result.trend ?? 'STABLE', coefficientOfVariationPercent: 4,
      observationCount: result.observations, latestReportDate: new Date('2026-01-01T00:00:00Z'),
      forecastHorizonDays: query.daysAhead ?? 2,
      expectedSellingDate: query.expectedDate ? new Date(`${query.expectedDate}T00:00:00Z`) : new Date(new Date('2026-01-01T00:00:00Z').getTime() + query.daysAhead * 86400000),
      forecastMethodUsed: 'WEIGHTED_MOVING_AVERAGE_BASELINE',
      backtesting: { status: result.reliability ?? 'EVALUATED' },
    };
  },
  estimateCosts: (body, options) => estimateSellingCosts(body, {
    ...options,
    configModel: { find: () => ({ sort() { return this; }, lean: async () => configRows }) },
  }),
});

test('classifies all decision outcomes and handles equal income', () => {
  const shared = { localAgentIncome: 5000, minimumGainPercentage: 5 };
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 6000, downsideNetIncome: 5000, downsideSupported: true, downsideEvidenceStatus: 'BACKTEST_ERROR_RANGE' }), 'APMC_PREFERRED');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 6000, downsideNetIncome: 5000, downsideSupported: true, downsideEvidenceStatus: 'HISTORICAL_SCENARIO_ONLY' }), 'HIGHER_RETURN_WITH_RISK');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 4900, downsideNetIncome: 4500, downsideSupported: true }), 'LOCAL_PREFERRED');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 5100, downsideNetIncome: 4800, downsideSupported: true }), 'LOW_GAIN');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 6000, downsideNetIncome: 4800, downsideSupported: true }), 'HIGHER_RETURN_WITH_RISK');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 6000, downsideSupported: false }), 'HIGHER_RETURN_WITH_RISK');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 6000, dataAdequate: false }), 'INSUFFICIENT_DATA');
  assert.equal(classifyMarketDecision({ ...shared, expectedNetIncome: 5000 }), 'LOCAL_PREFERRED');
});

test('compares multiple markets, ranks all results before applying pagination', async () => {
  const result = await compareSellingOptions({ ...request, limit: 1, page: 2 }, dependencies({ markets: [market('Market B', 'Karnataka'), market('Market A'), market('Market C', 'Delhi')] }));
  assert.equal(result.eligibleMarketCount, 3);
  assert.equal(result.marketsEvaluated, 3);
  assert.equal(result.totalRankedMarkets, 3);
  assert.equal(result.totalPages, 3);
  assert.equal(result.rankedMarkets.length, 1);
  assert.equal(result.highestExpectedReturn.netIncome, 6900);
  assert.equal(result.overallRecommendation.classification, 'APMC_PREFERRED');
});

test('returns insufficient overall recommendation when there are no eligible markets', async () => {
  const result = await compareSellingOptions(request, dependencies({ markets: [] }));
  assert.equal(result.eligibleMarketCount, 0);
  assert.equal(result.rankedMarkets.length, 0);
  assert.equal(result.overallRecommendation.classification, 'INSUFFICIENT_DATA');
});

test('excludes an incompatible grade without mapping FAQ to Grade A', async () => {
  const result = await compareSellingOptions(request, dependencies({ markets: [market('FAQ Market', 'Maharashtra', 'FAQ')] }));
  assert.equal(result.marketsEvaluated, 0);
  assert.equal(result.excludedMarkets[0].reason, 'INCOMPATIBLE_GRADE');
});

test('excludes missing transport and insufficient historical observations', async () => {
  const missingTransport = await compareSellingOptions(request, dependencies({
    transport: { 'Market A': { status: 'MISSING_COST', source: null, totalCost: null } },
  }));
  assert.equal(missingTransport.excludedMarkets[0].reason, 'MISSING_TRANSPORT_COST');
  const insufficient = await compareSellingOptions(request, dependencies({ prices: { 'Market A': { status: 'INSUFFICIENT_HISTORY', observations: 2 } } }));
  assert.equal(insufficient.excludedMarkets[0].reason, 'INSUFFICIENT_HISTORICAL_DATA');
});

test('isolates one market forecast failure and still evaluates the other market', async () => {
  const result = await compareSellingOptions(request, dependencies({ markets: [market('Market A'), market('Market B', 'Delhi')], failMarket: 'Market A' }));
  assert.equal(result.marketsEvaluated, 1);
  assert.equal(result.marketsExcluded, 1);
  assert.equal(result.excludedMarkets[0].reason, 'MARKET_EVALUATION_FAILED');
});

test('percentage charges recalculate in downside and upside scenarios', async () => {
  const result = await compareSellingOptions({
    ...request,
    costOverridesByMarket: { 'Market A': { marketChargePercentage: 10 } },
  }, dependencies());
  const chosen = result.rankedMarkets[0];
  assert.equal(chosen.costs.expenses.percentageMarketCharges, 700);
  assert.equal(chosen.downsideNetIncome, 4580);
  assert.equal(chosen.upsideNetIncome, 7100);
  assert.equal(chosen.recommendation, 'HIGHER_RETURN_WITH_RISK');
});

test('historical-only scenarios show estimated incomes but cannot produce APMC_PREFERRED', async () => {
  const result = await compareSellingOptions(request, dependencies({ prices: {
    'Market A': { expected: 70, lower: 65, upper: 75, scenarioMethod: 'HISTORICAL_SCENARIO_ONLY', reliability: 'INSUFFICIENT_HISTORY' },
  } }));
  assert.equal(result.marketsEvaluated, 1);
  assert.equal(result.rankedMarkets[0].expectedNetIncome, 6900);
  assert.equal(result.rankedMarkets[0].riskEvidenceStatus, 'HISTORICAL_SCENARIO_ONLY');
  assert.equal(result.rankedMarkets[0].recommendation, 'HIGHER_RETURN_WITH_RISK');
  assert.equal(result.bestSupportedDownside, null);
});

test('uses per-market farmer overrides including an explicit zero transport quote', async () => {
  const result = await compareSellingOptions({
    ...request,
    costOverridesByMarket: { 'Maharashtra|Pune|Market A': { transportQuotation: 0, sortingRate: 1, boxCapacity: 20, costPerBox: 0, loadingCost: 0, unloadingCost: 0, fixedMarketCharges: 0, marketChargePercentage: 0, lossPercentage: 0, otherExpenses: 0 } },
  }, dependencies({ transport: { 'Market A': { status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost: 250, rateSource: 'DEMO DATA - NOT VERIFIED', isEstimated: true } }, configRows: [] }));
  assert.equal(result.comparisonMode, 'ESTIMATE');
  assert.equal(result.rankedMarkets[0].costs.expenses.transportation.amount, 0);
  assert.equal(result.rankedMarkets[0].costs.expenses.sorting.amount, 100);
});

test('uses resolved stored and farmer pre-dispatch loss before calculating per-kg freight', async () => {
  let freightQuantity;
  const deps = dependencies({ configRows: [{ ...config, preDispatchLossPercentage: 10, lossPercentage: 20 }] });
  const getTransport = deps.getTransport;
  deps.getTransport = async (args) => { freightQuantity = args.quantityKg; return getTransport(args); };
  const result = await compareSellingOptions(request, deps);
  assert.equal(freightQuantity, 90);
  assert.equal(result.rankedMarkets[0].costs.produce.harvestedQuantityKg, 100);
  assert.equal(result.rankedMarkets[0].costs.produce.dispatchedQuantityKg, 90);
  assert.equal(result.rankedMarkets[0].costs.produce.saleableQuantityKg, 72);
});

test('farmer zero loss overrides stored losses and manual quotation remains authoritative', async () => {
  let freightQuantity;
  const deps = dependencies({ configRows: [{ ...config, preDispatchLossPercentage: 10, lossPercentage: 20 }] });
  deps.getTransport = async (args) => { freightQuantity = args.quantityKg; return { status: 'AVAILABLE', source: 'MANUAL', totalCost: args.transportQuotation, rateSource: 'Farmer-entered quotation', isEstimated: false }; };
  const result = await compareSellingOptions({ ...request, costOverridesByMarket: { 'Market A': { preDispatchLossPercentage: 0, lossPercentage: 0, transportQuotation: 333 } } }, deps);
  assert.equal(freightQuantity, 100);
  assert.equal(result.rankedMarkets[0].costs.expenses.transportation.amount, 333);
});

test('labels explicitly enabled demo transport results as simulation', async () => {
  const result = await compareSellingOptions({ ...request, allowDemoRates: true }, dependencies({
    transport: { 'Market A': { status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost: 250, rateSource: 'DEMO DATA - NOT VERIFIED', isEstimated: true } },
  }));
  assert.equal(result.comparisonMode, 'SIMULATION');
  assert.equal(result.rankedMarkets[0].costs.expenses.transportation.amount, 250);
  assert.equal(result.simulationDisclaimer.includes('DEMO'), true);
});

test('excludes demo rates unless simulation mode is explicitly enabled', async () => {
  const result = await compareSellingOptions(request, dependencies({
    transport: { 'Market A': { status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost: 250, rateSource: 'DEMO DATA - NOT VERIFIED', isEstimated: true } },
  }));
  assert.equal(result.marketsEvaluated, 0);
  assert.equal(result.excludedMarkets[0].reason, 'DEMO_TRANSPORT_RATE_REQUIRES_SIMULATION_MODE');
});

test('excludes a forecast whose latest valid report is stale', async () => {
  const result = await compareSellingOptions(request, {
    ...dependencies(),
    now: new Date('2026-01-10T00:00:00Z'),
  });
  assert.equal(result.marketsEvaluated, 0);
  assert.equal(result.excludedMarkets[0].reason, 'STALE_MARKET_REPORT');
});

test('adds stored route travel time to the forecast arrival date', async () => {
  let usedHorizon;
  const base = dependencies({ transport: { 'Market A': { status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost: 100, ratePerKg: 1, rateSource: 'verified route table', isEstimated: false, travelTimeDays: 3 } } });
  const originalForecast = base.forecast;
  base.forecast = async (query, options) => { usedHorizon = query.daysAhead; return originalForecast(query, options); };
  const result = await compareSellingOptions(request, base);
  assert.equal(usedHorizon, 5);
  assert.equal(result.rankedMarkets[0].expectedSellingDate.toISOString(), '2026-01-03T00:00:00.000Z');
  assert.equal(result.rankedMarkets[0].expectedArrivalDate.toISOString(), '2026-01-06T00:00:00.000Z');
});

test('excludes markets when both stored cost configuration and complete overrides are missing', async () => {
  const result = await compareSellingOptions(request, dependencies({ configRows: [] }));
  assert.equal(result.marketsEvaluated, 0);
  assert.equal(result.excludedMarkets[0].reason, 'MISSING_COST_CONFIGURATION');
});

test('sorts by downside income and keeps deterministic market names', () => {
  const rows = [
    { market: 'B', state: 'Maharashtra', district: 'Pune', expectedNetIncome: 900, downsideNetIncome: 400 },
    { market: 'A', state: 'Maharashtra', district: 'Pune', expectedNetIncome: 800, downsideNetIncome: 500 },
  ];
  assert.equal(rankMarkets(rows, 'DOWNSIDE_NET_INCOME')[0].market, 'A');
  assert.equal(chooseOverallRecommendation([{ market: 'A', state: 'S', district: 'D', recommendation: 'APMC_PREFERRED' }]).classification, 'APMC_PREFERRED');
});
