import { Router } from 'express';
import { getEligibleMarkets, getMarketStates, getMarketDistricts, getMarketCrops } from '../controllers/marketDiscovery.controller.js';

const router = Router();
router.get('/eligible', getEligibleMarkets);
router.get('/states', getMarketStates);
router.get('/districts', getMarketDistricts);
router.get('/crops', getMarketCrops);

export default router;
