import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { MarketPrice } from '../models/MarketPrice.js';
import { TransportRate } from '../models/TransportRate.js';
import { SellingCostConfig } from '../models/SellingCostConfig.js';

async function createReport() {
  await connectDB();
  const [totalMarketRecords, commodities, states, grades, varieties, earliest, latest, series, transportRateCount, sellingCostConfigCount, duplicateGroups] = await Promise.all([
    MarketPrice.countDocuments({}),
    MarketPrice.distinct('commodity'), MarketPrice.distinct('state'), MarketPrice.distinct('grade'), MarketPrice.distinct('variety'),
    MarketPrice.findOne({}).sort({ arrivalDate: 1 }).select({ arrivalDate: 1 }).lean(),
    MarketPrice.findOne({}).sort({ arrivalDate: -1 }).select({ arrivalDate: 1 }).lean(),
    MarketPrice.aggregate([
      { $group: { _id: { state: '$state', district: '$district', market: '$market', commodity: '$commodity', variety: '$variety', grade: '$grade' }, reportDates: { $addToSet: '$arrivalDate' } } },
      { $project: { state: '$_id.state', district: '$_id.district', market: '$_id.market', commodity: '$_id.commodity', variety: '$_id.variety', grade: '$_id.grade', distinctReportDateCount: { $size: '$reportDates' } } },
      { $sort: { state: 1, district: 1, market: 1, commodity: 1, variety: 1, grade: 1 } },
    ]),
    TransportRate.countDocuments({}), SellingCostConfig.countDocuments({}),
    MarketPrice.aggregate([
      { $group: { _id: { state: '$state', district: '$district', market: '$market', commodity: '$commodity', variety: '$variety', grade: '$grade', arrivalDate: '$arrivalDate' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $group: { _id: null, duplicateRecords: { $sum: { $subtract: ['$count', 1] } } } },
    ]),
  ]);
  const configuredMinimum = Number(process.env.FORECAST_MIN_OBSERVATIONS ?? process.env.FORECAST_WINDOW_SIZE ?? 7);
  const minimumObservations = Number.isInteger(configuredMinimum) && configuredMinimum > 0 ? configuredMinimum : 7;
  return {
    totalMarketRecords,
    availableCommodities: commodities.sort(), availableStates: states.sort(), availableGrades: grades.sort(), availableVarieties: varieties.sort(),
    earliestReportDate: earliest?.arrivalDate ?? null, latestReportDate: latest?.arrivalDate ?? null,
    historicalDatesPerSeries: series,
    forecastMinimumObservations: minimumObservations,
    forecastSeriesMeetingRequirements: series.filter((item) => item.distinctReportDateCount >= minimumObservations).length,
    marketsMeetingForecastRequirements: new Set(series.filter((item) => item.distinctReportDateCount >= minimumObservations)
      .map((item) => `${item.state}|${item.district}|${item.market}`)).size,
    transportationRateCount: transportRateCount,
    sellingCostConfigurationCount: sellingCostConfigCount,
    duplicateRecordCount: duplicateGroups[0]?.duplicateRecords ?? 0,
  };
}

try {
  console.info(JSON.stringify(await createReport(), null, 2));
} catch (error) {
  console.error('Database readiness report failed');
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
