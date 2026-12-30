export function classifyMarketDecision({
  localAgentIncome, expectedNetIncome, downsideNetIncome, downsideSupported, downsideEvidenceStatus,
  minimumGainPercentage = 5, dataAdequate = true,
} = {}) {
  if (!dataAdequate || !Number.isFinite(localAgentIncome) || !Number.isFinite(expectedNetIncome)) return 'INSUFFICIENT_DATA';
  if (expectedNetIncome <= localAgentIncome) return 'LOCAL_PREFERRED';
  const requiredGain = localAgentIncome * minimumGainPercentage / 100;
  const expectedGain = expectedNetIncome - localAgentIncome;
  if (expectedGain < requiredGain) return 'LOW_GAIN';
  if (!downsideSupported || downsideEvidenceStatus !== 'BACKTEST_ERROR_RANGE' || !Number.isFinite(downsideNetIncome)) return 'HIGHER_RETURN_WITH_RISK';
  if (downsideNetIncome < localAgentIncome) return 'HIGHER_RETURN_WITH_RISK';
  return 'APMC_PREFERRED';
}

export function rankMarkets(markets = [], sortBy = 'EXPECTED_NET_INCOME') {
  const ranked = [...markets];
  if (sortBy === 'DOWNSIDE_NET_INCOME') {
    ranked.sort((left, right) => (Number.isFinite(right.downsideNetIncome) ? right.downsideNetIncome : -Infinity) - (Number.isFinite(left.downsideNetIncome) ? left.downsideNetIncome : -Infinity)
      || right.expectedNetIncome - left.expectedNetIncome
      || left.market.localeCompare(right.market)
      || left.state.localeCompare(right.state)
      || left.district.localeCompare(right.district));
  } else {
    ranked.sort((left, right) => right.expectedNetIncome - left.expectedNetIncome
      || left.market.localeCompare(right.market)
      || left.state.localeCompare(right.state)
      || left.district.localeCompare(right.district));
  }
  return ranked;
}

export function chooseOverallRecommendation(rankedMarkets = []) {
  const preferenceOrder = ['APMC_PREFERRED', 'HIGHER_RETURN_WITH_RISK', 'LOW_GAIN', 'LOCAL_PREFERRED'];
  for (const classification of preferenceOrder) {
    const market = rankedMarkets.find((candidate) => candidate.recommendation === classification);
    if (market) return { classification, market: market.market, state: market.state, district: market.district };
  }
  return { classification: 'INSUFFICIENT_DATA', market: null, state: null, district: null };
}

export function explainRecommendation(recommendation, { localAgentIncome, minimumGainPercentage = 5 } = {}) {
  switch (recommendation?.classification) {
    case 'PRICE_COMPARISON_ONLY':
      return 'Fresh reported prices or user quotations support numerical comparisons only; historical evidence is insufficient for a future-income recommendation.';
    case 'APMC_PREFERRED':
      return `${recommendation.market} has an estimated net return above the local offer by at least ${minimumGainPercentage}%, and its supported downside scenario is not below the local agent income.`;
    case 'HIGHER_RETURN_WITH_RISK':
      return `${recommendation.market} has an estimated return above the local offer, but its downside is below the local income or a supported downside estimate is unavailable.`;
    case 'LOW_GAIN':
      return `${recommendation.market} is estimated to return more than the local offer, but the gain is below the configured ${minimumGainPercentage}% threshold.`;
    case 'LOCAL_PREFERRED':
      return `The local agent offer of ₹${localAgentIncome} is at least as high as the estimated APMC net income for the evaluated markets.`;
    default:
      return 'There is not enough reliable price or cost information to compare the selling options.';
  }
}
