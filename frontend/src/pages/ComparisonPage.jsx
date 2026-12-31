import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarDays, MapPin, WalletCards } from 'lucide-react';
import PageTitle from '../components/common/PageTitle.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import NetIncomeChart from '../components/charts/NetIncomeChart.jsx';
import MarketTable from '../components/dashboard/MarketTable.jsx';
import { useApp } from '../hooks/AppContext.jsx';
import { messages } from '../locales/translations.js';
import { formatINR, displayDate } from '../utils/format.js';
import { userFacingError } from '../services/apiClient.js';

export default function ComparisonPage() {
  const { input, results, loading, error, errorCode, runComparison, language, sortBy, setSortBy } = useApp();
  const [sortPriceOnly, setSortPriceOnly] = useState('netIncome');
  const navigate = useNavigate();
  const t = messages[language];
  const visibleError = userFacingError({ message: error, code: errorCode }, t);
  const forecastMarkets = results?.rankedMarkets || [];
  const priceMarkets = results?.priceComparisonMarkets || [];
  const primaryMarkets = forecastMarkets.length ? forecastMarkets : priceMarkets;
  const high = useMemo(() => [...primaryMarkets].filter((row) => Number.isFinite(row.netIncome ?? row.expectedNetIncome)).sort((a, b) => (b.netIncome ?? b.expectedNetIncome) - (a.netIncome ?? a.expectedNetIncome))[0], [results]);
  const localIncome = Number(results?.localAgentIncome ?? Number(input.quantity) * Number(input.localOffer));
  const highIncome = high ? high.netIncome ?? high.expectedNetIncome : null;
  const marketIsBetter = Boolean(high && highIncome > localIncome);
  const chosenMarket = marketIsBetter ? high : null;
  const chosenIncome = chosenMarket ? highIncome : (Number.isFinite(localIncome) ? localIncome : null);
  const difference = highIncome === null ? null : Math.abs(highIncome - localIncome);
  const sourceStatus = chosenMarket?.comparisonMode || 'USER_PROVIDED';

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6"><div className="panel flex min-h-64 flex-col items-center justify-center gap-3 text-center"><span className="h-9 w-9 animate-spin rounded-full border-4 border-green-100 border-t-leaf" /><p className="font-semibold text-ink">{t.loadingResults}</p></div></main>;
  if (error && !results) return <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6"><div className="panel border-red-200 p-6"><h1 className="text-lg font-bold text-ink">{t.requestFailed}</h1><p className="mt-2 text-sm text-red-800">{visibleError}</p><div className="mt-5 flex gap-2"><button type="button" disabled={loading} onClick={() => runComparison(input).catch(() => {})} className="btn-primary">{t.retry}</button><button type="button" onClick={() => navigate('/')} className="btn-secondary">{t.editDetails}</button></div></div></main>;
  if (!results) return <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6"><div className="panel p-7 text-center"><WalletCards className="mx-auto text-leaf" size={30} /><h1 className="mt-3 text-lg font-bold text-ink">No comparison yet</h1><p className="mt-1 text-sm text-muted">Enter your crop and local offer to compare available markets.</p><button type="button" onClick={() => navigate('/')} className="btn-primary mt-5">Start comparison</button></div></main>;

  const cropSummary = `${input.quantity} kg ${input.crop}${input.variety ? ` · ${input.variety}` : ''}`;
  return <main className="mx-auto max-w-7xl px-4 pb-12 pt-7 sm:px-6 lg:px-8">
    <button type="button" className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-muted hover:text-leaf focus-ring" onClick={() => navigate('/')}><ArrowLeft size={14} />{t.edit}</button>
    <PageTitle eyebrow={t.marketDecision} title={t.dashboard} />

    <section className="panel mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5"><div className="grid h-9 w-9 place-items-center rounded-lg bg-secondary text-leaf"><WalletCards size={17} /></div><div className="min-w-[180px] flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t.farmerInput}</p><p className="mt-0.5 text-sm font-semibold text-ink">{cropSummary} · {input.grade}</p></div><span className="inline-flex items-center gap-1.5 text-xs text-muted"><MapPin size={13} />{input.district}, {input.state}</span><span className="inline-flex items-center gap-1.5 text-xs text-muted"><CalendarDays size={13} />{input.expectedSellingDate ? displayDate(input.expectedSellingDate) : t.nextWindow}</span></section>

    {results.demoMode && <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"><StatusBadge status="DEMO_DATA">{t.demo}</StatusBadge><span className="font-medium">{t.demoNote}</span></div>}
    {visibleError && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert"><span>{visibleError}</span><div className="flex gap-2"><button type="button" disabled={loading} onClick={() => runComparison(input).catch(() => {})} className="min-h-9 rounded-md bg-white px-3 text-xs font-bold">{t.retry}</button><button type="button" onClick={() => navigate('/')} className="min-h-9 rounded-md px-3 text-xs font-bold underline">{t.editDetails}</button></div></div>}

    <section className="mb-4 rounded-2xl border border-green-200 bg-green-50/70 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-wide text-leaf">{chosenMarket ? chosenMarket.market : high ? t.localBest : t.localOfferCard}</p><p className="mt-1 text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-3xl">{chosenIncome === null ? t.noAmounts : `${formatINR(chosenIncome)} ${t.afterCosts}`}</p><p className={`mt-1 text-sm font-semibold ${!marketIsBetter && high ? 'text-leaf' : 'text-ink'}`}>{high ? difference === 0 ? t.sameAsLocal : `${formatINR(difference)} ${marketIsBetter ? t.moreThanLocal : t.localBeatsBy}` : t.noAmounts}</p></div>{chosenMarket && <StatusBadge status={sourceStatus} />}</div><p className="mt-3 max-w-3xl text-xs leading-5 text-muted">{!high ? t.noAmounts : chosenMarket?.forecastAvailable ? t.forecastScenarioNote : t.priceScenarioNote}</p></section>
    <section className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-white px-4 py-3 text-xs"><span><strong className="text-ink">{t.localOfferCard}:</strong> {formatINR(localIncome)}</span><span><strong className="text-ink">{t.priceSourceLabel}:</strong> {chosenMarket ? (chosenMarket.forecastAvailable ? t.forecast : t.latest) : t.localOffer}</span><span><strong className="text-ink">{t.freshnessLabel}:</strong> {chosenMarket?.latestReportDate ? displayDate(chosenMarket.latestReportDate) : '—'}</span><span><strong className="text-ink">{t.breakEven}:</strong> {chosenMarket ? `${formatINR(chosenMarket.breakEvenPrice ?? chosenMarket.breakEvenSellingPrice)}/kg` : '—'}</span></section>

    {priceMarkets.length > 0 && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">{t.priceScenarioNote}</div>}

    {(results.overallRecommendation?.explanation || results.explanation) && <section className="mb-4 rounded-lg border border-line bg-white px-4 py-3"><h2 className="text-xs font-bold text-ink">{t.recommendationTitle}</h2><p className="mt-1 text-xs leading-5 text-muted">{language === 'mr' ? ({ APMC_PREFERRED: t.recApmc, HIGHER_RETURN_WITH_RISK: t.recRisk, LOW_GAIN: t.recLowGain, LOCAL_PREFERRED: t.recLocal, PRICE_COMPARISON_ONLY: t.recPriceOnly, INSUFFICIENT_DATA: t.recInsufficient }[results.overallRecommendation?.classification] || t.recommendationEmpty) : (results.overallRecommendation?.explanation || results.explanation)}</p></section>}

    {!forecastMarkets.length && !priceMarkets.length && !results.missingCostMarkets?.length && <div className="panel p-8 text-center"><h2 className="font-bold text-ink">{t.noMarkets}</h2><button type="button" onClick={() => navigate('/')} className="btn-secondary mt-4">{t.changeArea}</button></div>}

    <div className="space-y-5">
      {forecastMarkets.length > 0 && <><NetIncomeChart markets={forecastMarkets} title={t.chartTitle} label={t.chartForecastLabel} valueLabel={t.netIncome} localIncome={localIncome} localLabel={t.localBenchmark} highestLabel={t.highestBar} otherLabel={t.otherMarket} /><MarketTable markets={forecastMarkets} title={t.forecastTableTitle} description={t.forecastTableDescription} sortBy={sortBy} setSortBy={setSortBy} /></>}
      {priceMarkets.length > 0 && <><NetIncomeChart markets={priceMarkets} title={t.chartTitle} label={t.chartPriceLabel} valueLabel={t.netIncome} localIncome={localIncome} localLabel={t.localBenchmark} highestLabel={t.highestBar} otherLabel={t.otherMarket} /><MarketTable markets={priceMarkets} title={t.priceTableTitle} description={t.priceTableDescription} sortBy={sortPriceOnly} setSortBy={setSortPriceOnly} /></>}
      {results.missingCostMarkets?.length > 0 && <section className="panel p-4 sm:p-5"><h2 className="section-title">{t.missingCosts}</h2><p className="mt-1 text-xs text-muted">{t.missingCostNote}</p><ul className="mt-3 space-y-2">{results.missingCostMarkets.map((row) => <li key={row.id || row.market} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm"><span className="font-semibold text-ink">{row.market}, {row.district}</span><span className="text-xs text-rose-800">{t.missingLabel}: {(row.missingInputs || []).join(', ')}</span><button type="button" className="min-h-10 rounded-lg px-2 text-xs font-bold text-leaf focus-ring" onClick={() => navigate(`/market/${encodeURIComponent(row.id || `${row.state}|${row.district}|${row.market}`)}`)}>{t.editExpenses}</button></li>)}</ul></section>}
      {results.excludedMarkets?.length > 0 && <details className="panel p-4 sm:p-5"><summary className="cursor-pointer text-sm font-semibold text-ink">Markets not shown ({results.excludedMarkets.length})</summary><ul className="mt-3 space-y-2">{results.excludedMarkets.map((row, index) => <li key={`${row.market}-${index}`} className="border-t border-line pt-2 text-xs text-muted"><strong className="text-ink">{row.market}</strong> — {row.reason?.replaceAll('_', ' ') || row.status}</li>)}</ul></details>}
    </div>
  </main>;
}
