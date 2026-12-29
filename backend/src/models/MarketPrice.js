import mongoose from 'mongoose';

const marketPriceSchema = new mongoose.Schema({
  state: { type: String, required: true, trim: true },
  district: { type: String, required: true, trim: true },
  market: { type: String, required: true, trim: true },
  commodity: { type: String, required: true, trim: true },
  variety: { type: String, required: true, trim: true, default: 'Unknown' },
  grade: { type: String, required: true, trim: true, default: 'Unknown' },
  minPrice: { type: Number, required: true, min: 0 },
  maxPrice: { type: Number, required: true, min: 0 },
  modalPrice: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, trim: true },
  arrivalDate: { type: Date, required: true },
  source: { type: String, required: true, default: 'AGMARKNET' },
  lastFetchedAt: { type: Date, required: true },
}, { timestamps: true });

marketPriceSchema.index(
  { state: 1, district: 1, market: 1, commodity: 1, variety: 1, grade: 1, arrivalDate: 1 },
  { unique: true, name: 'market_daily_record_unique' },
);

marketPriceSchema.index(
  { commodity: 1, state: 1, district: 1, arrivalDate: -1 },
  { name: 'market_discovery_geography' },
);

marketPriceSchema.index(
  { state: 1, district: 1, market: 1, commodity: 1, arrivalDate: 1 },
  { name: 'market_forecast_history' },
);

export const MarketPrice = mongoose.models.MarketPrice || mongoose.model('MarketPrice', marketPriceSchema);
