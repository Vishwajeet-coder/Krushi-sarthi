import { SellingCostConfig } from '../models/SellingCostConfig.js';
import { TransportRate } from '../models/TransportRate.js';
import { ApiError } from '../utils/ApiError.js';
import { calculateSellingCosts } from './costCalculation.service.js';
import { getTransportationCost } from './transport.service.js';

const COST_FIELDS = ['sortingRate', 'boxCapacity', 'costPerBox', 'loadingCost', 'unloadingCost', 'fixedMarketCharges', 'marketChargePercentage', 'lossPercentage', 'otherExpenses'];
const LOSS_FIELDS = ['preDispatchLossPercentage', 'transitLossPercentage'];
const INPUT_FIELDS = new Set(['commodity', 'quantity', 'localOffer', 'marketPrice', 'sourceState', 'sourceDistrict', 'destinationState', 'destinationDistrict', 'destinationMarket', 'transportQuotation', ...COST_FIELDS, ...LOSS_FIELDS]);
const exact = (value) => ({ $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value.trim().replace(/\s+/g, ' ');
}

export async function resolveSellingCostConfiguration(body = {}, {
  configModel = SellingCostConfig, requireCompleteCostInputs = false,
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
  const completeFarmerCosts = COST_FIELDS.every((field) => field === 'lossPercentage'
    ? Object.hasOwn(body, field) || Object.hasOwn(body, 'transitLossPercentage')
    : Object.hasOwn(body, field));
  const completeConfiguredCosts = COST_FIELDS.every((field) => typeof config[field] === 'number' && Number.isFinite(config[field]));
  const allCostsKnown = COST_FIELDS.every((field) => field === 'lossPercentage'
    ? Object.hasOwn(body, field) || Object.hasOwn(body, 'transitLossPercentage') || typeof (config.transitLossPercentage ?? config.lossPercentage) === 'number'
    : Object.hasOwn(body, field) || (typeof config[field] === 'number' && Number.isFinite(config[field])));
  if (requireCompleteCostInputs && !allCostsKnown) {
    const missingFields = COST_FIELDS.filter((field) => field === 'lossPercentage'
      ? !Object.hasOwn(body, field) && !Object.hasOwn(body, 'transitLossPercentage') && typeof (config.transitLossPercentage ?? config.lossPercentage) !== 'number'
      : !Object.hasOwn(body, field) && (typeof config[field] !== 'number' || !Number.isFinite(config[field])));
    const error = new ApiError(422, 'A selling cost configuration is missing or incomplete; provide every missing cost override for this market');
    error.missingFields = missingFields;
    throw error;
  }
  const costs = {};
  for (const field of COST_FIELDS) costs[field] = Object.hasOwn(body, field) ? body[field] : (config[field] ?? (field === 'boxCapacity' ? undefined : 0));
  costs.preDispatchLossPercentage = body.preDispatchLossPercentage ?? config.preDispatchLossPercentage ?? 0;
  // Legacy lossPercentage has always reduced the revenue-bearing quantity; keep it as transit loss.
  costs.transitLossPercentage = body.transitLossPercentage ?? body.lossPercentage ?? config.transitLossPercentage ?? config.lossPercentage ?? 0;
  costs.lossPercentage = costs.transitLossPercentage;
  for (const field of LOSS_FIELDS) {
    if (typeof costs[field] !== 'number' || !Number.isFinite(costs[field]) || costs[field] < 0 || costs[field] >= 100) throw new ApiError(400, `${field} must be between 0 and less than 100`);
  }
  return { costs, config, configs, costConfigurationSource: configs.length === 0 ? (completeFarmerCosts ? 'FARMER_OVERRIDES' : 'MISSING')
    : !completeConfiguredCosts && Object.keys(body).some((field) => COST_FIELDS.includes(field)) ? 'CONFIGURATION_WITH_FARMER_OVERRIDES'
      : config.destinationMarket ? 'MARKET_SPECIFIC' : 'COMMODITY_DEFAULT' };
}

export async function estimateSellingCosts(body = {}, {
  configModel = SellingCostConfig, transportModel = TransportRate, transportResult, resolvedCosts, resolvedConfigurationSource,
  requireCompleteCostInputs = false,
} = {}) {
  const commodity = requireText(body.commodity, 'commodity');
  const sourceDistrict = requireText(body.sourceDistrict, 'sourceDistrict');
  const destinationMarket = requireText(body.destinationMarket, 'destinationMarket');
  const sourceState = body.sourceState === undefined ? undefined : requireText(body.sourceState, 'sourceState');
  const destinationState = body.destinationState === undefined ? undefined : requireText(body.destinationState, 'destinationState');
  const destinationDistrict = body.destinationDistrict === undefined ? undefined : requireText(body.destinationDistrict, 'destinationDistrict');
  const { costs, costConfigurationSource } = resolvedCosts
    ? { costs: resolvedCosts, costConfigurationSource: resolvedConfigurationSource ?? 'RESOLVED_CONFIGURATION' }
    : await resolveSellingCostConfiguration(body, { configModel, requireCompleteCostInputs });

  const calculationInput = { commodity, quantity: body.quantity, localOffer: body.localOffer, marketPrice: body.marketPrice, ...costs };
  // Validate calculation inputs before performing a transport database lookup.
  calculateSellingCosts(calculationInput);

  const quantity = body.quantity;
  const dispatchedQuantity = quantity * (1 - costs.preDispatchLossPercentage / 100);
  const transport = transportResult ?? await getTransportationCost({
    sourceState, sourceDistrict, destinationState, destinationDistrict, destinationMarket,
    commodity, quantityKg: dispatchedQuantity, transportQuotation: body.transportQuotation,
  }, transportModel);
  const result = calculateSellingCosts({ ...calculationInput, ...costs }, transport);
  result.costConfigurationSource = costConfigurationSource;
  return result;
}
