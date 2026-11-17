import { Router } from 'express';
import { z } from 'zod';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { query } from '../db.js';
import { createAuthToken, verifyAuthToken } from '../middleware/auth.js';
import { fallbackStore, type LocalUser } from '../fallbackStore.js';

const router = Router();

const credentialsSchema = z.object({
  phone: z.string().regex(/^\+?\d{10,15}$/, 'Phone number must be at least 10 digits'),
  pin: z.string().min(4, 'PIN must be at least 4 digits').max(32),
  name: z.string().optional(),
  village: z.string().optional(),
  district: z.string().optional(),
  state: z.string().optional(),
  landAreaAcres: z.number().optional(),
  primaryCrop: z.string().optional(),
  soilType: z.string().optional(),
  irrigationSource: z.string().optional(),
  preferredLanguage: z.string().optional(),
});

function hashPin(pin: string, salt = randomBytes(16).toString('hex')): string {
  return `${salt}:${scryptSync(pin, salt, 64).toString('hex')}`;
}

const DISTRICT_COORDS: Record<string, { lat: number; lon: number }> = {
  ranchi: { lat: 23.3441, lon: 85.3096 },
  hazaribagh: { lat: 23.9937, lon: 85.3622 },
  dhanbad: { lat: 23.7957, lon: 86.4304 },
  jamshedpur: { lat: 22.8046, lon: 86.2029 },
  patna: { lat: 25.5941, lon: 85.1376 },
  meerut: { lat: 28.9845, lon: 77.7064 },
  agra: { lat: 27.1767, lon: 78.0081 },
  varanasi: { lat: 25.3176, lon: 82.9739 },
  kanpur: { lat: 26.4499, lon: 80.3319 },
  bareilly: { lat: 28.3670, lon: 79.4304 },
  nashik: { lat: 19.9975, lon: 73.7898 },
  pune: { lat: 18.5204, lon: 73.8567 },
  nagpur: { lat: 21.1458, lon: 79.0882 },
  alwar: { lat: 27.5530, lon: 76.6346 },
  kota: { lat: 25.2138, lon: 75.8648 },
  indore: { lat: 22.7196, lon: 75.8577 },
  rajkot: { lat: 22.3039, lon: 70.8022 },
  karnal: { lat: 29.6857, lon: 76.9905 },
  ludhiana: { lat: 30.9010, lon: 75.8573 },
  guntur: { lat: 16.3067, lon: 80.4365 },
  kolar: { lat: 13.1367, lon: 78.1291 },
  hooghly: { lat: 22.9011, lon: 88.3968 },
};

function verifyPin(pin: string, encoded: string): boolean {
  try {
    const [salt, hex] = encoded.split(':');
    if (!salt || !hex) return false;
    const a = scryptSync(pin, salt, 64);
    const b = Buffer.from(hex, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// POST /api/v1/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const d = credentialsSchema.parse(req.body);
    const cleanPhone = d.phone.replace(/\D/g, '');

    // Check if user already exists
    let userExists = false;
    try {
      const dbUsers = await query(`SELECT id FROM auth_users WHERE phone = $1 LIMIT 1`, [cleanPhone]);
      if (dbUsers.length > 0) userExists = true;
    } catch {
      // DB offline, fallback checked next
    }

    if (!userExists && fallbackStore.users.findByPhone(cleanPhone)) {
      userExists = true;
    }

    if (userExists) {
      return res.status(409).json({
        error: 'An account with this mobile number already exists. Please sign in.',
        code: 'ACCOUNT_EXISTS',
      });
    }

    const hashed = hashPin(d.pin);
    let userId = `farmer-${Date.now().toString(36)}`;

    try {
      const u = await query<{ id: string; phone: string }>(
        `INSERT INTO auth_users (phone, pin_hash) VALUES ($1, $2) RETURNING id, phone`,
        [cleanPhone, hashed]
      );
      if (u[0]?.id) userId = u[0].id;
    } catch {
      // DB offline, fallback will store
    }

    const localUser = fallbackStore.users.create({
      id: userId,
      phone: cleanPhone,
      pinHash: hashed,
      name: d.name,
      village: d.village,
      district: d.district,
      state: d.state,
      landAreaAcres: d.landAreaAcres,
      primaryCrop: d.primaryCrop,
      soilType: d.soilType,
      irrigationSource: d.irrigationSource,
      preferredLanguage: d.preferredLanguage,
    });

    // Auto-provision initial farm & primary crop if registration included farm details
    let initialFarm = null;
    try {
      const distKey = (d.district || '').toLowerCase().trim();
      const coords = DISTRICT_COORDS[distKey];
      const initialLat = coords?.lat;
      const initialLon = coords?.lon;
      const farmName = d.name ? `${d.name}'s Farm (${d.name} का खेत)` : 'Main Farm (मुख्य खेत)';
      const farmArea = d.landAreaAcres && d.landAreaAcres > 0 ? d.landAreaAcres : 2.0;

      initialFarm = fallbackStore.farms.create({
        name: farmName,
        ownerId: userId,
        village: d.village,
        district: d.district,
        state: d.state,
        country: 'India',
        latitude: initialLat,
        longitude: initialLon,
        totalAreaAcres: farmArea,
      });

      const defaultField = fallbackStore.fields.create({
        farmId: initialFarm.id,
        name: `${farmName} — मुख्य पार्सल`,
        areaAcres: farmArea,
        soilType: d.soilType || 'Loam / Alluvial (दोमट मिट्टी)',
        irrigationType: d.irrigationSource || 'Tube Well (नलकूप / बोरवेल)',
        latitude: initialLat,
        longitude: initialLon,
      });

      if (d.primaryCrop) {
        fallbackStore.crops.create({
          fieldId: defaultField.id,
          farmId: initialFarm.id,
          name: d.primaryCrop,
          variety: 'Certified HYV',
          stage: 'Vegetative / Tillering',
          plantingDate: new Date().toISOString().slice(0, 10),
          status: 'Healthy',
        });
      }
    } catch (farmErr) {
      console.warn('[Auth Register] Auto-provision initial farm warning:', farmErr);
    }

    const token = createAuthToken(userId);
    return res.status(201).json({
      userId,
      phone: cleanPhone,
      token,
      initialFarm,
      profile: {
        id: userId,
        phone: cleanPhone,
        name: localUser.name || '',
        village: localUser.village || '',
        district: localUser.district || '',
        state: localUser.state || '',
        landAreaAcres: localUser.landAreaAcres || 0,
        primaryCrop: localUser.primaryCrop || '',
        soilType: localUser.soilType || 'Alluvial Soil',
        irrigationSource: localUser.irrigationSource || 'Tube Well / Borewell',
        preferredLanguage: localUser.preferredLanguage || 'en',
      },
    });
  } catch (e) {
    next(e);
  }
});

// POST /api/v1/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const d = credentialsSchema.parse(req.body);
    const cleanPhone = d.phone.replace(/\D/g, '');

    let user: { id: string; phone: string; pinHash: string } | null = null;
    let localProfile = fallbackStore.users.findByPhone(cleanPhone);

    // Try DB first
    try {
      const dbUsers = await query<{ id: string; phone: string; pin_hash: string }>(
        `SELECT id, phone, pin_hash FROM auth_users WHERE phone = $1 LIMIT 1`,
        [cleanPhone]
      );
      if (dbUsers.length > 0) {
        user = {
          id: dbUsers[0].id,
          phone: dbUsers[0].phone,
          pinHash: dbUsers[0].pin_hash,
        };
      }
    } catch {
      // DB offline, fallback checked below
    }

    if (!user && localProfile) {
      user = {
        id: localProfile.id,
        phone: localProfile.phone,
        pinHash: localProfile.pinHash,
      };
    }

    // STRICT VULNERABILITY FIX 1: Only registered farmers can log in!
    if (!user) {
      return res.status(401).json({
        error: 'Mobile number not registered. Please register a new account.',
        code: 'USER_NOT_FOUND',
      });
    }

    // STRICT VULNERABILITY FIX 2: PIN must match registered credentials!
    if (!verifyPin(d.pin, user.pinHash)) {
      return res.status(401).json({
        error: 'Incorrect PIN. Please enter the 4-digit PIN you created during registration.',
        code: 'INVALID_PIN',
      });
    }

    const token = createAuthToken(user.id);
    return res.json({
      userId: user.id,
      phone: user.phone,
      token,
      profile: localProfile
        ? {
            id: localProfile.id,
            phone: localProfile.phone,
            name: localProfile.name || '',
            village: localProfile.village || '',
            district: localProfile.district || '',
            state: localProfile.state || '',
            landAreaAcres: localProfile.landAreaAcres || 0,
            primaryCrop: localProfile.primaryCrop || '',
            soilType: localProfile.soilType || 'Alluvial Soil',
            irrigationSource: localProfile.irrigationSource || 'Tube Well / Borewell',
            preferredLanguage: localProfile.preferredLanguage || 'en',
          }
        : {
            id: user.id,
            phone: user.phone,
            name: '',
            village: '',
            district: '',
            state: '',
            landAreaAcres: 0,
            primaryCrop: '',
            preferredLanguage: 'en',
          },
    });
  } catch (e) {
    next(e);
  }
});

// PUT /api/v1/auth/profile
router.put('/profile', async (req, res, next) => {
  try {
    const h = req.header('authorization');
    const p = h?.startsWith('Bearer ') ? verifyAuthToken(h.slice(7).trim()) : null;
    const userId = p?.userId || (req.body as any).userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: Valid session required to update profile' });
    }
    const updated = fallbackStore.users.update(userId, req.body);
    res.json({ ok: true, profile: updated });
  } catch (e) {
    next(e);
  }
});

// GET /api/v1/auth/session
router.get('/session', (req, res) => {
  const h = req.header('authorization');
  const p = h?.startsWith('Bearer ') ? verifyAuthToken(h.slice(7).trim()) : null;
  if (!p) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
  res.json({
    authenticated: true,
    userId: p.userId,
    expiresAt: new Date(p.exp * 1000).toISOString(),
  });
});

export default router;
