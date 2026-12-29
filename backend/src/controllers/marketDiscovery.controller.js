import { ApiResponse } from '../utils/ApiResponse.js';
import { findEligibleMarkets, listMarketOptions } from '../services/marketDiscovery.service.js';

export async function getEligibleMarkets(req, res, next) {
  try {
    const result = await findEligibleMarkets(req.query);
    const message = result.markets.length ? 'Eligible markets retrieved successfully' : 'No eligible markets found for the selected crop and area';
    res.status(200).json(new ApiResponse(200, message, result));
  } catch (error) { next(error); }
}

async function getOptions(kind, req, res, next) {
  try {
    const values = await listMarketOptions(kind, req.query);
    const label = kind;
    res.status(200).json(new ApiResponse(200, values.length ? `${label} retrieved successfully` : `No ${label} found`, { [kind]: values, count: values.length }));
  } catch (error) { next(error); }
}

export const getMarketStates = (req, res, next) => getOptions('states', req, res, next);
export const getMarketDistricts = (req, res, next) => getOptions('districts', req, res, next);
export const getMarketCrops = (req, res, next) => getOptions('crops', req, res, next);
export const getMarketGrades = (req, res, next) => getOptions('grades', req, res, next);
export const getMarketVarieties = (req, res, next) => getOptions('varieties', req, res, next);
