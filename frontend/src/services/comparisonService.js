import { compareDemoMarkets } from './demoComparisonService.js';

const appMode = import.meta.env.VITE_APP_MODE || 'demo';
const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

function makeBackendRequest(input, marketCostOverride, manualQuote) {
  const body = {
    commodity: input.crop,
    variety: input.variety,
    grade: input.grade,
    quantity: Number(input.quantity),
    localOffer: Number(input.localOffer),
    location: { state: input.state, district: input.district },
    scope: input.scope,
    ...(input.scope === 'MULTIPLE_STATES' ? { states: input.states } : {}),
    ...(input.expectedSellingDate ? { expectedSellingDate: input.expectedSellingDate } : { daysAhead: 1 }),
    ...(marketCostOverride ? { costOverridesByMarket: marketCostOverride } : {}),
    ...(manualQuote ? { manualMarketPricesByMarket: manualQuote } : {}),
  };
  return body;
}

function normalizeLiveResponse(payload) {
  const data = payload?.data;
  if (!payload?.success || !data || typeof data !== 'object') throw new Error(payload?.message || 'The comparison service returned an invalid response.');
  const normalize = (row) => ({ ...row, id: `${row.state}|${row.district}|${row.market}` });
  return {
    ...data,
    rankedMarkets: (data.rankedMarkets || []).map(normalize),
    priceComparisonMarkets: (data.priceComparisonMarkets || []).map(normalize),
    missingCostMarkets: data.missingCostMarkets || [],
    excludedMarkets: data.excludedMarkets || [],
    demoMode: false,
  };
}

export async function compareMarkets(input, { marketCostOverride, manualQuote, signal } = {}) {
  if (appMode === 'demo') {
    await new Promise((resolve) => window.setTimeout(resolve, 280));
    return compareDemoMarkets(input, marketCostOverride || {}, manualQuote || {});
  }
  if (appMode !== 'live') throw new Error(`Unknown VITE_APP_MODE: ${appMode}`);
  const response = await fetch(`${apiBase}/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(makeBackendRequest(input, marketCostOverride, manualQuote)),
    signal,
  });
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error(`The live API returned an unreadable response (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(payload?.message || `Live API request failed (HTTP ${response.status}).`);
  return normalizeLiveResponse(payload);
}

export const isDemoMode = () => appMode === 'demo';
