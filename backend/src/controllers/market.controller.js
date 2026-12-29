import { ApiResponse } from '../utils/ApiResponse.js';
import { getStoredMarketPrices } from '../services/marketSync.service.js';

export async function listMarketPrices(req, res, next) {
  try {
    const result = await getStoredMarketPrices(req.query);
    res.status(200).json(new ApiResponse(200, 'Market prices retrieved successfully', result));
  } catch (error) {
    next(error);
  }
}
