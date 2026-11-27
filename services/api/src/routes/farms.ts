import { Router } from 'express';
import { createFarmSchema } from '@farm-ai/validation';
import { farmController } from '../controllers/farmController.js';
import { wrapAsync } from '../utils/wrapAsync.js';

const router = Router();

// Re-export for backwards compatibility
export const farmSchema = createFarmSchema;

router.get('/', wrapAsync(farmController.list));
router.get('/:id', wrapAsync(farmController.getById));
router.post('/', wrapAsync(farmController.create));
router.delete('/:id', wrapAsync(farmController.remove));

export default router;
