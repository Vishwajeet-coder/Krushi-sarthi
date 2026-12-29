import { Router } from 'express';
import { compareMarkets } from '../controllers/comparison.controller.js';

const router = Router();
router.post('/', compareMarkets);

export default router;
