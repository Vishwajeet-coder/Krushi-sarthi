import { ApiError } from '../utils/ApiError.js';

export function normalizeName(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(502, `AGMARKNET returned an invalid ${field}`);
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN').replace(/(^|\s)\p{L}/gu, (letter) => letter.toLocaleUpperCase('en-IN'));
}

export function parseArrivalDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  if (typeof value !== 'string') throw new ApiError(502, 'AGMARKNET returned an invalid arrival date');
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new ApiError(502, 'AGMARKNET returned an invalid arrival date');
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCDate() !== Number(day) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCFullYear() !== Number(year)) {
    throw new ApiError(502, 'AGMARKNET returned an invalid arrival date');
  }
  return date;
}

function numericPrice(value, field) {
  if (value === null || value === undefined || String(value).trim() === '') throw new ApiError(502, `AGMARKNET returned an invalid ${field}`);
  const number = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(number) || number < 0) throw new ApiError(502, `AGMARKNET returned an invalid ${field}`);
  return number;
}

export function normalizeMarketRecord(record, lastFetchedAt = new Date()) {
  const source = record?.sourcePricesInrPerQuintal ?? record;
  const price = (camel, snake) => numericPrice(source[camel] ?? source[snake], snake);
  const unit = record?.unit ?? record?.sourcePriceUnit ?? 'INR per quintal';
  if (typeof unit !== 'string' || !unit.trim()) throw new ApiError(502, 'AGMARKNET returned an invalid unit');
  const minPrice = price('min_price', 'min_price');
  const maxPrice = price('max_price', 'max_price');
  const modalPrice = price('modal_price', 'modal_price');
  if (minPrice > maxPrice || modalPrice < minPrice || modalPrice > maxPrice) throw new ApiError(502, 'AGMARKNET returned inconsistent price values');
  return {
    state: normalizeName(record.state, 'state'), district: normalizeName(record.district, 'district'),
    market: normalizeName(record.market, 'market'), commodity: normalizeName(record.commodity, 'commodity'),
    variety: normalizeName(record.variety || 'Unknown', 'variety'), grade: normalizeName(record.grade || 'Unknown', 'grade'),
    minPrice, maxPrice, modalPrice,
    unit: unit.trim(), arrivalDate: parseArrivalDate(record.arrival_date ?? record.reportDate),
    source: 'AGMARKNET', lastFetchedAt,
  };
}
