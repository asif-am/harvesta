import type { Request, Response } from 'express';
import { createCropSchema, updateCropSchema } from '@farm-ai/validation';
import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';
import { ExpressError } from '../utils/ExpressError.js';
import { tryDb } from '../utils/dbFallback.js';

const CROP_SELECT = `
  SELECT c.id, c.farm_id AS "farmId", c.field_id AS "fieldId", c.name, c.variety, c.season, c.stage,
         c.planting_date AS "plantingDate", c.expected_harvest_date AS "expectedHarvestDate",
         c.status, c.created_at AS "createdAt", c.updated_at AS "updatedAt", f.name AS "fieldName"
  FROM crops c
  LEFT JOIN fields f ON f.id = c.field_id
  LEFT JOIN farms farm_owner ON farm_owner.id = c.farm_id
`;

function resolveOrCreateParcel(farmId: string): string {
  const existing = fallbackStore.fields.list(farmId);
  if (existing.length > 0) return existing[0].id;
  return fallbackStore.fields.create({ farmId, name: 'Main Parcel', areaAcres: 1.0 }).id;
}

export const cropController = {
  async list(req: Request, res: Response) {
    const fieldId = req.query.fieldId?.toString();
    const farmId = req.query.farmId?.toString();
    const ownerId = req.auth?.userId;

    const values: unknown[] = [];
    const where: string[] = [];
    if (fieldId) { values.push(fieldId); where.push(`c.field_id = $${values.length}`); }
    if (farmId) { values.push(farmId); where.push(`c.farm_id = $${values.length}`); }
    if (ownerId) { values.push(ownerId); where.push(`farm_owner.owner_id = $${values.length}`); }

    const sql = `${CROP_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.created_at DESC`;
    const dbCrops = await tryDb('Crops GET', () => query(sql, values));
    if (dbCrops !== null) return res.json({ crops: dbCrops });

    res.json({ crops: fallbackStore.crops.list(fieldId, farmId, ownerId) });
  },

  async getById(req: Request, res: Response) {
    const cropId = String(req.params.id);
    const ownerId = req.auth?.userId;

    const dbCrops = await tryDb('Crops GET /:id', () =>
      query(`${CROP_SELECT} WHERE c.id = $1 AND ($2::text IS NULL OR farm_owner.owner_id = $2)`, [cropId, ownerId ?? null]),
    );
    if (dbCrops?.length) return res.json(dbCrops[0]);

    const crop = fallbackStore.crops.get(cropId, ownerId);
    if (!crop) throw new ExpressError(404, 'Crop not found or access denied', 'NOT_FOUND');
    res.json(crop);
  },

  async create(req: Request, res: Response) {
    const data = createCropSchema.parse(req.body);
    let targetFarmId: string | undefined = data.farmId || (req.body.farmId as string);
    let targetFieldId: string | undefined = data.fieldId;

    if (targetFieldId) {
      const fields = await tryDb('Crops POST field lookup', () =>
        query<{ id: string; farmId: string }>(
          `SELECT id, farm_id AS "farmId" FROM fields WHERE id = $1
           AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2))`,
          [targetFieldId, req.auth?.userId ?? null],
        ),
      );
      if (fields?.length) targetFarmId = fields[0].farmId;
      if (!targetFarmId) targetFarmId = fallbackStore.fields.get(targetFieldId)?.farmId;
    }

    if (!targetFarmId) {
      const dbFarms = req.auth?.userId
        ? await tryDb('Crops POST default farm lookup', () =>
            query<{ id: string }>(`SELECT id FROM farms WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 1`, [req.auth!.userId]),
          )
        : null;
      targetFarmId = dbFarms?.[0]?.id ?? fallbackStore.farms.list(req.auth?.userId)[0]?.id;
    }

    if (req.auth?.userId && targetFarmId) {
      const dbOwned = await tryDb('Crops POST farm ownership', () =>
        query<{ id: string }>(`SELECT id FROM farms WHERE id = $1 AND owner_id = $2 LIMIT 1`, [targetFarmId, req.auth!.userId]),
      );
      if (dbOwned !== null) {
        if (!dbOwned.length) throw new ExpressError(404, 'Target farm not found or access denied', 'NOT_FOUND');
      } else if (!fallbackStore.farms.get(targetFarmId, req.auth.userId)) {
        throw new ExpressError(404, 'Target farm not found or access denied', 'NOT_FOUND');
      }
    }

    if (targetFarmId && !targetFieldId) {
      const dbFields = await tryDb('Crops POST field auto-lookup', () =>
        query<{ id: string }>(`SELECT id FROM fields WHERE farm_id = $1 ORDER BY created_at ASC LIMIT 1`, [targetFarmId]),
      );
      if (dbFields !== null) {
        if (dbFields.length) {
          targetFieldId = dbFields[0].id;
        } else {
          const createdField = await tryDb('Crops POST parcel create', () =>
            query<{ id: string }>(
              `INSERT INTO fields (farm_id, name, area_acres) VALUES ($1, 'Main Parcel', 1.0) RETURNING id`,
              [targetFarmId],
            ),
          );
          targetFieldId = createdField?.[0]?.id;
        }
      }
      if (!targetFieldId) targetFieldId = resolveOrCreateParcel(targetFarmId);
    }

    const inserted = await tryDb('Crops POST', () =>
      query(
        `INSERT INTO crops (farm_id, field_id, name, variety, season, stage, planting_date, expected_harvest_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, farm_id AS "farmId", field_id AS "fieldId", name, variety, season, stage,
                   planting_date AS "plantingDate", expected_harvest_date AS "expectedHarvestDate",
                   status, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [targetFarmId, targetFieldId, data.name, data.variety ?? null, data.season ?? 'other', data.stage ?? 'planned',
         data.plantingDate ?? null, data.expectedHarvestDate ?? null, data.status ?? 'growing'],
      ),
    );
    if (inserted?.length) return res.status(201).json(inserted[0]);

    const created = fallbackStore.crops.create({
      farmId: targetFarmId,
      fieldId: targetFieldId || '',
      name: data.name,
      variety: data.variety,
      season: data.season,
      stage: data.stage,
      plantingDate: data.plantingDate,
      expectedHarvestDate: data.expectedHarvestDate,
      status: data.status,
    });
    res.status(201).json(created);
  },

  async update(req: Request, res: Response) {
    const cropId = String(req.params.id);
    const ownerId = req.auth?.userId;
    const data = updateCropSchema.parse(req.body);

    const existing = await tryDb('Crops PATCH lookup', () =>
      query<{ id: string; farmId: string; fieldId: string }>(
        `SELECT id, farm_id AS "farmId", field_id AS "fieldId" FROM crops c WHERE c.id = $1
         AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = c.farm_id AND farms.owner_id = $2))`,
        [cropId, ownerId ?? null],
      ),
    );

    if (existing?.length) {

      const updates: string[] = [];
      const values: unknown[] = [];

      if (data.fieldId !== undefined) {
        const fields = await query<{ id: string; farmId: string }>(
          `SELECT id, farm_id AS "farmId" FROM fields WHERE id = $1
           AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2))`,
          [data.fieldId, ownerId ?? null],
        );
        if (!fields.length) throw new ExpressError(404, 'Field not found', 'NOT_FOUND');
        if (!fields[0].farmId) throw new ExpressError(422, 'Field is not associated with a farm', 'UNPROCESSABLE_ENTITY');

        values.push(data.fieldId);
        updates.push(`field_id = $${values.length}`);
        values.push(fields[0].farmId);
        updates.push(`farm_id = $${values.length}`);
      }

      const fieldsMap: Record<string, string> = {
        name: 'name', variety: 'variety', season: 'season', stage: 'stage',
        plantingDate: 'planting_date', expectedHarvestDate: 'expected_harvest_date', status: 'status',
      };
      for (const [key, column] of Object.entries(fieldsMap)) {
        const value = (data as Record<string, unknown>)[key];
        if (value !== undefined) {
          values.push(value);
          updates.push(`${column} = $${values.length}`);
        }
      }

      if (!updates.length) throw new ExpressError(400, 'No fields to update', 'BAD_REQUEST');
      updates.push(`updated_at = NOW()`);
      values.push(cropId);

      const updated = await query(
        `UPDATE crops SET ${updates.join(', ')} WHERE id = $${values.length}
         RETURNING id, farm_id AS "farmId", field_id AS "fieldId", name, variety, season, stage,
                   planting_date AS "plantingDate", expected_harvest_date AS "expectedHarvestDate",
                   status, created_at AS "createdAt", updated_at AS "updatedAt"`,
        values,
      );
      return res.json(updated[0]);
    }

    const fbUpdated = fallbackStore.crops.update(cropId, data as any, ownerId);
    if (!fbUpdated) throw new ExpressError(404, 'Crop not found', 'NOT_FOUND');
    res.json(fbUpdated);
  },

  async remove(req: Request, res: Response) {
    const cropId = String(req.params.id);
    const ownerId = req.auth?.userId;

    const deleted = await tryDb('Crops DELETE', () =>
      query(
        `DELETE FROM crops c WHERE c.id = $1
         AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms f WHERE f.id = c.farm_id AND f.owner_id = $2))
         RETURNING id`,
        [cropId, ownerId ?? null],
      ),
    );
    if (deleted?.length) {
      fallbackStore.crops.remove(cropId, ownerId);
      return res.status(204).send();
    }

    if (!fallbackStore.crops.remove(cropId, ownerId)) {
      throw new ExpressError(404, 'Crop not found or access denied', 'NOT_FOUND');
    }
    res.status(204).send();
  },
};
