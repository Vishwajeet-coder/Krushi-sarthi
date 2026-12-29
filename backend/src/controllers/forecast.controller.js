import { ApiResponse } from '../utils/ApiResponse.js';
import { estimateMarketPrice } from '../services/forecast.service.js';

export async function getMarketPriceForecast(req, res, next) {
  try {
    const result = await estimateMarketPrice(req.query);
    const message = result.dataAvailabilityStatus === 'NO_HISTORICAL_DATA'
      ? 'No valid historical price observations were found for this market series'
      : result.dataAvailabilityStatus === 'INSUFFICIENT_HISTORY'
        ? 'Historical data is insufficient for the configured forecasting window'
        : 'Historical price estimate retrieved successfully';
    res.status(200).json(new ApiResponse(200, message, result));
  } catch (error) { next(error); }
}
