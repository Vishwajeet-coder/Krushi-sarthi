import { Router } from 'express';
import { listMarketPrices } from '../controllers/market.controller.js';

const router = Router();
router.get('/prices', listMarketPrices);

export default router;
