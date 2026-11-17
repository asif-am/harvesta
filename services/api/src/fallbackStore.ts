import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.resolve(__dirname, '../../../data/local_farm_db.json');

export interface LocalFarm {
  id: string;
  name: string;
  ownerId: string;
  village?: string;
  district?: string;
  state?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  totalAreaAcres?: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalField {
  id: string;
  farmId: string;
  name: string;
  areaAcres: number;
  soilType?: string;
  irrigationType?: string;
  latitude?: number;
  longitude?: number;
  polygon?: [number, number][];
  perimeterMeters?: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCrop {
  id: string;
  farmId?: string;
  fieldId: string;
  fieldName?: string;
  name: string;
  variety?: string;
  season?: string;
  stage?: string;
  plantingDate?: string;
  expectedHarvestDate?: string;
  status?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSoilTest {
  id: string;
  farmId?: string;
  fieldId: string;
  ph?: number;
  n?: number;
  p?: number;
  k?: number;
  organicCarbon?: number;
  ec?: number;
  moisture?: number;
  npkUnit?: string;
  source?: string;
  notes?: string;
  testedAt?: string;
  createdAt: string;
}

export interface LocalUser {
  id: string;
  phone: string;
  pinHash: string;
  name?: string;
  village?: string;
  district?: string;
  state?: string;
  landAreaAcres?: number;
  primaryCrop?: string;
  soilType?: string;
  irrigationSource?: string;
  preferredLanguage?: string;
  avatarIcon?: string;
  createdAt: string;
  updatedAt: string;
}

interface LocalDatabase {
  users: LocalUser[];
  farms: LocalFarm[];
  fields: LocalField[];
  crops: LocalCrop[];
  soil: LocalSoilTest[];
}

function loadDatabase(): LocalDatabase {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const data = JSON.parse(raw);
      return {
        users: Array.isArray(data.users) ? data.users : [],
        farms: Array.isArray(data.farms) ? data.farms : [],
        fields: Array.isArray(data.fields) ? data.fields : [],
        crops: Array.isArray(data.crops) ? data.crops : [],
        soil: Array.isArray(data.soil) ? data.soil : [],
      };
    }
  } catch (err) {
    console.warn('[FallbackStore] Failed to read local_farm_db.json, reinitializing:', err);
  }

    const initialDb: LocalDatabase = {
    users: [],
    farms: [],
    fields: [],
    crops: [],
    soil: [],
  };

  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(initialDb, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[FallbackStore] Failed to write initial local_farm_db.json:', err);
  }

  return initialDb;
}

let dbCache: LocalDatabase = loadDatabase();

function saveDatabase() {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf-8');
  } catch (err) {
    console.error('[FallbackStore] Save failed:', err);
  }
}

export const fallbackStore = {
  users: {
    findByPhone(phone: string): LocalUser | undefined {
      const clean = phone.replace(/\D/g, '');
      return dbCache.users.find((u) => u.phone === clean);
    },

    findById(id: string): LocalUser | undefined {
      return dbCache.users.find((u) => u.id === id);
    },

    create(data: { phone: string; pinHash: string; [key: string]: any }): LocalUser {
      const now = new Date().toISOString();
      const cleanPhone = data.phone.replace(/\D/g, '');
      const user: LocalUser = {
        id: data.id || ('farmer-' + crypto.randomUUID()),
        phone: cleanPhone,
        pinHash: data.pinHash,
        name: data.name || '',
        village: data.village || '',
        district: data.district || '',
        state: data.state || '',
        landAreaAcres: data.landAreaAcres ? Number(data.landAreaAcres) : 0,
        primaryCrop: data.primaryCrop || '',
        soilType: data.soilType || 'Alluvial Soil',
        irrigationSource: data.irrigationSource || 'Tube Well / Borewell',
        preferredLanguage: data.preferredLanguage || 'en',
        avatarIcon: data.avatarIcon || '👨‍🌾',
        createdAt: now,
        updatedAt: now,
      };
      const existingIdx = dbCache.users.findIndex((u) => u.phone === cleanPhone);
      if (existingIdx >= 0) {
        dbCache.users[existingIdx] = user;
      } else {
        dbCache.users.push(user);
      }
      saveDatabase();
      return user;
    },

    update(id: string, updates: Partial<LocalUser>): LocalUser | undefined {
      const user = dbCache.users.find((u) => u.id === id || u.phone === id);
      if (!user) return undefined;
      Object.assign(user, updates, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return user;
    },
  },

  farms: {
    list(ownerId?: string): LocalFarm[] {
      if (!ownerId || ownerId === 'all') {
        return [...dbCache.farms];
      }
      return dbCache.farms.filter((f) => f.ownerId === ownerId);
    },

    get(id: string): LocalFarm | undefined {
      return dbCache.farms.find((f) => f.id === id);
    },

    create(data: Omit<LocalFarm, 'id' | 'createdAt' | 'updatedAt'>): LocalFarm {
      const now = new Date().toISOString();
      const newFarm: LocalFarm = {
        ...data,
        id: crypto.randomUUID(),
        country: data.country || 'India',
        createdAt: now,
        updatedAt: now,
      };
      dbCache.farms.unshift(newFarm);
      saveDatabase();
      return newFarm;
    },

    saveLocal(farm: LocalFarm): void {
      const idx = dbCache.farms.findIndex((f) => f.id === farm.id);
      if (idx >= 0) {
        dbCache.farms[idx] = farm;
      } else {
        dbCache.farms.unshift(farm);
      }
      saveDatabase();
    },

    remove(id: string): boolean {
      const prevLen = dbCache.farms.length;
      dbCache.farms = dbCache.farms.filter((f) => f.id !== id);
      // Cascade delete fields, crops
      const removedFieldIds = new Set(
        dbCache.fields.filter((fld) => fld.farmId === id).map((fld) => fld.id)
      );
      dbCache.fields = dbCache.fields.filter((fld) => fld.farmId !== id);
      dbCache.crops = dbCache.crops.filter(
        (c) => c.farmId !== id && (!c.fieldId || !removedFieldIds.has(c.fieldId))
      );
      dbCache.soil = dbCache.soil.filter(
        (s) => s.farmId !== id && (!s.fieldId || !removedFieldIds.has(s.fieldId))
      );
      saveDatabase();
      return dbCache.farms.length < prevLen;
    },
  },

  fields: {
    list(farmId?: string): LocalField[] {
      if (farmId) {
        return dbCache.fields.filter((f) => f.farmId === farmId);
      }
      return [...dbCache.fields];
    },

    get(id: string): LocalField | undefined {
      return dbCache.fields.find((f) => f.id === id);
    },

    create(data: Omit<LocalField, 'id' | 'createdAt' | 'updatedAt'>): LocalField {
      const now = new Date().toISOString();
      const newField: LocalField = {
        ...data,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      dbCache.fields.push(newField);
      saveDatabase();
      return newField;
    },

    update(id: string, patch: Partial<LocalField>): LocalField | undefined {
      const field = dbCache.fields.find((f) => f.id === id);
      if (!field) return undefined;
      Object.assign(field, patch, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return field;
    },

    remove(id: string): boolean {
      const prevLen = dbCache.fields.length;
      dbCache.fields = dbCache.fields.filter((f) => f.id !== id);
      dbCache.crops = dbCache.crops.filter((c) => c.fieldId !== id);
      dbCache.soil = dbCache.soil.filter((s) => s.fieldId !== id);
      saveDatabase();
      return dbCache.fields.length < prevLen;
    },
  },

  crops: {
    list(fieldId?: string, farmId?: string): LocalCrop[] {
      let result = dbCache.crops;
      if (fieldId) {
        result = result.filter((c) => c.fieldId === fieldId);
      }
      if (farmId) {
        result = result.filter((c) => c.farmId === farmId);
      }
      return [...result];
    },

    get(id: string): LocalCrop | undefined {
      return dbCache.crops.find((c) => c.id === id);
    },

    create(data: Omit<LocalCrop, 'id' | 'createdAt' | 'updatedAt'>): LocalCrop {
      const now = new Date().toISOString();
      // Derive fieldName and farmId if missing
      const field = dbCache.fields.find((f) => f.id === data.fieldId);
      const newCrop: LocalCrop = {
        ...data,
        farmId: data.farmId || field?.farmId,
        fieldName: data.fieldName || field?.name || 'Main Field',
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      dbCache.crops.unshift(newCrop);
      saveDatabase();
      return newCrop;
    },

    update(id: string, updates: Partial<LocalCrop>): LocalCrop | undefined {
      const crop = dbCache.crops.find((c) => c.id === id);
      if (!crop) return undefined;
      Object.assign(crop, updates, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return crop;
    },

    remove(id: string): boolean {
      const prevLen = dbCache.crops.length;
      dbCache.crops = dbCache.crops.filter((c) => c.id !== id);
      saveDatabase();
      return dbCache.crops.length < prevLen;
    },
  },

  soil: {
    list(fieldId?: string): LocalSoilTest[] {
      if (fieldId) {
        return dbCache.soil.filter((s) => s.fieldId === fieldId);
      }
      return [...dbCache.soil];
    },

    create(data: Omit<LocalSoilTest, 'id' | 'createdAt'>): LocalSoilTest {
      const now = new Date().toISOString();
      const newTest: LocalSoilTest = {
        ...data,
        id: crypto.randomUUID(),
        createdAt: now,
      };
      dbCache.soil.unshift(newTest);
      saveDatabase();
      return newTest;
    },
  },
};
