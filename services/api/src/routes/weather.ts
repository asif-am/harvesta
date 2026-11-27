import { Router } from 'express';
import { weatherController } from '../controllers/weatherController.js';
import { wrapAsync } from '../utils/wrapAsync.js';

export { fetchOpenMeteoWeather } from '../services/weatherService.js';

const router = Router();

router.get('/', wrapAsync(weatherController.getForecast));
router.post('/spray-window', wrapAsync(weatherController.evaluateSprayPost));
router.get('/spray-window', wrapAsync(weatherController.evaluateSprayGet));

export default router;
