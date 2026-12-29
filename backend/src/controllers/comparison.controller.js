import { ApiResponse } from '../utils/ApiResponse.js';
import { compareSellingOptions } from '../services/comparison.service.js';

export async function compareMarkets(req, res, next) {
  try {
    const result = await compareSellingOptions(req.body);
    const message = result.eligibleMarketCount === 0
      ? 'No eligible fresh APMC markets were found for this crop and area'
      : result.marketsEvaluated === 0
        ? 'No markets had enough matching price and cost data for comparison'
        : 'Local and APMC selling options compared successfully';
    res.status(200).json(new ApiResponse(200, message, result));
  } catch (error) { next(error); }
}
