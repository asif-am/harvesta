import { z } from 'zod';

// ==========================================
// AUTH SCHEMAS
// ==========================================
export const loginSchema = z.object({
  phone: z.string().regex(/^\+?\d{10,15}$/, 'Phone number must be at least 10 digits'),
  pin: z.string().min(4, 'PIN must be at least 4 digits').max(32),
});

export const credentialsSchema = loginSchema.extend({
  name: z.string().max(120).optional(),
  village: z.string().max(120).optional(),
  district: z.string().max(120).optional(),
  state: z.string().max(120).optional(),
  landAreaAcres: z.number().nonnegative().optional(),
  primaryCrop: z.string().max(120).optional(),
  soilType: z.string().max(120).optional(),
  irrigationSource: z.string().max(120).optional(),
  preferredLanguage: z.string().max(10).optional(),
});

// ==========================================
// FARM & FIELD SCHEMAS
// ==========================================
export const createFarmSchema = z.object({
  name: z.string().min(1, 'Farm name is required').max(120),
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

export const updateFarmSchema = createFarmSchema.partial();

export const createFieldSchema = z.object({
  farmId: z.string().min(1, 'farmId is required'),
  name: z.string().min(1, 'Field name is required').max(120),
  areaAcres: z.number().positive('Area must be positive').optional(),
  soilType: z.string().max(120).optional(),
  irrigationType: z.string().max(120).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  polygon: z.array(z.tuple([z.number(), z.number()])).optional(),
  perimeterMeters: z.number().nonnegative().optional(),
});

export const updateFieldSchema = createFieldSchema.partial().omit({ farmId: true });

// ==========================================
// CROP SCHEMAS
// ==========================================
export const createCropSchema = z.object({
  farmId: z.string().optional(),
  fieldId: z.string().optional(),
  name: z.string().min(1, 'Crop name is required').max(120),
  variety: z.string().max(120).optional(),
  season: z.string().max(60).optional(),
  stage: z.string().max(80).optional(),
  plantingDate: z.string().optional(),
  expectedHarvestDate: z.string().optional(),
  status: z.string().max(60).optional(),
});

export const updateCropSchema = createCropSchema.partial();

// ==========================================
// SOIL TEST SCHEMAS
// ==========================================
export const soilTestSchema = z.object({
  farmId: z.string().optional(),
  fieldId: z.string().min(1, 'fieldId is required'),
  ph: z.number().min(0, 'pH cannot be negative').max(14, 'pH cannot exceed 14').optional(),
  n: z.number().nonnegative('Nitrogen cannot be negative').optional(),
  p: z.number().nonnegative('Phosphorus cannot be negative').optional(),
  k: z.number().nonnegative('Potassium cannot be negative').optional(),
  organicCarbon: z.number().min(0).max(100, 'Organic Carbon cannot exceed 100%').optional(),
  ec: z.number().nonnegative('Electrical conductivity cannot be negative').optional(),
  moisture: z.number().min(0).max(100, 'Moisture cannot exceed 100%').optional(),
  npkUnit: z.string().max(30).default('kg/ha').optional(),
  source: z.string().max(120).optional(),
  testedAt: z.string().optional(),
  notes: z.string().max(2000).optional(),
});

export const fertilizerPrescriptionSchema = z.object({
  crop: z.string().min(1, 'Crop name is required'),
  acreage: z.number().positive('Acreage must be greater than 0'),
  targetYieldQuintals: z.number().positive().optional(),
  nitrogenKgHa: z.number().nonnegative().optional(),
  phosphorusKgHa: z.number().nonnegative().optional(),
  potassiumKgHa: z.number().nonnegative().optional(),
  ph: z.number().min(0).max(14).optional(),
  organicCarbonPct: z.number().min(0).max(100).optional(),
  state: z.string().optional(),
});

// ==========================================
// COMMUNITY & POST SCHEMAS
// ==========================================
export const createPostSchema = z.object({
  category: z.enum(['pest', 'mandi', 'irrigation', 'general']).default('general'),
  title: z.string().min(2, 'Title must be at least 2 characters').max(200),
  content: z.string().min(5, 'Content must be at least 5 characters').max(5000),
  crop: z.string().max(120).optional(),
  imageUrl: z.string().optional(),
  language: z.string().max(10).optional(),
  authorName: z.string().max(120).optional(),
  authorVillage: z.string().max(120).optional(),
  authorState: z.string().max(120).optional(),
  authorAvatar: z.string().max(50).optional(),
});

export const createCommentSchema = z.object({
  content: z.string().min(1, 'Comment text cannot be empty').max(2000),
  authorName: z.string().max(120).optional(),
  authorAvatar: z.string().max(50).optional(),
  isAgronomist: z.boolean().optional(),
});

// ==========================================
// ASSISTANT & PATHOLOGY SCHEMAS
// ==========================================
export const assistantQuerySchema = z.object({
  message: z.string().min(1, 'Query message cannot be empty').max(3000),
  language: z.string().max(10).optional(),
  farmId: z.string().optional(),
  fieldId: z.string().optional(),
  crop: z.string().optional(),
  conversation: z.array(z.object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.string(),
  })).optional(),
});

export const pathologyDosageSchema = z.object({
  diseaseId: z.string().min(1, 'diseaseId is required'),
  acreage: z.number().positive('acreage must be positive'),
});
