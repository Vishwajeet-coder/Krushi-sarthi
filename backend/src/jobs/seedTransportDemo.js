import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { TransportRate } from '../models/TransportRate.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo transport rates cannot be seeded when NODE_ENV=production');
}

const demoRoutes = [
  { sourceState: 'Maharashtra', sourceDistrict: 'Pune', destinationState: 'Maharashtra', destinationDistrict: 'Mumbai', destinationMarket: 'Mumbai', commodity: 'Pomegranate', ratePerKg: 1.5, minimumCharge: 750 },
  { sourceState: 'Maharashtra', sourceDistrict: 'Pune', destinationState: 'Delhi', destinationDistrict: 'Delhi', destinationMarket: 'Delhi', commodity: 'Pomegranate', ratePerKg: 4, minimumCharge: 2500 },
];

try {
  await connectDB();
  const now = new Date();
  await TransportRate.bulkWrite(demoRoutes.map((route) => ({
    updateOne: {
      filter: { ...route, rateSource: 'DEMO DATA - NOT VERIFIED' },
      update: { $set: { ...route, rateSource: 'DEMO DATA - NOT VERIFIED', isEstimated: true, lastUpdated: now, active: true } },
      upsert: true,
    },
  })), { ordered: false });
  console.info('Inserted or updated demo transport rates. These values are not verified real rates.');
} catch (error) {
  console.error('Demo transport rate seed failed:', error.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
