import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';

const router = Router();

const cropSchema = z.object({
  fieldId: z.string().optional(),
  farmId: z.string().optional(),
  name: z.string().min(1).max(120),
  variety: z.string().max(120).optional(),
  season: z
    .enum(['kharif', 'rabi', 'zaid', 'other'])
    .default('other'),
  stage: z.string().min(1).max(80).default('planned'),
  plantingDate: z.string().date().optional(),
  expectedHarvestDate: z.string().date().optional(),
  status: z
    .enum(['planned', 'growing', 'harvested', 'failed', 'completed', 'active'])
    .default('growing'),
});

const updateCropSchema = cropSchema.partial();

const cropSelect = `
  SELECT
    c.id,
    c.farm_id AS "farmId",
    c.field_id AS "fieldId",
    c.name,
    c.variety,
    c.season,
    c.stage,
    c.planting_date AS "plantingDate",
    c.expected_harvest_date AS "expectedHarvestDate",
    c.status,
    c.created_at AS "createdAt",
    c.updated_at AS "updatedAt",
    f.name AS "fieldName"
  FROM crops c
  LEFT JOIN fields f ON f.id = c.field_id
  LEFT JOIN farms farm_owner ON farm_owner.id = c.farm_id
`;

router.get('/', async (req, res, next) => {
  try {
    const fieldId = req.query.fieldId?.toString();
    const farmId = req.query.farmId?.toString();
    const ownerId = req.auth?.userId;

    const values: unknown[] = [];
    const where: string[] = [];
    if (fieldId) { values.push(fieldId); where.push(`c.field_id = $${values.length}`); }
    if (farmId) { values.push(farmId); where.push(`c.farm_id = $${values.length}`); }
    if (ownerId) { values.push(ownerId); where.push(`farm_owner.owner_id = $${values.length}`); }
    const sql = `${cropSelect}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.created_at DESC`;
    try {
      const crops = await query(sql, values);
      if (crops.length > 0) {
        return res.json({ crops });
      }
    } catch (dbErr) {
      console.warn('[Crops GET] DB error, using local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const crops = fallbackStore.crops.list(fieldId, farmId);
    res.json({ crops });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const crops = await query(
      `${cropSelect}
       WHERE c.id = $1
         AND ($2::text IS NULL OR farm_owner.owner_id = $2)`,
      [req.params.id, req.auth?.userId ?? null],
    );

    if (!crops.length) {
      return res.status(404).json({
        error: 'Crop not found',
      });
    }

    res.json(crops[0]);
  } catch (error) {
    next(error);
  }
});

function resolveOrCreateParcel(farmId: string): string {
  const existingFields = fallbackStore.fields.list(farmId);
  if (existingFields.length > 0) {
    return existingFields[0].id;
  }
  return fallbackStore.fields.create({
    farmId,
    name: 'Main Parcel',
    areaAcres: 1.0,
  }).id;
}

router.post('/', async (req, res, next) => {
  try {
    const data = cropSchema.parse(req.body);

    let targetFarmId: string | undefined = data.farmId || (req.body.farmId as string);
    let targetFieldId: string | undefined = data.fieldId;

    // 1. If targetFieldId is given, resolve farmId from it
    if (targetFieldId) {
      try {
        const fields = await query(
          `
          SELECT
            id,
            farm_id AS "farmId"
          FROM fields
          WHERE id = $1
            AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2))
          `,
          [targetFieldId, req.auth?.userId ?? null],
        );
        if (fields.length) {
          targetFarmId = fields[0].farmId;
        }
      } catch (dbErr) {
        console.warn('[Crops POST] DB query for field failed:', dbErr instanceof Error ? dbErr.message : dbErr);
      }

      if (!targetFarmId) {
        const fbField = fallbackStore.fields.get(targetFieldId);
        if (fbField) {
          targetFarmId = fbField.farmId;
        }
      }
    }

    // 2. Resolve farm and primary parcel if needed
    if (!targetFarmId) {
      const ownerFarms = fallbackStore.farms.list(req.auth?.userId);
      targetFarmId = ownerFarms[0]?.id;
    }
    if (targetFarmId && !targetFieldId) {
      targetFieldId = resolveOrCreateParcel(targetFarmId);
    }

    try {
      const crops = await query(
        `
        INSERT INTO crops
        (
          farm_id,
          field_id,
          name,
          variety,
          season,
          stage,
          planting_date,
          expected_harvest_date,
          status
        )
        VALUES
        ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING
          id,
          farm_id AS "farmId",
          field_id AS "fieldId",
          name,
          variety,
          season,
          stage,
          planting_date AS "plantingDate",
          expected_harvest_date AS "expectedHarvestDate",
          status,
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        `,
        [
          targetFarmId,
          targetFieldId,
          data.name,
          data.variety ?? null,
          data.season,
          data.stage,
          data.plantingDate ?? null,
          data.expectedHarvestDate ?? null,
          data.status,
        ],
      );

      if (crops.length) {
        return res.status(201).json(crops[0]);
      }
    } catch (dbErr) {
      console.warn('[Crops POST] DB insert failed, saving to local fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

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
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = updateCropSchema.parse(req.body);

    const existing = await query(
      `
      SELECT
        id,
        farm_id AS "farmId",
        field_id AS "fieldId"
      FROM crops c
      WHERE c.id = $1
        AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = c.farm_id AND farms.owner_id = $2))
      `,
      [req.params.id, req.auth?.userId ?? null],
    );

    if (!existing.length) {
      return res.status(404).json({
        error: 'Crop not found',
      });
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    let index = 1;

    if (data.fieldId !== undefined) {
      const fields = await query(
        `
        SELECT
          id,
          farm_id AS "farmId"
        FROM fields
        WHERE id = $1
          AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM farms WHERE farms.id = fields.farm_id AND farms.owner_id = $2))
        `,
        [data.fieldId, req.auth?.userId ?? null],
      );

      if (!fields.length) {
        return res.status(404).json({
          error: 'Field not found',
        });
      }

      if (!fields[0].farmId) {
        return res.status(422).json({
          error: 'Field is not associated with a farm',
        });
      }

      updates.push(`field_id = $${index}`);
      values.push(data.fieldId);
      index++;

      /*
       * Keep farm_id synchronized whenever the crop moves
       * to another field.
       */
      updates.push(`farm_id = $${index}`);
      values.push(fields[0].farmId);
      index++;
    }

    const fieldsMap: Record<string, string> = {
      name: 'name',
      variety: 'variety',
      season: 'season',
      stage: 'stage',
      plantingDate: 'planting_date',
      expectedHarvestDate: 'expected_harvest_date',
      status: 'status',
    };

    for (const [key, column] of Object.entries(fieldsMap)) {
      const value = data[key as keyof typeof data];

      if (value !== undefined) {
        updates.push(`${column} = $${index}`);
        values.push(value);
        index++;
      }
    }

    if (!updates.length) {
      return res.status(400).json({
        error: 'No fields to update',
      });
    }

    updates.push(`updated_at = NOW()`);

    values.push(req.params.id);

    const crops = await query(
      `
      UPDATE crops
      SET ${updates.join(', ')}
      WHERE id = $${index}
      RETURNING
        id,
        farm_id AS "farmId",
        field_id AS "fieldId",
        name,
        variety,
        season,
        stage,
        planting_date AS "plantingDate",
        expected_harvest_date AS "expectedHarvestDate",
        status,
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      `,
      values,
    );

    res.json(crops[0]);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    try {
      const crops = await query(
        `
        DELETE FROM crops
        WHERE id = $1
        RETURNING id
        `,
        [req.params.id],
      );

      if (crops.length) {
        fallbackStore.crops.remove(req.params.id);
        return res.status(204).send();
      }
    } catch (dbErr) {
      console.warn('[Crops DELETE] DB error, deleting from fallback store:', dbErr instanceof Error ? dbErr.message : dbErr);
    }

    const removed = fallbackStore.crops.remove(req.params.id);
    if (!removed) {
      return res.status(404).json({
        error: 'Crop not found',
      });
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

export default router;