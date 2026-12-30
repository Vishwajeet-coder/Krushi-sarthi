import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarDays, MapPin, PencilLine, WalletCards } from 'lucide-react';
import Header from '../components/common/Header.jsx';
import PageTitle from '../components/common/PageTitle.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import NetIncomeChart from '../components/charts/NetIncomeChart.jsx';
import MarketTable from '../components/dashboard/MarketTable.jsx';
import { useApp } from '../hooks/AppContext.jsx';
import { messages } from '../locales/translations.js';
import { formatINR, displayDate } from '../utils/format.js';

function KpiCard({ icon: Icon, label, value, note, accent = false, badge }) {
  return <article className={`panel p-4 ${accent ? 'border-green-200 bg-green-50/70' : ''}`}><div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold text-muted">{label}</p><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${accent ? 'bg-white text-leaf' : 'bg-wash text-muted'}`}><Icon size={16} /></span></div><p className="mt-3 text-[22px] font-bold tracking-tight tabular-nums text-ink">{value}</p><div className="mt-1 flex flex-wrap items-center gap-1.5">{badge}{note && <span className="text-[11px] text-muted">{note}</span>}</div></article>;
}

export default function ComparisonPage() {
  const { input, results, loading, error, language, sortBy, setSortBy } = useApp();
  const [sortPriceOnly, setSortPriceOnly] = useState('netIncome');
  const navigate = useNavigate();
  const t = messages[language];
  const forecastMarkets = results?.rankedMarkets || [];
  const priceMarkets = results?.priceComparisonMarkets || [];
  const allComparable = [...forecastMarkets, ...priceMarkets];
  const high = useMemo(() => [...allComparable].sort((a, b) => (b.netIncome ?? b.expectedNetIncome ?? -Infinity) - (a.netIncome ?? a.expectedNetIncome ?? -Infinity))[0], [results]);
  const localIncome = Number(results?.localAgentIncome ?? Number(input.quantity) * Number(input.localOffer));
  const highIncome = high ? high.netIncome ?? high.expectedNetIncome : null;
  const potentialGain = highIncome === null ? null : highIncome - localIncome;
  const sourceStatus = high?.comparisonMode || 'INSUFFICIENT_DATA';

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6"><div className="panel flex min-h-64 flex-col items-center justify-center gap-3 text-center"><span className="h-9 w-9 animate-spin rounded-full border-4 border-green-100 border-t-leaf" /><p className="font-semibold text-ink">{t.loadingResults}</p></div></main>;
  if (error && !results) return <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6"><div className="panel border-red-200 p-6"><h1 className="text-lg font-bold text-ink">Comparison could not load</h1><p className="mt-2 text-sm text-red-800">{error}</p><button type="button" onClick={() => navigate('/')} className="btn-primary mt-5">Edit request</button></div></main>;
  if (!results) return <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6"><div className="panel p-7 text-center"><WalletCards className="mx-auto text-leaf" size={30} /><h1 className="mt-3 text-lg font-bold text-ink">No comparison yet</h1><p className="mt-1 text-sm text-muted">Enter your crop and local offer to compare available markets.</p><button type="button" onClick={() => navigate('/')} className="btn-primary mt-5">Start comparison</button></div></main>;

  const cropSummary = `${input.quantity} kg ${input.crop}${input.variety ? ` · ${input.variety}` : ''}`;
  return <main className="mx-auto max-w-7xl px-4 pb-12 pt-7 sm:px-6 lg:px-8">
    <button type="button" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-leaf focus-ring" onClick={() => navigate('/')}><ArrowLeft size={14} />{t.edit}</button>
    <PageTitle eyebrow={t.marketDecision} title={t.dashboard} subtitle={t.reviewSubtitle} actions={<button type="button" onClick={() => navigate('/')} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-xs font-bold text-ink hover:bg-wash focus-ring"><PencilLine size={15} />{t.edit}</button>} />

    <section className="panel mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5"><div className="grid h-9 w-9 place-items-center rounded-lg bg-secondary text-leaf"><WalletCards size={17} /></div><div className="min-w-[180px] flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t.farmerInput}</p><p className="mt-0.5 text-sm font-semibold text-ink">{cropSummary} · {input.grade}</p></div><span className="inline-flex items-center gap-1.5 text-xs text-muted"><MapPin size={13} />{input.district}, {input.state}</span><span className="inline-flex items-center gap-1.5 text-xs text-muted"><CalendarDays size={13} />{input.expectedSellingDate ? displayDate(input.expectedSellingDate) : t.nextWindow}</span></section>

    {results.demoMode && <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"><StatusBadge status="DEMO_DATA">{t.demo}</StatusBadge><span className="font-medium">{t.demoNote}</span></div>}
    {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>}

    <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard icon={WalletCards} label={t.localOfferCard} value={formatINR(localIncome)} note={`${input.localOffer} per kg`} />
      <KpiCard icon={ArrowUpRight} label={high?.forecastAvailable ? t.highestIncome : t.highestComparison} value={formatINR(highIncome)} note={high?.market || 'No comparable market'} accent badge={high && <StatusBadge status={sourceStatus} compact>{sourceStatus.replaceAll('_', ' ')}</StatusBadge>} />
      <KpiCard icon={ArrowUpRight} label={t.extraIncome} value={potentialGain === null ? '—' : `${potentialGain >= 0 ? '+' : '−'}${formatINR(Math.abs(potentialGain))}`} note={high ? `Compared with local offer · ${high.market}` : 'Compared with local offer'} />
      <KpiCard icon={WalletCards} label={t.breakEven} value={high ? `${formatINR(high.breakEvenPrice ?? high.breakEvenSellingPrice)}/kg` : '—'} note={high ? 'Includes displayed expenses' : 'Needs complete costs'} />
    </section>

    <section className="mb-5 grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-3 sm:px-5"><div><p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t.priceSourceLabel}</p><div className="mt-1.5">{high ? <StatusBadge status={sourceStatus} /> : <StatusBadge status="INSUFFICIENT_DATA" />}</div></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t.freshnessLabel}</p><p className="mt-2 text-xs font-semibold text-ink">{high?.latestReportDate ? `${high.priceFreshnessStatus === 'STALE' ? t.stale : t.fresh} · ${displayDate(high.latestReportDate)}` : t.stale}</p></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t.forecastAvailabilityLabel}</p><p className="mt-2 text-xs font-semibold text-ink">{high?.forecastAvailable ? t.forecast : t.noForecast}</p></div></section>

    {priceMarkets.length > 0 && <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950"><span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" /><p>{t.reliabilityNote} {t.uncertainty}</p></div>}

    {!forecastMarkets.length && !priceMarkets.length && !results.missingCostMarkets?.length && <div className="panel p-8 text-center"><h2 className="font-bold text-ink">{t.noMarkets}</h2><button type="button" onClick={() => navigate('/')} className="btn-secondary mt-4">{t.changeArea}</button></div>}

    <div className="space-y-5">
      {forecastMarkets.length > 0 && <><NetIncomeChart markets={forecastMarkets} title={t.chartTitle} label={t.chartForecastLabel} valueLabel={t.netIncome} /><MarketTable markets={forecastMarkets} title={t.forecastTableTitle} description={t.forecastTableDescription} sortBy={sortBy} setSortBy={setSortBy} /></>}
      {priceMarkets.length > 0 && <><NetIncomeChart markets={priceMarkets} title={t.chartTitle} label={t.chartPriceLabel} valueLabel={t.netIncome} /><MarketTable markets={priceMarkets} title={t.priceTableTitle} description={t.priceTableDescription} sortBy={sortPriceOnly} setSortBy={setSortPriceOnly} /></>}
      {results.missingCostMarkets?.length > 0 && <section className="panel p-4 sm:p-5"><h2 className="section-title">{t.missingCosts}</h2><p className="mt-1 text-xs text-muted">Unknown expenses are left blank and are never assumed to be zero.</p><ul className="mt-3 space-y-2">{results.missingCostMarkets.map((row) => <li key={row.id || row.market} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm"><span className="font-semibold text-ink">{row.market}, {row.district}</span><span className="text-xs text-rose-800">Missing: {(row.missingInputs || []).join(', ')}</span></li>)}</ul></section>}
      {results.excludedMarkets?.length > 0 && <details className="panel p-4 sm:p-5"><summary className="cursor-pointer text-sm font-semibold text-ink">Markets not shown ({results.excludedMarkets.length})</summary><ul className="mt-3 space-y-2">{results.excludedMarkets.map((row, index) => <li key={`${row.market}-${index}`} className="border-t border-line pt-2 text-xs text-muted"><strong className="text-ink">{row.market}</strong> — {row.reason?.replaceAll('_', ' ') || row.status}</li>)}</ul></details>}
    </div>
  </main>;
}
