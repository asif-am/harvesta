import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  fetchMandiRates,
  getMarketLocations,
  getMarketVariationFactors,
  getMarketSummary,
  ingestAgmarknetWebhook,
  enrichWithMspAndAnomaly,
  GOI_MSP_BENCHMARKS,
  type MandiRate,
} from '../services/marketService.js';
import { ExpressError } from '../utils/ExpressError.js';
import { timingSafeSecretMatch } from '../middleware/auth.js';

const webhookRateSchema = z.object({
  commodity: z.string().min(1),
  modalPricePerQtl: z.number().finite().nonnegative(),
  mandi: z.string().min(1),
  state: z.string().min(1),
}).passthrough();

export const marketController = {
  locations(_req: Request, res: Response) {
    res.json({ ok: true, locations: getMarketLocations() });
  },

  variationFactors(_req: Request, res: Response) {
    res.json({ ok: true, factors: getMarketVariationFactors() });
  },

  msp(_req: Request, res: Response) {
    res.json({ ok: true, benchmarks: GOI_MSP_BENCHMARKS });
  },

  summary(_req: Request, res: Response) {
    res.json({ ok: true, summary: getMarketSummary() });
  },

  webhook(req: Request, res: Response) {
    const webhookSecret = process.env.MARKET_WEBHOOK_SECRET?.trim();
    const isProd = process.env.NODE_ENV === 'production';
    if (webhookSecret || isProd) {
      const provided = req.header('x-webhook-secret')?.trim();
      if (!timingSafeSecretMatch(provided, webhookSecret)) {
        throw new ExpressError(401, 'Invalid or missing webhook secret', 'UNAUTHORIZED');
      }
    }

    const body = req.body;
    const rawRates = Array.isArray(body) ? body : Array.isArray(body?.rates) ? body.rates : [body];
    const parsed = z.array(webhookRateSchema).min(1).safeParse(rawRates);
    if (!parsed.success) {
      throw new ExpressError(400, 'Invalid webhook payload', 'VALIDATION_ERROR', parsed.error.issues);
    }

    const result = ingestAgmarknetWebhook(parsed.data as Partial<MandiRate>[]);
    res.json({
      ok: true,
      ...result,
      ingestedCount: (result as any).ingestedCount ?? (result as any).upsertedCount,
    });
  },

  async list(req: Request, res: Response) {
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const district = typeof req.query.district === 'string' ? req.query.district : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;

    const rawRates = await fetchMandiRates({ state, district, category, query });
    const rates = rawRates.map(enrichWithMspAndAnomaly);

    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      location: { state: state || 'All India', district: district || 'Central APMC' },
      count: rates.length,
      rates,
    });
  },
};
