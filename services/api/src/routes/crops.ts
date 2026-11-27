import { Router } from 'express';
import { cropController } from '../controllers/cropController.js';
import { wrapAsync } from '../utils/wrapAsync.js';

const router = Router();

router.get('/', wrapAsync(cropController.list));
router.get('/:id', wrapAsync(cropController.getById));
router.post('/', wrapAsync(cropController.create));
router.patch('/:id', wrapAsync(cropController.update));
router.delete('/:id', wrapAsync(cropController.remove));

export default router;
