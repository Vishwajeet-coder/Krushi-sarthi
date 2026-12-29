import { Router } from 'express';
import { estimateCosts } from '../controllers/cost.controller.js';

const router = Router();
router.post('/estimate', estimateCosts);

export default router;
