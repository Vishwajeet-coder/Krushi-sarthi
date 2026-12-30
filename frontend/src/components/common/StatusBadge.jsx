import { AlertCircle, CheckCircle2, CircleHelp, Clock3, Database, UserRound } from 'lucide-react';

const statusStyles = {
  FORECAST: ['bg-green-50 text-green-800 ring-green-700/15', CheckCircle2],
  FORECAST_SUPPORTED: ['bg-green-50 text-green-800 ring-green-700/15', CheckCircle2],
  LATEST_REPORTED_PRICE: ['bg-amber-50 text-amber-900 ring-amber-700/15', Clock3],
  MANUAL_MARKET_PRICE: ['bg-blue-50 text-blue-800 ring-blue-700/15', UserRound],
  USER_PROVIDED: ['bg-blue-50 text-blue-800 ring-blue-700/15', UserRound],
  DEMO_DATA: ['bg-amber-50 text-amber-900 ring-amber-700/15', Database],
  MISSING_COSTS: ['bg-rose-50 text-rose-800 ring-rose-700/15', AlertCircle],
  STALE: ['bg-stone-100 text-stone-700 ring-stone-600/15', Clock3],
  INSUFFICIENT_HISTORY: ['bg-amber-50 text-amber-900 ring-amber-700/15', CircleHelp],
  INSUFFICIENT_DATA: ['bg-stone-100 text-stone-700 ring-stone-600/15', CircleHelp],
  PRICE_COMPARISON_ONLY: ['bg-amber-50 text-amber-900 ring-amber-700/15', CircleHelp],
};

export default function StatusBadge({ status, children, compact = false }) {
  const [style, Icon] = statusStyles[status] || ['bg-stone-100 text-stone-700 ring-stone-600/15', CircleHelp];
  const label = children || status?.replaceAll('_', ' ') || 'UNKNOWN';
  return <span className={`inline-flex w-fit items-center gap-1.5 rounded-md px-2 py-1 font-semibold ring-1 ring-inset ${compact ? 'text-[10px]' : 'text-[11px]'} ${style}`}><Icon size={compact ? 12 : 13} />{label}</span>;
}
