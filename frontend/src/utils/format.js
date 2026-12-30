export const formatINR = (value, options = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, ...options }).format(value);
};

export const formatNumber = (value) => typeof value === 'number' && Number.isFinite(value)
  ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value)
  : '—';

export const displayDate = (date) => {
  if (!date) return '—';
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? '—' : value.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
