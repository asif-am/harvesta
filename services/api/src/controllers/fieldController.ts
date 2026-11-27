import type { Request, Response } from 'express';
import { createFieldSchema, updateFieldSchema } from '@farm-ai/validation';
import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';
import { ExpressError } from '../utils/ExpressError.js';
import { tryDb } from '../utils/dbFallback.js';

const FIELD_RETURNING = `
  id, farm_id AS "farmId", name, area_acres AS "areaAcres",
  soil_type AS "soilType", irrigation_type AS "irrigationType",
  latitude, longitude, polygon, perimeter_meters AS "perimeterMeters",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

export const fieldController = {
  async list(req: Request, res: Response) {
    const farmId = req.query.farmId?.toString();
    const ownerId = req.auth?.userId ?? null;

    const values: unknown[] = [];
    let sql = `SELECT fields.id, fields.farm_id AS "farmId", fields.name, fields.area_acres AS "areaAcres",
                      fields.soil_type AS "soilType", fields.irrigation_type AS "irrigationType",
                      fields.latitude, fields.longitude, fields.polygon,
                      fields.perimeter_meters AS "perimeterMeters",
                      fields.created_at AS "createdAt", fields.updated_at AS "updatedAt"
               FROM fields JOIN farms ON farms.id = fields.farm_id WHERE 1=1`;
    if (farmId) { values.push(farmId); sql += ` AND fields.farm_id = $${values.length}`; }
    if (ownerId) { values.push(ownerId); sql += ` AND farms.owner_id = $${values.length}`; }
    sql += ` ORDER BY fields.created_at`;

    const dbFields = await tryDb('Fields GET', () => query(sql, values));
    if (dbFields !== null) return res.json({ fields: dbFields });

    res.json({ fields: fallbackStore.fields.list(farmId, ownerId || undefined) });
  },

  async create(req: Request, res: Response) {
    const data = createFieldSchema.parse(req.body);
    const areaAcres = data.areaAcres ?? 1.0;
    const ownerId = req.auth?.userId;

    const dbOwned = ownerId
      ? await tryDb('Fields POST ownership', () =>
          query(`SELECT id FROM farms WHERE id = $1 AND owner_id = $2 LIMIT 1`, [data.farmId, ownerId]),
        )
      : null;

    if (dbOwned !== null) {
      if (!dbOwned.length) throw new ExpressError(404, 'Farm not found or access denied', 'NOT_FOUND');
    } else if (ownerId && !fallbackStore.farms.get(data.farmId, ownerId)) {
      throw new ExpressError(404, 'Farm not found or access denied', 'NOT_FOUND');
    }

    const dbCreated = await tryDb('Fields POST', () =>
      query(
        `INSERT INTO fields (farm_id, name, area_acres, soil_type, irrigation_type, latitude, longitude, polygon, perimeter_meters)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING ${FIELD_RETURNING}`,
        [
          data.farmId,
          data.name,
          areaAcres,
          data.soilType ?? null,
          data.irrigationType ?? null,
          data.latitude ?? null,
          data.longitude ?? null,
          data.polygon ? JSON.stringify(data.polygon) : null,
          data.perimeterMeters ?? null,
        ],
      ),
    );
    if (dbCreated?.length) return res.status(201).json(dbCreated[0]);

    const created = fallbackStore.fields.create({
      farmId: data.farmId,
      name: data.name,
      areaAcres,
      soilType: data.soilType,
      irrigationType: data.irrigationType,
      latitude: data.latitude,
      longitude: data.longitude,
      polygon: data.polygon,
      perimeterMeters: data.perimeterMeters,
    });
    res.status(201).json(created);
  },

  async remove(req: Request, res: Response) {
    const fieldId = String(req.params.id);
    const ownerId = req.auth?.userId ?? null;

    const deleted = await tryDb('Fields DELETE', () => {
      const values: unknown[] = [fieldId];
      let sql = `DELETE FROM fields WHERE id = $1`;
      if (ownerId) {
        sql += ` AND EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2)`;
        values.push(ownerId);
      }
      return query(`${sql} RETURNING id`, values);
    });

    if (deleted !== null && deleted.length) {
      fallbackStore.fields.remove(fieldId);
      return res.status(204).send();
    }

    if (!fallbackStore.fields.remove(fieldId, ownerId || undefined)) {
      throw new ExpressError(404, 'Field not found or access denied', 'NOT_FOUND');
    }
    res.status(204).send();
  },

  async geojson(req: Request, res: Response) {
    const farmId = req.query.farmId?.toString();
    const ownerId = req.auth?.userId ?? null;

    const values: unknown[] = [];
    let sql = `SELECT fields.id, fields.farm_id AS "farmId", fields.name, fields.area_acres AS "areaAcres",
                      fields.soil_type AS "soilType", fields.irrigation_type AS "irrigationType",
                      fields.latitude, fields.longitude, fields.polygon,
                      fields.perimeter_meters AS "perimeterMeters"
               FROM fields JOIN farms ON farms.id = fields.farm_id WHERE 1=1`;
    if (farmId) { values.push(farmId); sql += ` AND fields.farm_id = $${values.length}`; }
    if (ownerId) { values.push(ownerId); sql += ` AND farms.owner_id = $${values.length}`; }

    const dbFields = await tryDb<any>('Fields GeoJSON', () => query(sql, values));
    const fbFields = fallbackStore.fields.list(farmId, ownerId || undefined);
    const dbIds = new Set((dbFields ?? []).map((f: any) => f.id));
    const fields = [...(dbFields ?? []), ...fbFields.filter((f) => !dbIds.has(f.id))];

    const features = fields.map((f: any) => ({
      type: 'Feature',
      geometry: Array.isArray(f.polygon) && f.polygon.length >= 3
        ? { type: 'Polygon', coordinates: [f.polygon.map(([lat, lon]: [number, number]) => [lon, lat])] }
        : { type: 'Point', coordinates: [f.longitude || 0, f.latitude || 0] },
      properties: {
        id: f.id, farmId: f.farmId, name: f.name, areaAcres: f.areaAcres,
        soilType: f.soilType, irrigationType: f.irrigationType, perimeterMeters: f.perimeterMeters,
      },
    }));
    res.json({ type: 'FeatureCollection', features });
  },

  async update(req: Request, res: Response) {
    const fieldId = String(req.params.id);
    const ownerId = req.auth?.userId ?? null;
    const data = updateFieldSchema.parse(req.body);

    const existing = await tryDb('Fields PATCH lookup', () =>
      query<{ id: string }>(
        `SELECT f.id FROM fields f WHERE f.id = $1
         AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = f.farm_id AND farms.owner_id = $2))`,
        [fieldId, ownerId],
      ),
    );

    if (existing?.length) {

      const updates: string[] = [];
      const values: unknown[] = [];
      const colMap: Record<string, string> = {
        name: 'name',
        areaAcres: 'area_acres',
        soilType: 'soil_type',
        irrigationType: 'irrigation_type',
        latitude: 'latitude',
        longitude: 'longitude',
        perimeterMeters: 'perimeter_meters',
      };
      for (const [k, col] of Object.entries(colMap)) {
        const val = (data as Record<string, unknown>)[k];
        if (val !== undefined) {
          values.push(val);
          updates.push(`${col} = $${values.length}`);
        }
      }
      if (data.polygon !== undefined) {
        values.push(JSON.stringify(data.polygon));
        updates.push(`polygon = $${values.length}::jsonb`);
      }

      if (!updates.length) throw new ExpressError(400, 'No fields to update', 'BAD_REQUEST');
      updates.push(`updated_at = NOW()`);
      values.push(fieldId);

      const updatedRows = await query(
        `UPDATE fields SET ${updates.join(', ')} WHERE id = $${values.length} RETURNING ${FIELD_RETURNING}`,
        values,
      );
      return res.json(updatedRows[0]);
    }

    const updated = fallbackStore.fields.update(fieldId, data as any, ownerId || undefined);
    if (!updated) throw new ExpressError(404, 'Field not found or access denied', 'NOT_FOUND');
    res.json(updated);
  },
};
