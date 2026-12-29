import cron from 'node-cron';
import { synchronizeMarketData } from '../services/marketSync.service.js';

export function startMarketSyncJob({ env = process.env, sync = synchronizeMarketData, scheduler = cron } = {}) {
  if (env.MARKET_SYNC_ENABLED === 'false') {
    console.info('Market synchronization cron is disabled');
    return null;
  }
  const expression = env.MARKET_SYNC_CRON ?? '0 2 * * *';
  if (!scheduler.validate(expression)) throw new Error('MARKET_SYNC_CRON must be a valid cron expression');
  const task = scheduler.schedule(expression, async () => {
    try {
      const result = await sync();
      console.info('Scheduled market synchronization completed', result);
    } catch (error) {
      console.error('Scheduled market synchronization failed:', error.message);
    }
  }, { timezone: 'Asia/Kolkata', noOverlap: true });
  console.info(`Market synchronization scheduled (${expression}, Asia/Kolkata)`);
  return task;
}
