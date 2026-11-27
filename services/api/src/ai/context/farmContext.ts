import { query } from '../../db.js';
import { fallbackStore } from '../../fallbackStore.js';
import type { FarmContext } from '../types.js';

const EMPTY_CONTEXT: FarmContext = { farm: null, fields: [], crops: [], soilTests: [] };
const DB_TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DB_TIMEOUT')), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export async function getFarmContext(
  farmId?: string,
  fieldId?: string,
  ownerId?: string,
): Promise<FarmContext> {
  if (!farmId && !fieldId) return { ...EMPTY_CONTEXT };

  let resolvedFarmId = farmId;
  if (!resolvedFarmId && fieldId) {
    try {
      const fields = await withTimeout(query<{ farmId: string }>(`SELECT farm_id AS "farmId" FROM fields WHERE id = $1 LIMIT 1`, [fieldId]), DB_TIMEOUT_MS);
      resolvedFarmId = fields[0]?.farmId;
    } catch { /* fallback checked below */ }
    if (!resolvedFarmId) resolvedFarmId = fallbackStore.fields.get(fieldId)?.farmId;
  }

  if (!resolvedFarmId) return { ...EMPTY_CONTEXT };

  try {
    const farmSql = `SELECT id, name, owner_id AS "ownerId", village, district, state, country,
                            latitude, longitude, total_area_acres AS "totalAreaAcres",
                            created_at AS "createdAt", updated_at AS "updatedAt"
                     FROM farms WHERE id = $1 ${ownerId ? 'AND owner_id = $2' : ''} LIMIT 1`;
    const farmRows = await withTimeout(query(farmSql, ownerId ? [resolvedFarmId, ownerId] : [resolvedFarmId]), DB_TIMEOUT_MS);
    const farm = farmRows[0] ?? null;
    if (ownerId && !farm) return { ...EMPTY_CONTEXT };

    const [fields, crops, soilTests] = await withTimeout(Promise.all([
      query(
        `SELECT f.id, f.farm_id AS "farmId", f.name, f.area_acres AS "areaAcres", f.soil_type AS "soilType",
                f.irrigation_type AS "irrigationType", f.latitude, f.longitude, f.created_at AS "createdAt", f.updated_at AS "updatedAt"
         FROM fields f WHERE f.farm_id = $1 ORDER BY f.created_at ASC`,
        [resolvedFarmId],
      ),
      query(
        `SELECT c.id, c.farm_id AS "farmId", c.field_id AS "fieldId", c.name, c.variety, c.season, c.stage,
                c.planting_date AS "plantingDate", c.expected_harvest_date AS "expectedHarvestDate", c.status
         FROM crops c WHERE c.farm_id = $1 ORDER BY c.created_at DESC`,
        [resolvedFarmId],
      ),
      query(
        `SELECT s.id, s.farm_id AS "farmId", s.field_id AS "fieldId", s.ph, s.nitrogen AS n, s.phosphorus AS p,
                s.potassium AS k, s.organic_carbon AS "organicCarbon", s.ec, s.moisture, s.source, s.tested_at AS "testedAt"
         FROM soil_tests s WHERE s.farm_id = $1 ORDER BY s.tested_at DESC`,
        [resolvedFarmId],
      ),
    ]), DB_TIMEOUT_MS);

    return { farm, fields, crops, soilTests };
  } catch {
    const localFarm = fallbackStore.farms.get(resolvedFarmId, ownerId);
    if (!localFarm) return { ...EMPTY_CONTEXT };
    return {
      farm: localFarm as any,
      fields: fallbackStore.fields.list(resolvedFarmId, ownerId) as any,
      crops: fallbackStore.crops.list(undefined, resolvedFarmId, ownerId) as any,
      soilTests: fallbackStore.soil.list(undefined, resolvedFarmId, ownerId) as any,
    };
  }
}

export function getFieldContext(context: FarmContext, fieldId?: string): Record<string, unknown> | null {
  if (!fieldId) return null;
  return context.fields.find((field) => field.id === fieldId) ?? null;
}

export function getFieldSoilContext(context: FarmContext, fieldId?: string): Record<string, unknown> | null {
  if (!fieldId) return null;
  return context.soilTests.find((test) => test.fieldId === fieldId) ?? null;
}
