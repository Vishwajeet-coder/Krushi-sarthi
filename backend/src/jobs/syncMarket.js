import 'dotenv/config';
import { connectDB } from '../config/db.js';
import { synchronizeMarketData } from '../services/marketSync.service.js';
import mongoose from 'mongoose';

try {
  await connectDB();
  const result = await synchronizeMarketData();
  console.info('Manual market synchronization completed', result);
} catch (error) {
  console.error('Manual market synchronization failed:', error.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
