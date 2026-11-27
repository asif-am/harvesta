import { Router } from 'express';
import { fieldController } from '../controllers/fieldController.js';
import { wrapAsync } from '../utils/wrapAsync.js';

const router = Router();

router.get('/', wrapAsync(fieldController.list));
router.post('/', wrapAsync(fieldController.create));
router.get('/geojson', fieldController.geojson);
router.patch('/:id', fieldController.update);
router.delete('/:id', wrapAsync(fieldController.remove));

export default router;
