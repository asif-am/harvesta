import { query, withTransaction, checkDatabase } from '../db.js';
import { fallbackStore } from '../fallbackStore.js';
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

    const isDbOnline = await checkDatabase().catch(() => false);
    if (isDbOnline) {
      try {
        return await withTransaction(async (client) => {
          const farmRes = await client.query<Farm>(
            `INSERT INTO farms (name, owner_id, village, district, state, country, latitude, longitude, total_area_acres)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${FARM_COLUMNS}`,
            [input.name, input.ownerId, input.village ?? null, input.district ?? null, input.state ?? null,
             input.country ?? 'India', input.latitude ?? null, input.longitude ?? null, input.totalAreaAcres ?? null],
          );
          const farm = farmRes.rows[0];

          const fieldRes = await client.query<Field>(
            `INSERT INTO fields (farm_id, name, area_acres, soil_type, irrigation_type, latitude, longitude)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             RETURNING id, farm_id AS "farmId", name, area_acres AS "areaAcres", soil_type AS "soilType",
                       irrigation_type AS "irrigationType", latitude, longitude, created_at AS "createdAt", updated_at AS "updatedAt"`,
            [farm.id, fieldName, input.totalAreaAcres || 1.0, soilType, irrigationType, input.latitude ?? null, input.longitude ?? null],
          );
          const defaultField = fieldRes.rows[0];

          let defaultCrop: Crop | undefined;
          if (input.primaryCrop) {
            const cropRes = await client.query<Crop>(
              `INSERT INTO crops (farm_id, field_id, name, variety, stage, season, status)
               VALUES ($1,$2,$3,$4,$5,$6,$7)
               RETURNING id, farm_id AS "farmId", field_id AS "fieldId", name, variety, stage, season, status,
                         created_at AS "createdAt", updated_at AS "updatedAt"`,
              [farm.id, defaultField.id, input.primaryCrop, 'Desi / Improved High Yield', 'Sowing / Seedling (बुवाई / अंकुरण)', 'rabi', 'active'],
            );
            defaultCrop = cropRes.rows[0];
          }

          fallbackStore.farms.saveLocal(farm as any);
          fallbackStore.fields.saveLocal(defaultField as any);
          if (defaultCrop) fallbackStore.crops.saveLocal(defaultCrop as any);
          return { farm, defaultField, defaultCrop };
        });
      } catch (dbErr) {
        console.warn('[FarmRepository] Database transaction failed, using fallbackStore:', dbErr instanceof Error ? dbErr.message : dbErr);
      }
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
    if (await checkDatabase().catch(() => false)) {
      try {
        const sql = `SELECT ${FARM_COLUMNS} FROM farms ${ownerId ? 'WHERE owner_id = $1' : ''} ORDER BY created_at DESC`;
        const farms = await query<Farm>(sql, ownerId ? [ownerId] : []);
        if (farms.length > 0) return farms;
      } catch (err) {
        console.warn('[FarmRepository] listFarms DB query failed, falling back:', err);
      }
    }
    return fallbackStore.farms.list(ownerId);
  }

  async getFarmById(id: string, ownerId?: string): Promise<Farm | null> {
    if (await checkDatabase().catch(() => false)) {
      try {
        const sql = `SELECT ${FARM_COLUMNS} FROM farms WHERE id = $1 ${ownerId ? 'AND owner_id = $2' : ''}`;
        const farms = await query<Farm>(sql, ownerId ? [id, ownerId] : [id]);
        if (farms.length > 0) return farms[0];
      } catch (err) {
        console.warn('[FarmRepository] getFarmById DB query failed, falling back:', err);
      }
    }
    return fallbackStore.farms.get(id, ownerId) || null;
  }

  async deleteFarm(id: string, ownerId?: string): Promise<boolean> {
    if (await checkDatabase().catch(() => false)) {
      try {
        await query(`DELETE FROM farms WHERE id = $1 ${ownerId ? 'AND owner_id = $2' : ''}`, ownerId ? [id, ownerId] : [id]);
      } catch (err) {
        console.warn('[FarmRepository] deleteFarm DB query failed:', err);
      }
    }
    return fallbackStore.farms.remove(id, ownerId);
  }
}

export const farmRepository = new FarmRepository();
