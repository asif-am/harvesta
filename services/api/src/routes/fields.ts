import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';

const router = Router();

const fieldSchema = z.object({
  farmId: z.string().uuid(),
  name: z.string().min(1).max(120),
  areaAcres: z.number().positive(),
  soilType: z.string().max(100).optional(),
  irrigationType: z.string().max(100).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  polygon: z.array(z.tuple([z.number(), z.number()])).optional(),
  perimeterMeters: z.number().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const farmId = req.query.farmId?.toString();
    const ownerId = req.auth?.userId ?? null;

    try {
      const values: unknown[] = [];
      let sql = `SELECT
               fields.id,
               fields.farm_id AS "farmId",
               fields.name,
               fields.area_acres AS "areaAcres",
               fields.soil_type AS "soilType",
               fields.irrigation_type AS "irrigationType",
               fields.latitude,
               fields.longitude,
               fields.created_at AS "createdAt",
               fields.updated_at AS "updatedAt"
             FROM fields
             JOIN farms ON farms.id = fields.farm_id
             WHERE 1=1`;
      if (farmId) { values.push(farmId); sql += ` AND fields.farm_id = $${values.length}`; }
      if (ownerId) { values.push(ownerId); sql += ` AND farms.owner_id = $${values.length}`; }
      sql += ` ORDER BY fields.created_at`;
      const fields = await query(sql, values);

      if (fields.length > 0) {
        return res.json({ fields });
      }
    } catch (dbErr) {
      console.warn('[Fields GET] DB error, using local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const fields = fallbackStore.fields.list(farmId);
    res.json({ fields });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = fieldSchema.parse(req.body);

    try {
      const ownedFarm = await query(`SELECT id FROM farms WHERE id = $1 AND owner_id = $2 LIMIT 1`, [data.farmId, req.auth?.userId ?? '']);
      if (req.auth && !ownedFarm.length) return res.status(404).json({ error: 'Farm not found' });

      const fields = await query(
        `INSERT INTO fields
          (
            farm_id,
            name,
            area_acres,
            soil_type,
            irrigation_type,
            latitude,
            longitude
          )
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING
           id,
           farm_id AS "farmId",
           name,
           area_acres AS "areaAcres",
           soil_type AS "soilType",
           irrigation_type AS "irrigationType",
           latitude,
           longitude,
           created_at AS "createdAt",
           updated_at AS "updatedAt"`,
        [
          data.farmId,
          data.name,
          data.areaAcres,
          data.soilType,
          data.irrigationType,
          data.latitude,
          data.longitude,
        ]
      );

      if (fields.length) {
        return res.status(201).json(fields[0]);
      }
    } catch (dbErr) {
      console.warn('[Fields POST] DB insert failed, saving to local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const created = fallbackStore.fields.create({
      farmId: data.farmId,
      name: data.name,
      areaAcres: data.areaAcres,
      soilType: data.soilType,
      irrigationType: data.irrigationType,
      latitude: data.latitude,
      longitude: data.longitude,
      polygon: data.polygon,
      perimeterMeters: data.perimeterMeters,
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ownerId = req.auth?.userId ?? null;

    try {
      let sql = `DELETE FROM fields WHERE id = $1`;
      const values: unknown[] = [req.params.id];

      if (ownerId) {
        sql += ` AND EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2)`;
        values.push(ownerId);
      }
      sql += ` RETURNING id`;

      const fields = await query(sql, values);

      if (fields.length) {
        fallbackStore.fields.remove(req.params.id);
        return res.status(204).send();
      }
    } catch (dbErr) {
      console.warn('[Fields DELETE] DB error, deleting from fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const removed = fallbackStore.fields.remove(req.params.id);
    if (!removed) {
      return res.status(404).json({
        error: 'Field not found',
      });
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.get('/geojson', (req, res) => {
  const farmId = req.query.farmId?.toString();
  const fields = fallbackStore.fields.list(farmId);
  const features = fields.map((f) => ({
    type: 'Feature',
    geometry: f.polygon && f.polygon.length >= 3
      ? {
          type: 'Polygon',
          coordinates: [f.polygon.map(([lat, lon]: [number, number]) => [lon, lat])],
        }
      : {
          type: 'Point',
          coordinates: [f.longitude || 0, f.latitude || 0],
        },
    properties: {
      id: f.id,
      farmId: f.farmId,
      name: f.name,
      areaAcres: f.areaAcres,
      soilType: f.soilType,
      irrigationType: f.irrigationType,
      perimeterMeters: f.perimeterMeters,
    },
  }));

  res.json({
    type: 'FeatureCollection',
    features,
  });
});

router.patch('/:id', async (req, res, next) => {
  try {
    const fieldId = req.params.id;
    const patchSchema = fieldSchema.partial();
    const data = patchSchema.parse(req.body);

    const updated = fallbackStore.fields.update(fieldId, data as any);
    if (!updated) {
      return res.status(404).json({ error: 'Field not found' });
    }
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

export default router;
