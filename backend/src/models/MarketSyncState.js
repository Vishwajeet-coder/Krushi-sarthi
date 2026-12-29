import mongoose from 'mongoose';

const marketSyncStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  lastSynchronizationAt: { type: Date, required: true },
}, { timestamps: true });

export const MarketSyncState = mongoose.models.MarketSyncState || mongoose.model('MarketSyncState', marketSyncStateSchema);
