const DAY_MS = 24 * 60 * 60 * 1000;

/** Shared report-date freshness rule used by discovery, forecast and comparison. */
export function getMarketFreshness(reportDate, { env = process.env, now = new Date() } = {}) {
  const freshnessDays = Number(env.MARKET_DATA_FRESHNESS_DAYS ?? 3);
  if (!Number.isFinite(freshnessDays) || freshnessDays < 0) throw new Error('MARKET_DATA_FRESHNESS_DAYS must be a non-negative number');
  if (!reportDate) return { freshnessStatus: 'UNKNOWN', dataAgeDays: null, freshnessThresholdDays: freshnessDays };
  const parsed = reportDate instanceof Date ? reportDate : new Date(reportDate);
  if (!Number.isFinite(parsed.getTime())) return { freshnessStatus: 'UNKNOWN', dataAgeDays: null, freshnessThresholdDays: freshnessDays };
  const ageMs = Math.max(0, now.getTime() - parsed.getTime());
  return {
    freshnessStatus: parsed.getTime() >= now.getTime() - freshnessDays * DAY_MS ? 'FRESH' : 'STALE',
    dataAgeDays: ageMs / DAY_MS,
    freshnessThresholdDays: freshnessDays,
  };
}
