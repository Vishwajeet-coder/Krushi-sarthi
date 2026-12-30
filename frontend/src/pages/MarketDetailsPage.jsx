import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CircleHelp, Save } from 'lucide-react';
import Field from '../components/forms/Field.jsx';
import PageTitle from '../components/common/PageTitle.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import PriceTrendChart from '../components/charts/PriceTrendChart.jsx';
import { useApp } from '../hooks/AppContext.jsx';
import { messages } from '../locales/translations.js';
import { formatINR, displayDate } from '../utils/format.js';

function startingExpenses(row) {
  const expense = row?.costs?.expenses || {};
  const value = (number) => typeof number === 'number' ? String(number) : '';
  return {
    sorting: value(expense.sorting?.amount ?? expense.sorting),
    packaging: value(expense.packaging?.amount ?? expense.packaging),
    transportation: value(expense.transportation?.amount ?? expense.transportation),
    loading: value(expense.loadingCost ?? expense.loading),
    unloading: value(expense.unloadingCost ?? expense.unloading),
    marketCharges: value((expense.fixedMarketCharges ?? 0) + (expense.percentageMarketCharges ?? 0)),
    other: value(expense.otherExpenses ?? expense.other),
  };
}

function numericDraft(draft) {
  return Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value === '' ? null : Number(value)]));
}

export default function MarketDetailsPage() {
  const { id } = useParams();
  const routeId = decodeURIComponent(id || '');
  const navigate = useNavigate();
  const { input, results, runComparison, manualQuotes, loading, error, language } = useApp();
  const t = messages[language];
  const rows = [...(results?.rankedMarkets || []), ...(results?.priceComparisonMarkets || []), ...(results?.missingCostMarkets || [])];
  const market = rows.find((row) => row.id === routeId || `${row.state}|${row.district}|${row.market}` === routeId || row.market === routeId);
  const [draft, setDraft] = useState(() => startingExpenses(market));
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteUnit, setQuoteUnit] = useState('INR per kg');
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => { setDraft(startingExpenses(market)); }, [market?.id]);

  if (!results || !market) return <main className="mx-auto max-w-3xl px-4 py-12"><div className="panel p-7"><h1 className="text-lg font-bold text-ink">{t.detailsUnavailable}</h1><p className="mt-2 text-sm text-muted">{t.runComparisonFirst}</p><Link to="/" className="btn-primary mt-5 inline-flex">{t.home}</Link></div></main>;

  const values = numericDraft(draft);
  const expensesComplete = Object.values(values).every((value) => value !== null && Number.isFinite(value) && value >= 0);
  const totalExpenses = expensesComplete ? Object.values(values).reduce((sum, value) => sum + value, 0) : null;
  const price = market.priceUsed ?? market.expectedPrice;
  const saleable = market.costs?.produce?.saleableQuantityKg ?? Number(input.quantity);
  const gross = typeof price === 'number' ? price * saleable : null;
  const net = gross !== null && totalExpenses !== null ? gross - totalExpenses : null;
  const localIncome = Number(results.localAgentIncome ?? Number(input.quantity) * Number(input.localOffer));
  const breakEven = expensesComplete && saleable > 0 ? (localIncome + totalExpenses) / saleable : null;
  const costRows = [
    ['sorting', t.sorting], ['packaging', t.packaging], ['transportation', t.transport],
    ['loading', t.loading], ['unloading', t.unloading], ['marketCharges', t.charges], ['other', t.other],
  ];
  const quoteKey = market.id || `${market.state}|${market.district}|${market.market}`;
  const currentQuote = manualQuotes[quoteKey] || manualQuotes[market.market];
  const isManual = market.priceSource === 'USER_PROVIDED' || market.comparisonMode === 'MANUAL_MARKET_PRICE';

  async function saveCosts(event) {
    event.preventDefault();
    setLocalError('');
    if (!expensesComplete) { setLocalError('Enter every expense. Use 0 when you know that a cost is zero.'); return; }
    const quantity = Number(input.quantity);
    const manualPriceObject = currentQuote || (isManual ? { price, unit: 'INR per kg' } : null);
    const manualQuote = manualPriceObject ? { [quoteKey]: manualPriceObject } : undefined;
    let marketCostOverride;
    if (results.demoMode) {
      marketCostOverride = { [market.id]: values };
    } else {
      const transitLoss = market.costs?.produce?.transitLossPercentage ?? 0;
      const preDispatchLoss = market.costs?.produce?.preDispatchLossPercentage ?? 0;
      marketCostOverride = { [quoteKey]: {
        sortingRate: values.sorting / quantity,
        boxCapacity: quantity,
        costPerBox: values.packaging,
        transportQuotation: values.transportation,
        loadingCost: values.loading,
        unloadingCost: values.unloading,
        fixedMarketCharges: values.marketCharges,
        marketChargePercentage: 0,
        preDispatchLossPercentage: preDispatchLoss,
        transitLossPercentage: transitLoss,
        lossPercentage: transitLoss,
        otherExpenses: values.other,
      } };
    }
    try {
      const updated = await runComparison(input, { marketCostOverride, manualQuote });
      const found = [...(updated.rankedMarkets || []), ...(updated.priceComparisonMarkets || []), ...(updated.missingCostMarkets || [])].some((row) => row.id === quoteKey || `${row.state}|${row.district}|${row.market}` === quoteKey);
      if (!found) throw new Error('This market did not return a cost-complete comparison. Check the entered expenses and transport quote.');
      setNotice('Expenses recalculated for this comparison.');
    } catch (saveError) { setLocalError(saveError.message); }
  }

  async function saveQuote(event) {
    event.preventDefault();
    setLocalError('');
    const parsed = Number(quotePrice);
    if (!quotePrice || !Number.isFinite(parsed) || parsed < 0) { setLocalError('Enter a valid quotation price.'); return; }
    const quote = { [quoteKey]: { price: parsed, unit: quoteUnit } };
    try {
      const updated = await runComparison(input, { manualQuote: quote });
      if (![...(updated.priceComparisonMarkets || []), ...(updated.rankedMarkets || [])].some((row) => row.id === quoteKey || `${row.state}|${row.district}|${row.market}` === quoteKey)) throw new Error('The quotation could not be applied to this market.');
      setNotice('Quotation used for this comparison only. It was not saved as market history.');
    } catch (saveError) { setLocalError(saveError.message); }
  }

  const sourceStatus = market.priceSource === 'USER_PROVIDED' ? 'USER_PROVIDED' : market.priceSource === 'DEMO_DATA' ? 'DEMO_DATA' : market.comparisonMode || market.status;
  const historicalPoints = market.historicalPricePoints || market.priceHistory || [];

  return <main className="mx-auto max-w-7xl px-4 pb-12 pt-7 sm:px-6 lg:px-8">
    <button type="button" onClick={() => navigate('/compare')} className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-leaf focus-ring"><ArrowLeft size={14} />Back to comparison</button>
    <PageTitle eyebrow={`${market.state} · ${market.district}`} title={market.market} subtitle={`${input.crop} · ${market.variety || input.variety} · ${market.grade || input.grade}`} actions={<StatusBadge status={sourceStatus} /> } />

    {(results.demoMode || market.priceSource === 'DEMO_DATA') && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">DEMO MODE — illustrative numbers only; not live market quotations.</p>}
    {market.warnings?.map((warning) => <p key={warning} className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">{warning}</p>)}
    {!market.forecastAvailable && <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950"><CircleHelp size={16} className="mt-0.5 shrink-0" /><div><p className="font-bold">{t.reliabilityNote}</p><p className="mt-0.5">{t.uncertainty}</p></div></div>}

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
      <section className="space-y-5">
        <div className="panel p-4 sm:p-5"><h2 className="section-title">{t.incomeCalculation}</h2><div className="mt-4 divide-y divide-line">{[[t.price, typeof price === 'number' ? `${formatINR(price)}/kg` : null], [t.grossRevenue, gross], [t.expenses, totalExpenses], [t.netIncome, net], [t.breakEven, breakEven]].map(([label, value]) => <div key={label} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="text-muted">{label}</span><span className={`font-bold tabular-nums ${label === t.netIncome && net !== null ? 'text-leaf' : 'text-ink'}`}>{value === null ? 'Not available' : typeof value === 'string' ? value : `${formatINR(value)}${label === t.breakEven ? '/kg' : ''}`}</span></div>)}</div><div className="mt-2 flex flex-wrap gap-2 text-xs"><StatusBadge status={sourceStatus} />{market.forecastAvailable ? <StatusBadge status="FORECAST_SUPPORTED">{t.forecast}</StatusBadge> : <StatusBadge status="INSUFFICIENT_HISTORY">{t.noForecast}</StatusBadge>}</div><p className="mt-3 text-[11px] text-muted">{t.reportDateLabel}: {displayDate(market.latestReportDate)} · {market.historicalObservationCount ?? market.observationCount ?? 0} {t.distinctObservation}</p></div>

        <section className="panel p-4 sm:p-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="section-title">{t.trend}</h2><p className="mt-1 text-xs text-muted">{t.trendDataMissing}</p></div></div>{market.forecastAvailable && historicalPoints.length >= 2 ? <PriceTrendChart points={historicalPoints} /> : <p className="rounded-lg bg-wash px-3 py-3 text-xs leading-5 text-muted">{t.noTrend} {t.trendDataMissing}</p>}</section>
      </section>

      <section className="space-y-5">
        <form onSubmit={saveCosts} className="panel p-4 sm:p-5"><h2 className="section-title">{t.editExpenses}</h2><p className="mt-1 text-xs leading-5 text-muted">{t.expenseInstructions}</p><div className="mt-4 grid grid-cols-2 gap-3">{costRows.map(([key, label]) => <Field key={key} label={`${label} (₹)`} htmlFor={`cost-${key}`}><input id={`cost-${key}`} type="number" inputMode="decimal" min="0" step="any" value={draft[key]} onChange={(event) => { setDraft((current) => ({ ...current, [key]: event.target.value })); setNotice(''); }} className="form-control" placeholder={t.enterPrice} /></Field>)}</div><div className="mt-4 rounded-lg bg-wash p-3 text-xs"><div className="flex justify-between"><span className="text-muted">{t.netIncome}</span><strong className="text-ink">{net === null ? t.allCostsNeeded : formatINR(net)}</strong></div><div className="mt-1 flex justify-between"><span className="text-muted">{t.breakEven}</span><strong className="text-ink">{breakEven === null ? t.allCostsNeeded : `${formatINR(breakEven)}/kg`}</strong></div></div><button type="submit" disabled={loading} className="btn-primary mt-4 w-full disabled:cursor-wait disabled:opacity-60"><Save size={15} />{loading ? t.recalculate : t.saveCosts}</button></form>

        <form onSubmit={saveQuote} className="panel p-4 sm:p-5"><h2 className="section-title">{t.quoteTitle}</h2><p className="mt-1 text-xs leading-5 text-muted">{t.quoteDescription}</p>{currentQuote && <p className="mt-2 text-xs font-semibold text-blue-800">{t.manual}: {currentQuote.price} {currentQuote.unit}</p>}<div className="mt-4 grid grid-cols-[1fr_1.25fr] gap-3"><Field label={t.quotePrice} htmlFor="quote-price"><input id="quote-price" value={quotePrice} onChange={(event) => setQuotePrice(event.target.value)} type="number" min="0" step="any" className="form-control" placeholder="58" /></Field><Field label={t.quoteUnit} htmlFor="quote-unit"><select id="quote-unit" value={quoteUnit} onChange={(event) => setQuoteUnit(event.target.value)} className="form-control"><option>INR per kg</option><option>INR per quintal</option></select></Field></div><button type="submit" disabled={loading} className="btn-secondary mt-4 w-full disabled:opacity-60"><Check size={15} />{t.applyQuote}</button></form>
      </section>
    </div>

    {(notice || localError || error) && <div className={`mt-5 rounded-lg border px-3 py-2.5 text-sm ${localError || error ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-900'}`} role="status">{localError || error || (notice.startsWith('Expenses') ? t.costsRecalculated : notice.startsWith('Quotation') ? t.quoteApplied : notice)}</div>}
  </main>;
}
