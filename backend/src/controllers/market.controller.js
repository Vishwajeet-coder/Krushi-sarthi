import { ApiResponse } from '../utils/ApiResponse.js';
import { getMarketPrices } from '../services/market.service.js';

export async function listMarketPrices(req, res, next) {
  try {
    const result = await getMarketPrices(req.query);
    res.status(200).json(new ApiResponse(200, 'Market prices retrieved successfully', result));
  } catch (error) {
    next(error);
  }
}
