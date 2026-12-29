import 'dotenv/config';
import { connectDB } from '../config/db.js';
import { synchronizeMarketData } from '../services/marketSync.service.js';
import mongoose from 'mongoose';

try {
  await connectDB();
  const result = await synchronizeMarketData();
  console.info('Manual market synchronization summary', result);
  if (result.syncStatus === 'FAILED') process.exitCode = 1;
} catch {
  console.error('Manual market synchronization failed');
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
