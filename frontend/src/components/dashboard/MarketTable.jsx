import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import StatusBadge from '../common/StatusBadge.jsx';
import { messages } from '../../locales/translations.js';
import { useApp } from '../../hooks/AppContext.jsx';
import { formatINR, displayDate } from '../../utils/format.js';

function priceFor(row) { return row.priceUsed ?? row.expectedPrice ?? null; }
function incomeFor(row) { return row.netIncome ?? row.expectedNetIncome ?? null; }
function expensesFor(row) { return row.totalExpenses ?? row.costs?.expenses?.totalSellingExpenses ?? null; }

function DataBadge({ row, t }) {
  const status = row.priceSource === 'USER_PROVIDED' ? 'USER_PROVIDED'
    : row.priceSource === 'DEMO_DATA' ? 'DEMO_DATA'
      : row.comparisonMode === 'FORECAST' ? 'FORECAST' : row.comparisonMode || row.status;
  return <StatusBadge status={status} compact>{status === 'FORECAST' ? t.forecast : status === 'USER_PROVIDED' ? t.manual : status === 'DEMO_DATA' ? t.demo : t.latest}</StatusBadge>;
}

function MarketRow({ row }) {
  const navigate = useNavigate();
  const { language } = useApp();
  const t = messages[language];
  const [expanded, setExpanded] = useState(false);
  const income = incomeFor(row);
  const gain = row.expectedGain ?? row.expectedGainComparedWithLocalAgent;
  const freshness = row.priceFreshnessStatus === 'STALE' ? t.stale : row.priceFreshnessStatus === 'FRESH' ? t.fresh : '—';
  const routeId = encodeURIComponent(row.id || `${row.state}|${row.district}|${row.market}`);
  return <>
    <tr className="hidden border-t border-line md:table-row">
      <td className="px-4 py-3.5"><div className="font-semibold text-ink">{row.market}</div><div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><MapPin size={12} />{row.district}, {row.state}</div></td>
      <td className="px-4 py-3.5"><div className="font-semibold tabular-nums text-ink">{priceFor(row) === null ? '—' : `${formatINR(priceFor(row))}/kg`}</div><div className="mt-1"><DataBadge row={row} t={t} /></div></td>
      <td className="px-4 py-3.5 tabular-nums text-ink">{formatINR(expensesFor(row))}</td>
      <td className="px-4 py-3.5 font-bold tabular-nums text-ink">{formatINR(income)}</td>
      <td className={`px-4 py-3.5 font-semibold tabular-nums ${gain >= 0 ? 'text-leaf' : 'text-red-700'}`}>{gain === undefined ? '—' : `${gain >= 0 ? '+' : '−'}${formatINR(Math.abs(gain))}`}</td>
      <td className="px-4 py-3.5"><span className="text-xs font-medium text-ink">{displayDate(row.latestReportDate)}</span><span className="mt-0.5 block text-[11px] text-muted">{freshness}{row.forecastAvailable ? ` · ${row.historicalObservationCount ?? row.observationCount ?? '—'} ${t.reports}` : ''}</span></td>
      <td className="px-4 py-3.5"><button type="button" onClick={() => navigate(`/market/${routeId}`)} className="rounded-lg px-2.5 py-2 text-xs font-bold text-leaf hover:bg-green-50 focus-ring">{t.viewDetails} <span aria-hidden="true">→</span></button></td>
    </tr>
    <tr className="border-t border-line md:hidden"><td className="px-3 py-3" colSpan="7"><div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="font-semibold text-ink">{row.market}</div><p className="mt-0.5 text-xs text-muted">{row.district}, {row.state}</p><div className="mt-2 flex flex-wrap items-center gap-2"><DataBadge row={row} t={t} /><span className="text-[11px] text-muted">{formatINR(priceFor(row))}/kg</span></div></div><div className="text-right"><p className="text-[10px] text-muted">{t.netIncome}</p><p className="font-bold tabular-nums text-ink">{formatINR(income)}</p></div></div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs"><div><span className="text-muted">{t.expenses}</span><p className="mt-0.5 font-semibold">{formatINR(expensesFor(row))}</p></div><div><span className="text-muted">{t.loss}</span><p className={`mt-0.5 font-semibold ${gain >= 0 ? 'text-leaf' : 'text-red-700'}`}>{gain === undefined ? '—' : `${gain >= 0 ? '+' : '−'}${formatINR(Math.abs(gain))}`}</p></div><button type="button" aria-expanded={expanded} className="mt-1 min-h-10 justify-self-start rounded-lg px-2 font-bold text-leaf focus-ring" onClick={() => setExpanded(!expanded)}>{expanded ? t.hideDetails : t.viewDetails} {expanded ? <ChevronDown size={14} className="inline" /> : <ChevronRight size={14} className="inline" />}</button><button type="button" className="mt-1 min-h-10 justify-self-end rounded-lg px-2 font-bold text-leaf focus-ring" onClick={() => navigate(`/market/${routeId}`)}>{t.viewMarketDetails} →</button></div>
      {expanded && <div className="mt-2 rounded-lg bg-wash p-3 text-xs"><span className="text-muted">{t.freshnessLabel}: </span><span>{displayDate(row.latestReportDate)} · {freshness}</span></div>}</td></tr>
  </>;
}

export default function MarketTable({ markets, title, description, sortBy, setSortBy }) {
  const { language } = useApp();
  const t = messages[language];
  const rows = useMemo(() => [...markets].sort((a, b) => sortBy === 'expenses'
    ? (expensesFor(a) ?? Infinity) - (expensesFor(b) ?? Infinity)
    : (incomeFor(b) ?? -Infinity) - (incomeFor(a) ?? -Infinity)), [markets, sortBy]);
  if (!markets.length) return null;
  return <section className="panel overflow-hidden"><div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-end sm:justify-between sm:px-5"><div><h2 className="section-title">{title}</h2>{description && <p className="mt-1 text-xs text-muted">{description}</p>}</div><label className="flex items-center gap-2 text-xs text-muted">{t.sortBy}<select className="rounded-lg border border-line bg-white px-2.5 py-2 text-xs font-semibold text-ink focus-ring" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="netIncome">{t.sortNet}</option><option value="expenses">{t.sortExpenses}</option></select></label></div><div className="overflow-x-auto"><table className="w-full border-collapse text-left"><thead className="hidden bg-wash text-[10px] font-bold uppercase tracking-wide text-muted md:table-header-group"><tr>{[t.market, t.reportedEstimatedPrice, t.expenses, t.netIncome, t.loss, t.freshnessLabel, ''].map((heading, index) => <th key={`${heading}-${index}`} className="px-4 py-2.5">{heading}</th>)}</tr></thead><tbody>{rows.map((row) => <MarketRow key={row.id || `${row.market}-${row.grade}`} row={row} />)}</tbody></table></div></section>;
}
