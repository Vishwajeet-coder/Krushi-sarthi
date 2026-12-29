import mongoose from 'mongoose';

const transportRateSchema = new mongoose.Schema({
  sourceState: { type: String, required: true, trim: true },
  sourceDistrict: { type: String, required: true, trim: true },
  destinationState: { type: String, required: true, trim: true },
  destinationDistrict: { type: String, required: true, trim: true },
  destinationMarket: { type: String, required: true, trim: true },
  commodity: { type: String, trim: true, default: null },
  ratePerKg: { type: Number, required: true, min: 0 },
  minimumCharge: { type: Number, min: 0, default: 0 },
  travelTimeDays: { type: Number, min: 0, validate: Number.isInteger },
  rateSource: { type: String, required: true, trim: true },
  isEstimated: { type: Boolean, default: true },
  lastUpdated: { type: Date, default: Date.now },
  active: { type: Boolean, default: true },
}, { timestamps: true });

transportRateSchema.index({ sourceDistrict: 1, destinationMarket: 1, commodity: 1, active: 1 }, { name: 'transport_route_lookup' });

export const TransportRate = mongoose.models.TransportRate || mongoose.model('TransportRate', transportRateSchema);
