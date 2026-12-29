import { Router } from 'express';
import { getEligibleMarkets, getMarketStates, getMarketDistricts, getMarketCrops, getMarketGrades, getMarketVarieties } from '../controllers/marketDiscovery.controller.js';

const router = Router();
router.get('/eligible', getEligibleMarkets);
router.get('/states', getMarketStates);
router.get('/districts', getMarketDistricts);
router.get('/crops', getMarketCrops);
router.get('/grades', getMarketGrades);
router.get('/varieties', getMarketVarieties);

export default router;
