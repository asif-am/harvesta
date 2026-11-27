import { query } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';
import { tryDb } from '../utils/dbFallback.js';
import type { Farm, Field, Crop } from '@farm-ai/shared';

export interface CreateFarmInput {
  name: string;
  ownerId: string;
  village?: string;
  district?: string;
  state?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  totalAreaAcres?: number;
  soilType?: string;
  irrigationType?: string;
  primaryCrop?: string;
}

export interface FarmProvisionResult {
  farm: Farm;
  defaultField: Field;
  defaultCrop?: Crop;
}

const FARM_COLUMNS = `id, name, owner_id AS "ownerId", village, district, state, country,
  latitude, longitude, total_area_acres AS "totalAreaAcres",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

export class FarmRepository {
  async createFarmWithProvisioning(input: CreateFarmInput): Promise<FarmProvisionResult> {
    const fieldName = input.name ? `${input.name} — मुख्य खेत (Main Parcel)` : 'Main Parcel';
    const soilType = input.soilType || 'Loam / Alluvial (दोमट मिट्टी)';
    const irrigationType = input.irrigationType || 'Tube Well / Canal (नलकूप / नहर)';

    // Execute farm + default field (+ optional default crop) in ONE atomic SQL roundtrip via writable CTE
    const cteRows = await tryDb('FarmRepository CTE create', () =>
      query<{ farm: Farm; defaultField: Field; defaultCrop: Crop | null }>(
        `WITH new_farm AS (
           INSERT INTO farms (name, owner_id, village, district, state, country, latitude, longitude, total_area_acres)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING ${FARM_COLUMNS}
         ),
         new_field AS (
           INSERT INTO fields (farm_id, name, area_acres, soil_type, irrigation_type, latitude, longitude)
           SELECT id, $10, $11, $12, $13, latitude, longitude FROM new_farm
           RETURNING id, farm_id AS "farmId", name, area_acres AS "areaAcres", soil_type AS "soilType",
                     irrigation_type AS "irrigationType", latitude, longitude,
                     created_at AS "createdAt", updated_at AS "updatedAt"
         ),
         new_crop AS (
           INSERT INTO crops (farm_id, field_id, name, variety, stage, season, status)
           SELECT new_farm.id, new_field.id, $14::text, 'Desi / Improved High Yield',
                  'Sowing / Seedling (बुवाई / अंकुरण)', 'rabi', 'active'
           FROM new_farm, new_field
           WHERE NULLIF($14::text, '') IS NOT NULL
           RETURNING id, farm_id AS "farmId", field_id AS "fieldId", name, variety, stage, season, status,
                     created_at AS "createdAt", updated_at AS "updatedAt"
         )
         SELECT
           (SELECT row_to_json(new_farm) FROM new_farm) AS farm,
           (SELECT row_to_json(new_field) FROM new_field) AS "defaultField",
           (SELECT row_to_json(new_crop) FROM new_crop) AS "defaultCrop"`,
        [
          input.name,
          input.ownerId,
          input.village ?? null,
          input.district ?? null,
          input.state ?? null,
          input.country ?? 'India',
          input.latitude ?? null,
          input.longitude ?? null,
          input.totalAreaAcres ?? null,
          fieldName,
          input.totalAreaAcres || 1.0,
          soilType,
          irrigationType,
          input.primaryCrop?.trim() || null,
        ],
      ),
    );

    if (cteRows?.[0]?.farm && cteRows[0].defaultField) {
      const { farm, defaultField, defaultCrop } = cteRows[0];
      fallbackStore.farms.saveLocal(farm as any);
      fallbackStore.fields.saveLocal(defaultField as any);
      if (defaultCrop) fallbackStore.crops.saveLocal(defaultCrop as any);
      return { farm, defaultField, defaultCrop: defaultCrop ?? undefined };
    }

    const farm = fallbackStore.farms.create({
      name: input.name, ownerId: input.ownerId, village: input.village, district: input.district,
      state: input.state, country: input.country || 'India', latitude: input.latitude,
      longitude: input.longitude, totalAreaAcres: input.totalAreaAcres,
    });
    const defaultField = fallbackStore.fields.create({
      farmId: farm.id, name: fieldName, areaAcres: input.totalAreaAcres || 1.0,
      soilType, irrigationType, latitude: input.latitude, longitude: input.longitude,
    });
    const defaultCrop = input.primaryCrop
      ? fallbackStore.crops.create({
          fieldId: defaultField.id, farmId: farm.id, name: input.primaryCrop,
          variety: 'Desi / Improved High Yield', stage: 'Sowing / Seedling (बुवाई / अंकुरण)', season: 'rabi', status: 'active',
        })
      : undefined;

    return { farm, defaultField, defaultCrop };
  }

  async listFarms(ownerId?: string): Promise<Farm[]> {
    const dbFarms = await tryDb('FarmRepository listFarms', () => {
      const sql = `SELECT ${FARM_COLUMNS} FROM farms ${ownerId ? 'WHERE owner_id = $1' : ''} ORDER BY created_at DESC`;
      return query<Farm>(sql, ownerId ? [ownerId] : []);
    });
    if (dbFarms !== null) return dbFarms;
    return fallbackStore.farms.list(ownerId);
  }

  async getFarmById(id: string, ownerId?: string): Promise<Farm | null> {
    const dbFarms = await tryDb('FarmRepository getFarmById', () => {
      const sql = `SELECT ${FARM_COLUMNS} FROM farms WHERE id = $1 ${ownerId ? 'AND owner_id = $2' : ''}`;
      return query<Farm>(sql, ownerId ? [id, ownerId] : [id]);
    });
    if (dbFarms?.length) return dbFarms[0];
    return fallbackStore.farms.get(id, ownerId) || null;
  }

  async deleteFarm(id: string, ownerId?: string): Promise<boolean> {
    const deleted = await tryDb('FarmRepository deleteFarm', () =>
      query<{ id: string }>(
        `DELETE FROM farms WHERE id = $1 ${ownerId ? 'AND owner_id = $2' : ''} RETURNING id`,
        ownerId ? [id, ownerId] : [id],
      ),
    );
    const removedLocal = fallbackStore.farms.remove(id, ownerId);
    return Boolean(deleted?.length || removedLocal);
  }
}

export const farmRepository = new FarmRepository();
