import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';

const router = Router();
function owner(req: any): string | undefined {
  if (req.auth?.userId) return req.auth.userId;
  return req.query.ownerId?.toString() || 'farmer-primary';
}

const farmSchema = z.object({
  name: z.string().min(1).max(120),
  ownerId: z.string().min(1).max(120).optional(),
  village: z.string().max(120).optional(),
  district: z.string().max(120).optional(),
  state: z.string().max(120).optional(),
  country: z.string().max(80).default('India'),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  totalAreaAcres: z.number().positive().optional(),
  soilType: z.string().max(120).optional(),
  irrigationType: z.string().max(120).optional(),
  primaryCrop: z.string().max(120).optional(),
  cropVariety: z.string().max(120).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const ownerId = req.auth?.userId || req.query.ownerId?.toString();

    try {
      const farms = ownerId && ownerId !== 'all'
        ? await query(
            `SELECT
               id,
               name,
               owner_id AS "ownerId",
               village,
               district,
               state,
               country,
               latitude,
               longitude,
               total_area_acres AS "totalAreaAcres",
               created_at AS "createdAt",
               updated_at AS "updatedAt"
             FROM farms
             WHERE owner_id = $1
             ORDER BY created_at DESC`,
            [ownerId]
          )
        : await query(
            `SELECT
               id,
               name,
               owner_id AS "ownerId",
               village,
               district,
               state,
               country,
               latitude,
               longitude,
               total_area_acres AS "totalAreaAcres",
               created_at AS "createdAt",
               updated_at AS "updatedAt"
             FROM farms
             ORDER BY created_at DESC`
          );

      if (farms.length > 0) {
        return res.json({ farms });
      }
    } catch (dbErr) {
      console.warn('[Farms GET] DB query failed, using local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const farms = fallbackStore.farms.list(ownerId);
    res.json({ farms });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const ownerId = owner(req);
    try {
      const farms = ownerId
        ? await query(
            `SELECT
               id,
               name,
               owner_id AS "ownerId",
               village,
               district,
               state,
               country,
               latitude,
               longitude,
               total_area_acres AS "totalAreaAcres",
               created_at AS "createdAt",
               updated_at AS "updatedAt"
             FROM farms
             WHERE id = $1 AND owner_id = $2`,
            [req.params.id, ownerId]
          )
        : await query(
            `SELECT
               id,
               name,
               owner_id AS "ownerId",
               village,
               district,
               state,
               country,
               latitude,
               longitude,
               total_area_acres AS "totalAreaAcres",
               created_at AS "createdAt",
               updated_at AS "updatedAt"
             FROM farms
             WHERE id = $1`,
            [req.params.id]
          );

      if (farms.length) {
        return res.json(farms[0]);
      }
    } catch (dbErr) {
      console.warn('[Farms GET/:id] DB query failed, using local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const farm = fallbackStore.farms.get(req.params.id);
    if (!farm) {
      return res.status(404).json({
        error: 'Farm not found',
      });
    }

    res.json(farm);
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = farmSchema.parse(req.body);
    const ownerId = req.auth?.userId ?? data.ownerId ?? 'farmer-primary';

    try {
      const farms = await query(
        `INSERT INTO farms
          (
            name,
            owner_id,
            village,
            district,
            state,
            country,
            latitude,
            longitude,
            total_area_acres
          )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING
           id,
           name,
           owner_id AS "ownerId",
           village,
           district,
           state,
           country,
           latitude,
           longitude,
           total_area_acres AS "totalAreaAcres",
           created_at AS "createdAt",
           updated_at AS "updatedAt"`,
        [
          data.name,
          ownerId,
          data.village,
          data.district,
          data.state,
          data.country,
          data.latitude,
          data.longitude,
          data.totalAreaAcres,
        ]
      );

      if (farms.length) {
        fallbackStore.farms.saveLocal(farms[0] as any);
        return res.status(201).json(farms[0]);
      }
    } catch (dbErr) {
      console.warn('[Farms POST] DB insert failed, saving to local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const created = fallbackStore.farms.create({
      name: data.name,
      ownerId,
      village: data.village,
      district: data.district,
      state: data.state,
      country: data.country,
      latitude: data.latitude,
      longitude: data.longitude,
      totalAreaAcres: data.totalAreaAcres,
    });

    // Unified Farm Pattern: Automatically provision Primary Field (Main Parcel)
    const defaultField = fallbackStore.fields.create({
      farmId: created.id,
      name: data.name ? `${data.name} — मुख्य खेत (Main Parcel)` : 'Main Parcel',
      areaAcres: data.totalAreaAcres || 1.0,
      soilType: (data as any).soilType || 'Loam / Alluvial (दोमट मिट्टी)',
      irrigationType: (data as any).irrigationType || 'Tube Well / Canal (नलकूप / नहर)',
      latitude: data.latitude,
      longitude: data.longitude,
    });

    // If a primary crop was indicated, auto-seed it into the primary field
    let defaultCrop;
    if ((data as any).primaryCrop) {
      defaultCrop = fallbackStore.crops.create({
        fieldId: defaultField.id,
        farmId: created.id,
        name: (data as any).primaryCrop,
        variety: (data as any).cropVariety || 'Certified HYV',
        stage: 'Vegetative / Tillering',
        plantingDate: new Date().toISOString().slice(0, 10),
        status: 'Healthy',
      });
    }

    res.status(201).json({
      ...created,
      defaultField,
      defaultCrop,
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ownerId = req.auth?.userId || req.query.ownerId?.toString();
    try {
      const farms = ownerId && ownerId !== 'farmer-primary'
        ? await query(
            `DELETE FROM farms WHERE id = $1 AND (owner_id = $2 OR owner_id IS NULL) RETURNING id`,
            [req.params.id, ownerId]
          )
        : await query(
            `DELETE FROM farms WHERE id = $1 RETURNING id`,
            [req.params.id]
          );

      if (farms.length) {
        fallbackStore.farms.remove(req.params.id);
        return res.status(204).send();
      }
    } catch (dbErr) {
      console.warn('[Farms DELETE] DB delete failed, removing from local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const removed = fallbackStore.farms.remove(req.params.id);
    if (!removed) {
      return res.status(404).json({
        error: 'Farm not found',
      });
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

export default router;
