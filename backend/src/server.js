import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';
import { startMarketSyncJob } from './jobs/marketSync.cron.js';

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();
    startMarketSyncJob();
    app.listen(port, () => {
      console.info(`Krushi Sarthi API listening on port ${port}`);
    });
  } catch {
    console.error('Server startup failed');
    process.exitCode = 1;
  }
}

startServer();
