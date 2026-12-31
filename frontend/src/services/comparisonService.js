import { compareDemoMarkets } from './demoComparisonService.js';
import { api, ApiClientError } from './apiClient.js';

const appMode = (import.meta.env.VITE_APP_MODE || 'demo').trim().toLowerCase();

export function makeBackendRequest(input, marketCostOverride, manualQuote) {
  return {
    commodity: input.crop,
    ...(input.variety ? { variety: input.variety } : {}),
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
}

function marketId(row) {
  return row.id || `${row.state || ''}|${row.district || ''}|${row.market || ''}`;
}

function normalizeMarket(row) {
  if (!row || typeof row !== 'object' || typeof row.market !== 'string') {
    throw new ApiClientError('The server returned a market with missing details.', { code: 'INVALID_RESPONSE' });
  }
  const netIncome = row.netIncome ?? row.expectedNetIncome ?? null;
  const gain = row.expectedGain ?? row.expectedGainComparedWithLocalAgent ?? null;
  const totalExpenses = row.totalExpenses ?? row.costs?.expenses?.totalSellingExpenses ?? null;
  return {
    ...row,
    id: marketId(row),
    netIncome,
    expectedNetIncome: row.expectedNetIncome ?? netIncome,
    expectedGain: gain,
    expectedGainComparedWithLocalAgent: row.expectedGainComparedWithLocalAgent ?? gain,
    totalExpenses,
    priceUsed: row.priceUsed ?? row.expectedPrice ?? null,
  };
}

export function normalizeLiveResponse(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiClientError('The comparison response was not in the expected format.', { code: 'INVALID_RESPONSE' });
  }
  for (const key of ['rankedMarkets', 'priceComparisonMarkets', 'missingCostMarkets', 'excludedMarkets']) {
    if (data[key] !== undefined && !Array.isArray(data[key])) {
      throw new ApiClientError(`The comparison response has an invalid ${key} field.`, { code: 'INVALID_RESPONSE' });
    }
  }
  return {
    ...data,
    rankedMarkets: (data.rankedMarkets || []).map(normalizeMarket),
    priceComparisonMarkets: (data.priceComparisonMarkets || []).map(normalizeMarket),
    missingCostMarkets: (data.missingCostMarkets || []).map(normalizeMarket),
    excludedMarkets: data.excludedMarkets || [],
    demoMode: false,
  };
}

export async function compareMarkets(input, { marketCostOverride, manualQuote, signal } = {}) {
  if (appMode === 'demo') {
    await new Promise((resolve, reject) => {
      const finish = () => { signal?.removeEventListener('abort', cancel); resolve(); };
      const timeout = window.setTimeout(finish, 280);
      const cancel = () => { window.clearTimeout(timeout); signal?.removeEventListener('abort', cancel); reject(new ApiClientError('Request cancelled.', { code: 'CANCELLED' })); };
      if (signal?.aborted) cancel();
      else signal?.addEventListener('abort', cancel, { once: true });
    });
    return compareDemoMarkets(input, marketCostOverride || {}, manualQuote || {});
  }
  if (appMode !== 'live') throw new ApiClientError('VITE_APP_MODE must be either demo or live.', { code: 'CONFIGURATION_ERROR' });
  const data = await api.compare(makeBackendRequest(input, marketCostOverride, manualQuote), { signal });
  return normalizeLiveResponse(data);
}

export const isDemoMode = () => appMode === 'demo';
export const getAppMode = () => appMode;
