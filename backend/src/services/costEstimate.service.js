import { SellingCostConfig } from '../models/SellingCostConfig.js';
import { TransportRate } from '../models/TransportRate.js';
import { ApiError } from '../utils/ApiError.js';
import { calculateSellingCosts } from './costCalculation.service.js';
import { getTransportationCost } from './transport.service.js';

const COST_FIELDS = ['sortingRate', 'boxCapacity', 'costPerBox', 'loadingCost', 'unloadingCost', 'fixedMarketCharges', 'marketChargePercentage', 'lossPercentage', 'otherExpenses'];
const INPUT_FIELDS = new Set(['commodity', 'quantity', 'localOffer', 'marketPrice', 'sourceState', 'sourceDistrict', 'destinationState', 'destinationDistrict', 'destinationMarket', 'transportQuotation', ...COST_FIELDS]);
const exact = (value) => ({ $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value.trim().replace(/\s+/g, ' ');
}

export async function estimateSellingCosts(body = {}, {
  configModel = SellingCostConfig, transportModel = TransportRate,
} = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Request body must be a JSON object');
  const unknown = Object.keys(body).find((field) => !INPUT_FIELDS.has(field));
  if (unknown) throw new ApiError(400, `Unsupported input field: ${unknown}`);
  const commodity = requireText(body.commodity, 'commodity');
  const sourceDistrict = requireText(body.sourceDistrict, 'sourceDistrict');
  const destinationMarket = requireText(body.destinationMarket, 'destinationMarket');
  const sourceState = body.sourceState === undefined ? undefined : requireText(body.sourceState, 'sourceState');
  const destinationState = body.destinationState === undefined ? undefined : requireText(body.destinationState, 'destinationState');
  const destinationDistrict = body.destinationDistrict === undefined ? undefined : requireText(body.destinationDistrict, 'destinationDistrict');

  const configs = await configModel.find({ commodity: exact(commodity), active: true, $or: [{ destinationMarket: exact(destinationMarket) }, { destinationMarket: null }, { destinationMarket: { $exists: false } }] }).sort({ lastUpdated: -1 }).lean();
  const config = configs.find((item) => item.destinationMarket?.toLocaleLowerCase('en-IN') === destinationMarket.toLocaleLowerCase('en-IN'))
    ?? configs.find((item) => !item.destinationMarket) ?? {};
  const costs = {};
  for (const field of COST_FIELDS) costs[field] = Object.hasOwn(body, field) ? body[field] : (config[field] ?? (field === 'boxCapacity' ? undefined : 0));

  const calculationInput = { commodity, quantity: body.quantity, localOffer: body.localOffer, marketPrice: body.marketPrice, ...costs };
  // Validate calculation inputs before performing a transport database lookup.
  calculateSellingCosts(calculationInput);

  const quantity = body.quantity;
  const lossPercentage = costs.lossPercentage;
  const saleableQuantity = typeof quantity === 'number' && typeof lossPercentage === 'number'
    ? quantity * (1 - lossPercentage / 100)
    : quantity;
  const transport = await getTransportationCost({
    sourceState, sourceDistrict, destinationState, destinationDistrict, destinationMarket,
    commodity, quantityKg: saleableQuantity, transportQuotation: body.transportQuotation,
  }, transportModel);
  return calculateSellingCosts(calculationInput, transport);
}
