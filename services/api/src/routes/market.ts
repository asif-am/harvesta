import { Router, type Request, type Response, type NextFunction } from 'express';
import {
  fetchMandiRates,
  getMarketLocations,
  getMarketVariationFactors,
  getMarketSummary,
  ingestAgmarknetWebhook,
  enrichWithMspAndAnomaly,
  GOI_MSP_BENCHMARKS,
} from '../services/marketService.js';

const router = Router();

router.get('/locations', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    locations: getMarketLocations(),
  });
});

router.get('/variation-factors', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    factors: getMarketVariationFactors(),
  });
});

router.get('/msp', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    benchmarks: GOI_MSP_BENCHMARKS,
  });
});

router.get('/summary', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    summary: getMarketSummary(),
  });
});

router.post('/webhook', (req: Request, res: Response) => {
  const body = req.body || {};
  const rates = Array.isArray(body) ? body : Array.isArray(body.rates) ? body.rates : [body];
  const result = ingestAgmarknetWebhook(rates);
  res.json({
    ok: true,
    ...result,
    ingestedCount: (result as any).ingestedCount ?? (result as any).upsertedCount,
  });
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const district = typeof req.query.district === 'string' ? req.query.district : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;

    const rawRates = await fetchMandiRates({ state, district, category, query });
    const rates = rawRates.map(enrichWithMspAndAnomaly);
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      location: {
        state: state || 'All India',
        district: district || 'Central APMC',
      },
      count: rates.length,
      rates,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
