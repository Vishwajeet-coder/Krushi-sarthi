import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSellingCosts } from '../src/services/costCalculation.service.js';
import { estimateSellingCosts } from '../src/services/costEstimate.service.js';
import { getTransportationCost } from '../src/services/transport.service.js';

const base = {
  commodity: 'Pomegranate', quantity: 1000, localOffer: 50, marketPrice: 65,
  sortingRate: 1, boxCapacity: 20, costPerBox: 40, loadingCost: 500,
  fixedMarketCharges: 500, marketChargePercentage: 0, lossPercentage: 0, otherExpenses: 0,
};
const manualTransport = { status: 'AVAILABLE', source: 'MANUAL', totalCost: 4000, rateSource: 'Farmer-entered quotation', isEstimated: false };

test('calculates a profitable direct APMC sale and transparent break-even', () => {
  const result = calculateSellingCosts(base, manualTransport);
  assert.equal(result.localAgent.income, 50000);
  assert.equal(result.directApmc.grossRevenue, 65000);
  assert.equal(result.directApmc.expenses.totalSellingExpenses, 8000);
  assert.equal(result.directApmc.netIncome, 57000);
  assert.equal(result.directApmc.expectedGainComparedWithLocalOffer, 7000);
  assert.equal(result.directApmc.breakEvenSellingPricePerKg, 58);
  assert.equal(result.moreProfitableOption, 'DIRECT_APMC');
});

test('shows local agent as more profitable when APMC expenses outweigh the price difference', () => {
  const result = calculateSellingCosts({ ...base, localOffer: 60 }, manualTransport);
  assert.equal(result.directApmc.netIncome, 57000);
  assert.equal(result.directApmc.expectedGainComparedWithLocalOffer, -3000);
  assert.equal(result.moreProfitableOption, 'LOCAL_AGENT');
});

test('reports equal income when APMC net equals local offer', () => {
  const result = calculateSellingCosts({ ...base, marketPrice: 58 }, manualTransport);
  assert.equal(result.directApmc.netIncome, 50000);
  assert.equal(result.directApmc.expectedGainComparedWithLocalOffer, 0);
  assert.equal(result.moreProfitableOption, 'EQUAL');
});

test('applies produce loss once to saleable quantity and revenue', () => {
  const result = calculateSellingCosts({ ...base, lossPercentage: 10 }, manualTransport);
  assert.equal(result.directApmc.produce.lossQuantityKg, 100);
  assert.equal(result.directApmc.produce.dispatchedQuantityKg, 1000);
  assert.equal(result.directApmc.produce.saleableQuantityKg, 900);
  assert.equal(result.directApmc.grossRevenue, 58500);
  assert.equal(result.directApmc.expenses.packaging.boxesRequired, 50);
});

test('pre-dispatch loss reduces dispatched freight quantity while transit loss only reduces saleable quantity', async () => {
  let freightQuantity;
  const transportModel = { find: () => ({ sort() { return this; }, lean: async () => [{ ratePerKg: 2, minimumCharge: 0, rateSource: 'TEST', isEstimated: false }] }) };
  const estimate = await estimateSellingCosts({
    commodity: 'Pomegranate', quantity: 100, localOffer: 10, marketPrice: 20,
    sourceDistrict: 'Pune', destinationMarket: 'Delhi', boxCapacity: 20, costPerBox: 5,
    sortingRate: 0, loadingCost: 0, unloadingCost: 0, fixedMarketCharges: 0, marketChargePercentage: 0,
    preDispatchLossPercentage: 10, transitLossPercentage: 20,
  }, { configModel: { find: () => ({ sort() { return this; }, lean: async () => [] }) }, transportModel });
  freightQuantity = estimate.directApmc.produce.dispatchedQuantityKg;
  assert.equal(freightQuantity, 90);
  assert.equal(estimate.directApmc.produce.saleableQuantityKg, 72);
  assert.equal(estimate.directApmc.expenses.packaging.boxesRequired, 5);
  assert.equal(estimate.directApmc.expenses.transportation.amount, 180);
});

test('uses percentage market charges and includes them in correct break-even formula', () => {
  const result = calculateSellingCosts({ ...base, marketChargePercentage: 10 }, manualTransport);
  assert.equal(result.directApmc.expenses.percentageMarketCharges, 6500);
  assert.equal(result.directApmc.expenses.totalSellingExpenses, 14500);
  assert.equal(result.directApmc.netIncome, 50500);
  assert.equal(result.directApmc.breakEvenSellingPricePerKg, 64.44);
});

test('rounds packaging up for a partial final box', () => {
  const result = calculateSellingCosts({ ...base, quantity: 21, localOffer: 1, marketPrice: 2, sortingRate: 0, boxCapacity: 20, costPerBox: 10 }, manualTransport);
  assert.equal(result.directApmc.expenses.packaging.boxesRequired, 2);
  assert.equal(result.directApmc.expenses.packaging.amount, 20);
});

test('returns an explicit missing transport status instead of assuming zero cost', () => {
  const result = calculateSellingCosts(base, { status: 'MISSING_COST', totalCost: null });
  assert.equal(result.directApmc.status, 'MISSING_TRANSPORT_COST');
  assert.equal(result.directApmc.expenses.transportation.amount, null);
  assert.equal(result.directApmc.netIncome, null);
  assert.equal(result.moreProfitableOption, 'UNDETERMINED');
});

test('rejects invalid quantities, expenses, box capacity, loss and market percentages', () => {
  assert.throws(() => calculateSellingCosts({ ...base, quantity: 0 }, manualTransport), /quantity/);
  assert.throws(() => calculateSellingCosts({ ...base, sortingRate: -1 }, manualTransport), /sortingRate/);
  assert.throws(() => calculateSellingCosts({ ...base, boxCapacity: 0 }, manualTransport), /boxCapacity/);
  assert.throws(() => calculateSellingCosts({ ...base, lossPercentage: 100 }, manualTransport), /lossPercentage/);
  assert.throws(() => calculateSellingCosts({ ...base, marketChargePercentage: 100 }, manualTransport), /marketChargePercentage/);
});

test('accepts farmer zero overrides instead of configured defaults', async () => {
  const config = { commodity: 'Pomegranate', destinationMarket: 'Delhi', sortingRate: 8, boxCapacity: 20, costPerBox: 75, lossPercentage: 5 };
  const configModel = { find: () => ({ sort() { return this; }, lean: async () => [config] }) };
  const transportModel = { find: () => assert.fail('manual quote should skip transport database lookup') };
  const result = await estimateSellingCosts({
    commodity: 'Pomegranate', quantity: 100, localOffer: 10, marketPrice: 20,
    sourceDistrict: 'Pune', destinationMarket: 'Delhi', transportQuotation: 0,
    sortingRate: 0, costPerBox: 0, lossPercentage: 0,
  }, { configModel, transportModel });
  assert.equal(result.directApmc.expenses.sorting.amount, 0);
  assert.equal(result.directApmc.expenses.packaging.amount, 0);
  assert.equal(result.directApmc.produce.saleableQuantityKg, 100);
  assert.equal(result.directApmc.expenses.transportation.source, 'MANUAL');
  assert.equal(result.directApmc.expenses.transportation.amount, 0);
});

test('manual quotation has priority over stored route rates', async () => {
  const result = await getTransportationCost({ sourceDistrict: 'Pune', destinationMarket: 'Delhi', commodity: 'Pomegranate', quantityKg: 100, transportQuotation: 4000 }, {
    find: () => assert.fail('manual quotation should win'),
  });
  assert.equal(result.source, 'MANUAL');
  assert.equal(result.totalCost, 4000);
});

test('stored route rate applies minimum transport charge and marks estimate source', async () => {
  let filter;
  const result = await getTransportationCost({ sourceDistrict: 'Pune', destinationMarket: 'Delhi', commodity: 'Pomegranate', quantityKg: 100 }, {
    find(value) { filter = value; return { sort() { return this; }, lean: async () => [{ commodity: 'Pomegranate', ratePerKg: 2, minimumCharge: 300, rateSource: 'DEMO DATA - NOT VERIFIED', isEstimated: true, sourceDistrict: 'Pune', destinationMarket: 'Delhi' }] }; },
  });
  assert.equal(filter.active, true);
  assert.equal(result.totalCost, 300);
  assert.equal(result.source, 'STORED_ESTIMATE');
  assert.equal(result.rateSource, 'DEMO DATA - NOT VERIFIED');
  assert.equal(result.isEstimated, true);
});

test('returns missing rate when no stored route exists and rejects negative manual quotation', async () => {
  const missing = await getTransportationCost({ sourceDistrict: 'Pune', destinationMarket: 'Delhi', commodity: 'Pomegranate', quantityKg: 100 }, {
    find: () => ({ sort() { return this; }, lean: async () => [] }),
  });
  assert.equal(missing.status, 'MISSING_COST');
  await assert.rejects(getTransportationCost({ transportQuotation: -1 }), /non-negative/);
});
