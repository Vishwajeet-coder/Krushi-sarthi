import mongoose from 'mongoose';

const sellingCostConfigSchema = new mongoose.Schema({
  commodity: { type: String, required: true, trim: true },
  destinationMarket: { type: String, trim: true, default: null },
  sortingRate: { type: Number, min: 0 },
  boxCapacity: { type: Number, min: Number.MIN_VALUE },
  costPerBox: { type: Number, min: 0 },
  loadingCost: { type: Number, min: 0 },
  unloadingCost: { type: Number, min: 0 },
  fixedMarketCharges: { type: Number, min: 0 },
  marketChargePercentage: { type: Number, min: 0, max: 99.99 },
  lossPercentage: { type: Number, min: 0, max: 99.99 },
  // Optional newer fields; legacy lossPercentage remains the transit loss percentage.
  preDispatchLossPercentage: { type: Number, min: 0, max: 99.99, default: 0 },
  transitLossPercentage: { type: Number, min: 0, max: 99.99 },
  otherExpenses: { type: Number, min: 0 },
  active: { type: Boolean, default: true },
  lastUpdated: { type: Date, default: Date.now },
}, { timestamps: true });

sellingCostConfigSchema.index({ commodity: 1, destinationMarket: 1, active:  1 }, { name: 'selling_cost_config_lookup' });

export const SellingCostConfig = mongoose.models.SellingCostConfig || mongoose.model('SellingCostConfig', sellingCostConfigSchema);
