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
import { api, userFacingError } from '../services/apiClient.js';
import { isDemoMode } from '../services/comparisonService.js';

function startingExpenses(row) {
  const expense = row?.costs?.expenses || {};
  const value = (number) => typeof number === 'number' ? String(number) : '';
  const demo = Boolean(row?.isDemo);
  return {
    sorting: value(expense.sorting?.amount ?? expense.sorting),
    packaging: value(expense.packaging?.amount ?? expense.packaging),
    boxCapacity: value(expense.packaging?.boxCapacityKg ?? (demo ? Number(row?.quantityKg || 1000) : undefined)),
    transportation: value(expense.transportation?.amount ?? expense.transportation),
    loading: value(expense.loadingCost ?? expense.loading),
    unloading: value(expense.unloadingCost ?? expense.unloading),
    marketCharges: value(expense.fixedMarketCharges ?? expense.marketCharges ?? (demo ? 0 : undefined)),
    marketChargePercentage: value(expense.marketChargePercentage ?? (demo ? 0 : undefined)),
    preDispatchLossPercentage: value(row?.costs?.produce?.preDispatchLossPercentage ?? (demo ? 0 : undefined)),
    transitLossPercentage: value(row?.costs?.produce?.transitLossPercentage ?? (demo ? 0 : undefined)),
    other: value(expense.otherExpenses ?? expense.other),
  };
}

function numericDraft(draft) {
  return Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value === '' ? null : Number(value)]));
}

function toHistoricalPoints(result, market, input) {
  const expectedVariety = market.variety || input.variety;
  const expectedGrade = market.grade || input.grade;
  return (result.records || []).filter((record) =>
    (!expectedVariety || String(record.variety || '').toLocaleLowerCase('en-IN') === expectedVariety.toLocaleLowerCase('en-IN'))
    && (!expectedGrade || String(record.grade || '').toLocaleLowerCase('en-IN') === expectedGrade.toLocaleLowerCase('en-IN')))
    .map((record) => {
      const raw = Number(record.modalPrice);
      const unit = String(record.unit || '').toLowerCase();
      const price = unit.includes('quintal') ? raw / 100 : unit.includes('kg') ? raw : null;
      return { date: record.arrivalDate, price };
    }).filter((point) => point.date && Number.isFinite(point.price) && point.price >= 0)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

export default function MarketDetailsPage() {
  const { id } = useParams();
  const routeId = decodeURIComponent(id || '');
  const navigate = useNavigate();
  const { input, results, runComparison, manualQuotes, loading, error, errorCode, language } = useApp();
  const t = messages[language];
  const visibleError = userFacingError(error ? { message: error, code: errorCode } : null, t);
  const rows = [...(results?.rankedMarkets || []), ...(results?.priceComparisonMarkets || []), ...(results?.missingCostMarkets || [])];
  const market = rows.find((row) => row.id === routeId || `${row.state}|${row.district}|${row.market}` === routeId || row.market === routeId);
  const [draft, setDraft] = useState(() => startingExpenses(market));
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteUnit, setQuoteUnit] = useState('INR per kg');
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const [costsEntered, setCostsEntered] = useState(false);
  const [historyPoints, setHistoryPoints] = useState(() => market?.historicalPricePoints || market?.priceHistory || []);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => { setDraft(startingExpenses(market)); setCostsEntered(false); }, [market?.id]);

  useEffect(() => {
    if (!market || isDemoMode()) { setHistoryPoints(market?.historicalPricePoints || market?.priceHistory || []); return undefined; }
    const controller = new AbortController();
    setHistoryLoading(true); setHistoryError('');
    api.getMarketPrices({ commodity: market.commodity || input.crop, state: market.state, district: market.district, market: market.market, limit: 100 }, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setHistoryPoints(toHistoricalPoints(result, market, input));
      })
      .catch((requestError) => { if (requestError.code !== 'CANCELLED') { setHistoryPoints([]); setHistoryError(userFacingError(requestError, t) || t.historyUnavailable); } })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [market?.id, market?.market, market?.state, market?.district, market?.variety, market?.grade, input.crop, input.variety, input.grade]);

  if (!results || !market) return <main className="mx-auto max-w-3xl px-4 py-12"><div className="panel p-7"><h1 className="text-lg font-bold text-ink">{t.detailsUnavailable}</h1><p className="mt-2 text-sm text-muted">{t.runComparisonFirst}</p><Link to="/" className="btn-primary mt-5 inline-flex">{t.home}</Link></div></main>;

  const values = numericDraft(draft);
  const moneyKeys = ['sorting', 'packaging', 'transportation', 'loading', 'unloading', 'marketCharges', 'other'];
  const percentKeys = ['marketChargePercentage', 'preDispatchLossPercentage', 'transitLossPercentage'];
  const expensesComplete = [...moneyKeys, 'boxCapacity', ...percentKeys].every((key) => values[key] !== null && Number.isFinite(values[key]) && values[key] >= 0)
    && values.boxCapacity > 0 && percentKeys.every((key) => values[key] < 100);
  const price = market.priceUsed ?? market.expectedPrice;
  const quantity = Number(input.quantity);
  const dispatched = expensesComplete ? quantity * (1 - values.preDispatchLossPercentage / 100) : null;
  const saleable = expensesComplete ? dispatched * (1 - values.transitLossPercentage / 100) : market.costs?.produce?.saleableQuantityKg ?? quantity;
  const gross = typeof price === 'number' ? price * saleable : null;
  const fixedExpenses = expensesComplete ? moneyKeys.reduce((sum, key) => sum + values[key], 0) : null;
  const percentageCharges = expensesComplete && gross !== null ? gross * values.marketChargePercentage / 100 : null;
  const totalExpenses = fixedExpenses === null ? null : fixedExpenses + (percentageCharges ?? 0);
  const net = gross !== null && totalExpenses !== null ? gross - totalExpenses : null;
  const localIncome = Number(results.localAgentIncome ?? Number(input.quantity) * Number(input.localOffer));
  const breakEven = expensesComplete && saleable > 0 ? (localIncome + fixedExpenses) / (saleable * (1 - values.marketChargePercentage / 100)) : null;
  const costRows = [
    ['sorting', t.sorting], ['packaging', t.packaging], ['transportation', t.transport],
    ['loading', t.loading], ['unloading', t.unloading], ['marketCharges', t.charges], ['other', t.other],
  ];
  const quoteKey = market.id || `${market.state}|${market.district}|${market.market}`;
  const currentQuote = manualQuotes[quoteKey] || manualQuotes[market.market];
  const isManual = market.priceSource === 'USER_PROVIDED' || market.comparisonMode === 'MANUAL_MARKET_PRICE';
  function expenseSourceLabel(key) {
    if (values[key] === null) return t.missingExpense;
    if (results.demoMode) return t.estimatedExpense;
    if (costsEntered) return t.enteredExpense;
    if (key === 'transportation') {
      const transport = market.costs?.expenses?.transportation;
      if (transport?.source === 'MANUAL' || String(transport?.rateSource || '').toLowerCase().includes('farmer-entered quotation')) return t.actualQuote;
      if (transport?.isEstimated === true) return t.estimatedExpense;
      if (transport?.rateSource) return t.knownRouteRate;
    }
    return market.costs?.costConfigurationSource === 'FARMER_OVERRIDES' ? t.enteredExpense : t.estimatedExpense;
  }

  async function saveCosts(event) {
    event.preventDefault();
    setLocalError('');
    if (!expensesComplete) { setLocalError(t.missingExpenseHelp); return; }
    const quantity = Number(input.quantity);
    const manualPriceObject = currentQuote || (isManual ? { price, unit: 'INR per kg' } : null);
    const manualQuote = manualPriceObject ? { [quoteKey]: manualPriceObject } : undefined;
    let marketCostOverride;
    if (results.demoMode) {
      marketCostOverride = { [market.id]: Object.fromEntries(moneyKeys.map((key) => [key, values[key]])) };
    } else {
      const dispatchedQuantity = quantity * (1 - values.preDispatchLossPercentage / 100);
      const boxesRequired = Math.max(1, Math.ceil(dispatchedQuantity / values.boxCapacity));
      marketCostOverride = { [quoteKey]: {
        sortingRate: values.sorting / quantity,
        boxCapacity: values.boxCapacity,
        costPerBox: values.packaging / boxesRequired,
        transportQuotation: values.transportation,
        loadingCost: values.loading,
        unloadingCost: values.unloading,
        fixedMarketCharges: values.marketCharges,
        marketChargePercentage: values.marketChargePercentage,
        preDispatchLossPercentage: values.preDispatchLossPercentage,
        transitLossPercentage: values.transitLossPercentage,
        lossPercentage: values.transitLossPercentage,
        otherExpenses: values.other,
      } };
    }
    try {
      const updated = await runComparison(input, { marketCostOverride, manualQuote });
      const found = [...(updated.rankedMarkets || []), ...(updated.priceComparisonMarkets || []), ...(updated.missingCostMarkets || [])].some((row) => row.id === quoteKey || `${row.state}|${row.district}|${row.market}` === quoteKey);
      if (!found) throw new Error('This market did not return a cost-complete comparison. Check the entered expenses and transport quote.');
      setCostsEntered(true);
      setNotice('Expenses recalculated for this comparison.');
    } catch (saveError) { setLocalError(userFacingError(saveError, t)); }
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
    } catch (saveError) { setLocalError(userFacingError(saveError, t)); }
  }

  const sourceStatus = market.priceSource === 'USER_PROVIDED' ? 'USER_PROVIDED' : market.priceSource === 'DEMO_DATA' ? 'DEMO_DATA' : market.comparisonMode || market.status;
  const historicalPoints = isDemoMode() ? (market.historicalPricePoints || market.priceHistory || []) : historyPoints;

  function retryHistory() {
    setHistoryError('');
    setHistoryLoading(true);
    api.getMarketPrices({ commodity: market.commodity || input.crop, state: market.state, district: market.district, market: market.market, limit: 100 })
      .then((result) => setHistoryPoints(toHistoricalPoints(result, market, input)))
      .catch((requestError) => setHistoryError(userFacingError(requestError, t) || t.historyUnavailable))
      .finally(() => setHistoryLoading(false));
  }

  return <main className="mx-auto max-w-7xl px-4 pb-12 pt-7 sm:px-6 lg:px-8">
    <button type="button" onClick={() => navigate('/compare')} className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-leaf focus-ring"><ArrowLeft size={14} />Back to comparison</button>
    <PageTitle eyebrow={`${market.state} · ${market.district}`} title={market.market} subtitle={`${input.crop} · ${market.variety || input.variety} · ${market.grade || input.grade}`} actions={<StatusBadge status={sourceStatus} /> } />

    {(results.demoMode || market.priceSource === 'DEMO_DATA') && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">DEMO MODE — illustrative numbers only; not live market quotations.</p>}
    {market.warnings?.map((warning) => <p key={warning} className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">{warning}</p>)}
    {!market.forecastAvailable && <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950"><CircleHelp size={16} className="mt-0.5 shrink-0" /><div><p className="font-bold">{t.reliabilityNote}</p><p className="mt-0.5">{t.uncertainty}</p></div></div>}

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
      <section className="space-y-5">
        <div className="panel p-4 sm:p-5"><h2 className="section-title">{t.incomeCalculation}</h2><div className="mt-3 rounded-lg border border-line px-3"><div className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm"><span className="font-medium text-ink">{t.grossAmount}</span><strong className="tabular-nums text-ink">{gross === null ? '—' : formatINR(gross)}</strong></div>{costRows.map(([key, label]) => <div key={key} className="flex items-center justify-between gap-3 border-b border-line py-2 text-xs"><span className="text-muted">{t.minus} {label}</span><span className="text-right"><strong className="tabular-nums text-ink">{values[key] === null ? '—' : `− ${formatINR(values[key])}`}</strong><small className={`ml-2 block sm:inline ${values[key] === null ? 'text-rose-700' : 'text-muted'}`}>{expenseSourceLabel(key)}</small></span></div>)}<div className="flex items-center justify-between gap-3 border-b border-line py-2 text-xs"><span className="text-muted">{t.minus} {t.percentageMarketCharges}</span><span className="text-right"><strong className="tabular-nums text-ink">{percentageCharges === null ? '—' : `− ${formatINR(percentageCharges)}`}</strong><small className="ml-2 block text-muted">{values.marketChargePercentage === null ? t.missingExpense : `${values.marketChargePercentage}%`}</small></span></div><div className="flex items-center justify-between gap-3 border-b border-line py-2 text-xs"><span className="text-muted">{t.saleableQuantity}</span><strong className="tabular-nums text-ink">{Number.isFinite(saleable) ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(saleable)} kg` : '—'}</strong></div><div className="flex items-center justify-between gap-3 py-3"><strong className="text-sm text-ink">{t.finalNet}</strong><strong className="text-lg tabular-nums text-leaf">{net === null ? t.allCostsNeeded : formatINR(net)}</strong></div></div><div className="mt-2 flex flex-wrap gap-2 text-xs"><StatusBadge status={sourceStatus} />{market.forecastAvailable ? <StatusBadge status="FORECAST_SUPPORTED">{t.forecast}</StatusBadge> : <StatusBadge status="INSUFFICIENT_HISTORY">{t.noForecast}</StatusBadge>}</div><p className="mt-3 text-[11px] text-muted">{t.reportDateLabel}: {displayDate(market.latestReportDate)} · {market.historicalObservationCount ?? market.observationCount ?? 0} {t.distinctObservation}</p></div>

        <section className="panel p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="section-title">{t.trend}</h2><p className="mt-1 text-xs text-muted">{t.reportDateLabel}: {displayDate(market.latestReportDate)}</p></div>{historyLoading && <span className="text-xs text-muted" role="status">{t.loadingOptions}</span>}</div>{historicalPoints.length >= 2 ? <PriceTrendChart points={historicalPoints} /> : <p className="rounded-lg bg-wash px-3 py-3 text-xs leading-5 text-muted">{historyError || t.noTrend}</p>}{historyError && <button type="button" onClick={retryHistory} className="mt-2 min-h-10 rounded-lg px-2 text-xs font-bold text-leaf focus-ring">{t.retry}</button>}</section>
      </section>

      <section className="space-y-5">
        <form onSubmit={saveCosts} className="panel p-4 sm:p-5"><h2 className="section-title">{t.editExpenses}</h2><p className="mt-1 text-xs leading-5 text-muted">{t.expenseInstructions}</p><p className="mt-2 text-[11px] text-muted">{results.demoMode ? t.estimatedExpense : t.enteredExpense}. {t.missingExpense}.</p><div className="mt-4 grid grid-cols-2 gap-3"><Field label={`${t.boxCapacity} (kg)`} htmlFor="cost-box-capacity"><input id="cost-box-capacity" type="number" inputMode="decimal" min="0.1" step="any" value={draft.boxCapacity} onChange={(event) => { setDraft((current) => ({ ...current, boxCapacity: event.target.value })); setNotice(''); }} className="form-control" placeholder={t.enterPrice}/></Field>{costRows.map(([key, label]) => <Field key={key} label={`${label} (₹)`} htmlFor={`cost-${key}`}><input id={`cost-${key}`} type="number" inputMode="decimal" min="0" step="any" value={draft[key]} onChange={(event) => { setDraft((current) => ({ ...current, [key]: event.target.value })); setNotice(''); }} className="form-control" placeholder={t.enterPrice}/></Field>)}</div><div className="mt-4 border-t border-line pt-3"><h3 className="text-xs font-bold text-ink">{t.additionalRates}</h3><div className="mt-3 grid grid-cols-2 gap-3"><Field label={`${t.marketChargeRate} (%)`} htmlFor="cost-market-percent"><input id="cost-market-percent" type="number" min="0" max="99.99" step="any" value={draft.marketChargePercentage} onChange={(event) => setDraft((current) => ({ ...current, marketChargePercentage: event.target.value }))} className="form-control" placeholder="0"/></Field><Field label={`${t.beforeDispatchLoss} (%)`} htmlFor="cost-predispatch-loss"><input id="cost-predispatch-loss" type="number" min="0" max="99.99" step="any" value={draft.preDispatchLossPercentage} onChange={(event) => setDraft((current) => ({ ...current, preDispatchLossPercentage: event.target.value }))} className="form-control" placeholder="0"/></Field><Field label={`${t.transitLoss} (%)`} htmlFor="cost-transit-loss"><input id="cost-transit-loss" type="number" min="0" max="99.99" step="any" value={draft.transitLossPercentage} onChange={(event) => setDraft((current) => ({ ...current, transitLossPercentage: event.target.value }))} className="form-control" placeholder="0"/></Field></div></div><div className="mt-4 rounded-lg bg-wash p-3 text-xs"><div className="flex justify-between"><span className="text-muted">{t.netIncome}</span><strong className="text-ink">{net === null ? t.allCostsNeeded : formatINR(net)}</strong></div><div className="mt-1 flex justify-between"><span className="text-muted">{t.breakEven}</span><strong className="text-ink">{breakEven === null ? t.allCostsNeeded : `${formatINR(breakEven)}/kg`}</strong></div></div><button type="submit" disabled={loading} className="btn-primary mt-4 w-full disabled:cursor-wait disabled:opacity-60"><Save size={15}/>{loading ? t.recalculate : t.saveCosts}</button></form>

        <form onSubmit={saveQuote} className="panel p-4 sm:p-5"><h2 className="section-title">{t.quoteTitle}</h2><p className="mt-1 text-xs leading-5 text-muted">{t.quoteDescription}</p>{currentQuote && <p className="mt-2 text-xs font-semibold text-blue-800">{t.manual}: {currentQuote.price} {currentQuote.unit}</p>}<div className="mt-4 grid grid-cols-[1fr_1.25fr] gap-3"><Field label={t.quotePrice} htmlFor="quote-price"><input id="quote-price" value={quotePrice} onChange={(event) => setQuotePrice(event.target.value)} type="number" min="0" step="any" className="form-control" placeholder="58" /></Field><Field label={t.quoteUnit} htmlFor="quote-unit"><select id="quote-unit" value={quoteUnit} onChange={(event) => setQuoteUnit(event.target.value)} className="form-control"><option>INR per kg</option><option>INR per quintal</option></select></Field></div><button type="submit" disabled={loading} className="btn-secondary mt-4 w-full disabled:opacity-60"><Check size={15} />{t.applyQuote}</button></form>
      </section>
    </div>

    {(notice || localError || visibleError) && <div className={`mt-5 rounded-lg border px-3 py-2.5 text-sm ${localError || visibleError ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-900'}`} role="status">{localError || visibleError || (notice.startsWith('Expenses') ? t.costsRecalculated : notice.startsWith('Quotation') ? t.quoteApplied : notice)}</div>}
  </main>;
}
