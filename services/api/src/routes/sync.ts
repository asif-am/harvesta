import { Router } from 'express';
import { syncController } from '../controllers/syncController.js';
import { wrapAsync } from '../utils/wrapAsync.js';

const router = Router();

router.get('/operations', wrapAsync(syncController.listOperations));

export default router;
