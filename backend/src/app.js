import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/healthRoutes.js';
import marketRoutes from './routes/market.routes.js';
import marketDiscoveryRoutes from './routes/marketDiscovery.routes.js';
import costRoutes from './routes/cost.routes.js';
import forecastRoutes from './routes/forecast.routes.js';
import comparisonRoutes from './routes/comparison.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT ?? '100kb' }));
app.use('/health', healthRoutes);
app.use('/api/v1/market', marketRoutes);
app.use('/api/v1/markets', marketDiscoveryRoutes);
app.use('/api/v1/costs', costRoutes);
app.use('/api/v1/forecast', forecastRoutes);
app.use('/api/v1/compare', comparisonRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
