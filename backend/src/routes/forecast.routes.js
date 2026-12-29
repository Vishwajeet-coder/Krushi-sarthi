import { Router } from 'express';
import { getMarketPriceForecast } from '../controllers/forecast.controller.js';

const router = Router();
router.get('/', getMarketPriceForecast);

export default router;
