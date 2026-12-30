import { demoMarkets } from '../data/demoMarkets.js';

const sumExpenses = (expenses) => Object.values(expenses).reduce((total, value) => total + Number(value || 0), 0);

export function compareDemoMarkets(input, overrides = {}, manualQuotes = {}) {
  let selected = demoMarkets;
  if (input.scope === 'DISTRICT') selected = selected.filter((market) => market.district === input.district);
  if (input.scope === 'STATE') selected = selected.filter((market) => market.state === input.state);
  if (input.scope === 'MULTIPLE_STATES') selected = selected.filter((market) => input.states.includes(market.state));

  const localAgentIncome = Number(input.quantity) * Number(input.localOffer);
  const priceComparisonMarkets = selected.map((market) => {
    const expenses = { ...market.expenses, ...(overrides[market.id] || {}) };
    const quote = manualQuotes[market.id] || manualQuotes[`${market.state}|${market.district}|${market.name}`] || manualQuotes[market.name];
    const pricePerKg = quote ? (quote.unit === 'INR per quintal' ? quote.price / 100 : quote.price) : market.pricePerKg;
    const totalExpenses = sumExpenses(expenses);
    const grossRevenue = pricePerKg * Number(input.quantity);
    const netIncome = grossRevenue - totalExpenses;
    const expectedGain = netIncome - localAgentIncome;
    return {
      market: market.name,
      state: market.state,
      district: market.district,
      status: 'PRICE_COMPARISON_ONLY',
      comparisonMode: quote ? 'MANUAL_MARKET_PRICE' : 'LATEST_REPORTED_PRICE',
      priceSource: quote ? 'USER_PROVIDED' : 'DEMO_DATA',
      forecastAvailable: false,
      historicalObservationCount: 1,
      latestReportDate: new Date(Date.now() - market.reportAgeDays * 86400000).toISOString(),
      priceUsed: pricePerKg,
      priceUnit: 'INR per kg',
      grossRevenue,
      totalExpenses,
      netIncome,
      breakEvenPrice: (localAgentIncome + totalExpenses) / Number(input.quantity),
      expectedGain,
      riskAssessmentAvailable: false,
      missingInputs: [],
      warnings: [quote ? 'User-provided quotation; not stored as market history.' : 'Illustrative demo price; not a future forecast.', 'The actual selling price may change before arrival.'],
      localAgentIncome,
      observationCount: 1,
      priceFreshnessStatus: 'FRESH',
      recommendation: 'PRICE_COMPARISON_ONLY',
      costs: { expenses: { ...expenses } },
      isDemo: true,
      id: market.id,
    };
  });
  const highest = [...priceComparisonMarkets].sort((a, b) => b.netIncome - a.netIncome)[0] ?? null;
  return {
    localAgentIncome,
    eligibleMarketCount: selected.length,
    marketsEvaluated: selected.length,
    marketsExcluded: 0,
    totalRankedMarkets: 0,
    rankedMarkets: [],
    priceComparisonMarkets,
    missingCostMarkets: [],
    priceComparisonCount: selected.length,
    forecastSupportedCount: 0,
    missingCostsCount: 0,
    highestExpectedReturn: highest ? { market: highest.market, state: highest.state, district: highest.district, netIncome: highest.netIncome } : null,
    overallRecommendation: { classification: selected.length ? 'PRICE_COMPARISON_ONLY' : 'INSUFFICIENT_DATA', market: null, explanation: selected.length ? 'Demo figures support numerical comparison only, not a future-income recommendation.' : 'No demo markets match the selected area.' },
    demoMode: true,
  };
}
