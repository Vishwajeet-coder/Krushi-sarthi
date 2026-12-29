import { TransportRate } from '../models/TransportRate.js';
import { ApiError } from '../utils/ApiError.js';

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const exact = (value) => ({ $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });

export async function getTransportationCost({
  sourceState, sourceDistrict, destinationState, destinationDistrict, destinationMarket, commodity,
  quantityKg, transportQuotation,
} = {}, model = TransportRate) {
  if (transportQuotation !== undefined) {
    if (typeof transportQuotation !== 'number' || !Number.isFinite(transportQuotation) || transportQuotation < 0) {
      throw new ApiError(400, 'transportQuotation must be a non-negative number');
    }
    return { status: 'AVAILABLE', source: 'MANUAL', totalCost: roundMoney(transportQuotation), rateSource: 'Farmer-entered quotation', isEstimated: false };
  }

  const requiredNames = { sourceDistrict, destinationMarket, commodity };
  for (const [field, value] of Object.entries(requiredNames)) {
    if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} is required for stored transport rate lookup`);
  }
  const routeFilter = {
    sourceDistrict: exact(sourceDistrict.trim()),
    destinationMarket: exact(destinationMarket.trim()),
    active: true,
    $or: [{ commodity: exact(commodity.trim()) }, { commodity: null }, { commodity: { $exists: false } }],
  };
  if (sourceState) routeFilter.sourceState = exact(sourceState.trim());
  if (destinationState) routeFilter.destinationState = exact(destinationState.trim());
  if (destinationDistrict) routeFilter.destinationDistrict = exact(destinationDistrict.trim());

  const routes = await model.find(routeFilter).sort({ lastUpdated: -1 }).lean();
  const normalizedCommodity = commodity.trim().toLocaleLowerCase('en-IN');
  const matchingRoutes = [
    ...routes.filter((item) => item.commodity?.trim().toLocaleLowerCase('en-IN') === normalizedCommodity),
    ...routes.filter((item) => !item.commodity),
  ];
  const route = matchingRoutes.find((item) => Number.isFinite(item.ratePerKg) && item.ratePerKg >= 0
    && Number.isFinite(item.minimumCharge ?? 0) && (item.minimumCharge ?? 0) >= 0
    && (item.ratePerKg > 0 || (item.minimumCharge ?? 0) > 0));
  if (!route) {
    return { status: 'MISSING_COST', source: null, totalCost: null, rateSource: null, isEstimated: null };
  }
  if (typeof quantityKg !== 'number' || !Number.isFinite(quantityKg) || quantityKg <= 0) throw new ApiError(400, 'quantityKg must be a positive number');
  const calculatedRateCost = quantityKg * route.ratePerKg;
  const totalCost = roundMoney(Math.max(calculatedRateCost, route.minimumCharge ?? 0));
  return {
    status: 'AVAILABLE', source: 'STORED_ESTIMATE', totalCost,
    ratePerKg: route.ratePerKg, minimumCharge: route.minimumCharge ?? 0,
    travelTimeDays: route.travelTimeDays,
    rateSource: route.rateSource, isEstimated: route.isEstimated,
    route: { sourceDistrict: route.sourceDistrict, destinationMarket: route.destinationMarket },
  };
}
