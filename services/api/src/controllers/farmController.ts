import type { Request, Response } from 'express';
import { createFarmSchema } from '@farm-ai/validation';
import { farmRepository } from '../repositories/farmRepository.js';
import { ExpressError } from '../utils/ExpressError.js';

function resolveOwner(req: Request): string {
  if (req.auth?.userId) return req.auth.userId;
  // Param fallback for dev/test compatibility; never return undefined or accept 'all'
  const q = req.query.ownerId?.toString();
  if (q && q !== 'all') return q;
  throw new ExpressError(401, 'Authentication required for data access', 'UNAUTHORIZED');
}

export const farmController = {
  async list(req: Request, res: Response) {
    const ownerId = resolveOwner(req);
    const farms = await farmRepository.listFarms(ownerId);
    res.json({ farms });
  },

  async getById(req: Request, res: Response) {
    const ownerId = resolveOwner(req);
    const farm = await farmRepository.getFarmById(String(req.params.id), ownerId);
    if (!farm) throw new ExpressError(404, 'Farm not found', 'NOT_FOUND');
    if (ownerId && farm.ownerId && farm.ownerId !== ownerId) {
      throw new ExpressError(403, 'Forbidden: Access denied to this farm', 'FORBIDDEN');
    }
    res.json(farm);
  },

  async create(req: Request, res: Response) {
    const data = createFarmSchema.parse(req.body);
    const ownerId = req.auth?.userId ?? (process.env.AUTH_REQUIRED === 'true' || process.env.NODE_ENV === 'production'
      ? resolveOwner(req)
      : (data.ownerId && data.ownerId !== 'all' ? data.ownerId : 'farmer-primary'));
    const result = await farmRepository.createFarmWithProvisioning({ ...data, ownerId });

    res.status(201).json({
      ...result.farm,
      farm: result.farm,
      defaultField: result.defaultField,
      defaultCrop: result.defaultCrop,
    });
  },

  async remove(req: Request, res: Response) {
    const ownerId = resolveOwner(req);
    const removed = await farmRepository.deleteFarm(String(req.params.id), ownerId);
    if (!removed) throw new ExpressError(404, 'Farm not found or access denied', 'NOT_FOUND');
    res.status(204).send();
  },
};
