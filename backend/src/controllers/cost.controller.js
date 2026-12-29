import { ApiResponse } from '../utils/ApiResponse.js';
import { estimateSellingCosts } from '../services/costEstimate.service.js';

export async function estimateCosts(req, res, next) {
  try {
    const result = await estimateSellingCosts(req.body);
    const message = result.directApmc.status === 'MISSING_TRANSPORT_COST'
      ? 'Local agent income calculated; direct APMC estimate needs a transport cost'
      : 'Selling cost estimate calculated successfully';
    res.status(200).json(new ApiResponse(200, message, result));
  } catch (error) { next(error); }
}
