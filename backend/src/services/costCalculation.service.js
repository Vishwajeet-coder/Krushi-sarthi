import { ApiError } from '../utils/ApiError.js';

const money = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const quantityPrecision = (value) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;

function number(value, field, { required = false, min = 0, max = Infinity, exclusiveMax = false } = {}) {
  if (value === undefined && !required) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new ApiError(400, `${field} must be a number`);
  if (value < min || (exclusiveMax ? value >= max : value > max)) {
    const limit = exclusiveMax ? `less than ${max}` : `between ${min} and ${max}`;
    throw new ApiError(400, `${field} must be ${limit}`);
  }
  return value;
}

/** Pure calculation: inputs plus a resolved transport result, with no I/O. */
export function calculateSellingCosts(input, transport = { status: 'MISSING_COST' }) {
  const quantity = number(input.quantity, 'quantity', { required: true, min: Number.MIN_VALUE });
  const localOffer = number(input.localOffer, 'localOffer', { required: true });
  const marketPrice = number(input.marketPrice, 'marketPrice', { required: true });
  const sortingRate = number(input.sortingRate, 'sortingRate');
  const boxCapacity = number(input.boxCapacity, 'boxCapacity', { required: true, min: Number.MIN_VALUE });
  const costPerBox = number(input.costPerBox, 'costPerBox');
  const loadingCost = number(input.loadingCost, 'loadingCost');
  const unloadingCost = number(input.unloadingCost, 'unloadingCost');
  const fixedMarketCharges = number(input.fixedMarketCharges, 'fixedMarketCharges');
  const marketChargePercentage = number(input.marketChargePercentage, 'marketChargePercentage', { max: 100, exclusiveMax: true });
  const preDispatchLossPercentage = number(input.preDispatchLossPercentage, 'preDispatchLossPercentage', { max: 100, exclusiveMax: true });
  // Backward compatibility: legacy lossPercentage means post-dispatch transit loss.
  const transitLossPercentage = number(input.transitLossPercentage ?? input.lossPercentage, input.transitLossPercentage === undefined ? 'lossPercentage' : 'transitLossPercentage', { max: 100, exclusiveMax: true });
  const otherExpenses = number(input.otherExpenses, 'otherExpenses');

  const localIncome = money(quantity * localOffer);
  const preDispatchLossQuantity = quantityPrecision(quantity * preDispatchLossPercentage / 100);
  const dispatchedQuantity = quantityPrecision(quantity - preDispatchLossQuantity);
  const transitLossQuantity = quantityPrecision(dispatchedQuantity * transitLossPercentage / 100);
  const saleableQuantity = quantityPrecision(dispatchedQuantity - transitLossQuantity);
  const boxesRequired = Math.ceil(dispatchedQuantity / boxCapacity);
  const sortingCost = money(quantity * sortingRate);
  const packagingCost = money(boxesRequired * costPerBox);
  const grossRevenue = money(saleableQuantity * marketPrice);
  const percentageMarketCharges = money(grossRevenue * marketChargePercentage / 100);
  if (transport?.status === 'AVAILABLE' && (typeof transport.totalCost !== 'number' || !Number.isFinite(transport.totalCost) || transport.totalCost < 0)) {
    throw new ApiError(400, 'transportation cost must be a non-negative number');
  }
  const transportAvailable = transport?.status === 'AVAILABLE' && typeof transport.totalCost === 'number' && Number.isFinite(transport.totalCost);
  const fixedSellingExpenses = money(sortingCost + packagingCost + loadingCost + unloadingCost + fixedMarketCharges + otherExpenses + (transportAvailable ? transport.totalCost : 0));
  const totalSellingExpenses = transportAvailable ? money(fixedSellingExpenses + percentageMarketCharges) : null;
  const netIncome = transportAvailable ? money(grossRevenue - totalSellingExpenses) : null;
  const expectedGain = transportAvailable ? money(netIncome - localIncome) : null;
  const breakEvenPrice = transportAvailable
    ? money((localIncome + fixedSellingExpenses) / (saleableQuantity * (1 - marketChargePercentage / 100)))
    : null;

  return {
    commodity: input.commodity,
    quantityKg: quantity,
    localAgent: { offerPerKg: localOffer, income: localIncome },
    directApmc: {
      status: transportAvailable ? 'ESTIMATED' : 'MISSING_TRANSPORT_COST',
      marketPricePerKg: marketPrice,
      produce: {
        harvestedQuantityKg: quantity,
        preDispatchLossPercentage,
        preDispatchLossQuantityKg: preDispatchLossQuantity,
        dispatchedQuantityKg: dispatchedQuantity,
        transitLossPercentage,
        lossPercentage: transitLossPercentage,
        lossQuantityKg: quantityPrecision(quantity - saleableQuantity),
        transitLossQuantityKg: transitLossQuantity,
        saleableQuantityKg: saleableQuantity,
      },
      grossRevenue,
      expenses: {
        sorting: { ratePerKg: sortingRate, amount: sortingCost },
        packaging: { boxCapacityKg: boxCapacity, boxesRequired, costPerBox, amount: packagingCost },
        transportation: transportAvailable ? { ...transport, amount: money(transport.totalCost) } : { status: 'MISSING_COST', amount: null, source: null },
        loadingCost,
        unloadingCost,
        loadingAndUnloading: money(loadingCost + unloadingCost),
        fixedMarketCharges,
        marketChargePercentage,
        percentageMarketCharges,
        otherExpenses,
        totalSellingExpenses,
      },
      netIncome,
      expectedGainComparedWithLocalOffer: expectedGain,
      breakEvenSellingPricePerKg: breakEvenPrice,
    },
    moreProfitableOption: expectedGain === null ? 'UNDETERMINED' : expectedGain > 0 ? 'DIRECT_APMC' : expectedGain < 0 ? 'LOCAL_AGENT' : 'EQUAL',
    currency: 'INR',
    monetaryPrecision: 'Rounded to 2 decimal places',
  };
}
