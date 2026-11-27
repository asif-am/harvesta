import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { query } from '../db.js';
import { createAuthToken, verifyAuthToken } from '../middleware/auth.js';
import { fallbackStore, type LocalUser } from '../fallbackStore.js';
import { ExpressError } from '../utils/ExpressError.js';
import { tryDb } from '../utils/dbFallback.js';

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

const DISTRICT_COORDS: Record<string, { lat: number; lon: number }> = {
  ranchi: { lat: 23.3441, lon: 85.3096 }, hazaribagh: { lat: 23.9937, lon: 85.3622 },
  dhanbad: { lat: 23.7957, lon: 86.4304 }, jamshedpur: { lat: 22.8046, lon: 86.2029 },
  patna: { lat: 25.5941, lon: 85.1376 }, meerut: { lat: 28.9845, lon: 77.7064 },
  agra: { lat: 27.1767, lon: 78.0081 }, varanasi: { lat: 25.3176, lon: 82.9739 },
  kanpur: { lat: 26.4499, lon: 80.3319 }, bareilly: { lat: 28.3670, lon: 79.4304 },
  nashik: { lat: 19.9975, lon: 73.7898 }, pune: { lat: 18.5204, lon: 73.8567 },
  nagpur: { lat: 21.1458, lon: 79.0882 }, alwar: { lat: 27.5530, lon: 76.6346 },
  kota: { lat: 25.2138, lon: 75.8648 }, indore: { lat: 22.7196, lon: 75.8577 },
  rajkot: { lat: 22.3039, lon: 70.8022 }, karnal: { lat: 29.6857, lon: 76.9905 },
  ludhiana: { lat: 30.9010, lon: 75.8573 }, guntur: { lat: 16.3067, lon: 80.4365 },
  kolar: { lat: 13.1367, lon: 78.1291 }, hooghly: { lat: 22.9011, lon: 88.3968 },
};

function hashPin(pin: string, salt = randomBytes(16).toString('hex')): string {
  return `${salt}:${scryptSync(pin, salt, 64).toString('hex')}`;
}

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

function setSessionCookie(res: Response, token: string): void {
  res.cookie('farm_ai_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function formatProfile(userId: string, phone: string, local?: LocalUser) {
  return {
    id: userId,
    phone,
    name: local?.name || '',
    village: local?.village || '',
    district: local?.district || '',
    state: local?.state || '',
    landAreaAcres: local?.landAreaAcres || 0,
    primaryCrop: local?.primaryCrop || '',
    ...(local ? {
      soilType: local.soilType || 'Alluvial Soil',
      irrigationSource: local.irrigationSource || 'Tube Well / Borewell',
    } : {}),
    preferredLanguage: local?.preferredLanguage || 'en',
  };
}

function provisionInitialFarm(userId: string, d: z.infer<typeof credentialsSchema>) {
  try {
    const coords = DISTRICT_COORDS[(d.district || '').toLowerCase().trim()];
    const farmName = d.name ? `${d.name}'s Farm (${d.name} का खेत)` : 'Main Farm (मुख्य खेत)';
    const farmArea = d.landAreaAcres && d.landAreaAcres > 0 ? d.landAreaAcres : 2.0;

    const initialFarm = fallbackStore.farms.create({
      name: farmName,
      ownerId: userId,
      village: d.village,
      district: d.district,
      state: d.state,
      country: 'India',
      latitude: coords?.lat,
      longitude: coords?.lon,
      totalAreaAcres: farmArea,
    });

    const defaultField = fallbackStore.fields.create({
      farmId: initialFarm.id,
      name: `${farmName} — मुख्य पार्सल`,
      areaAcres: farmArea,
      soilType: d.soilType || 'Loam / Alluvial (दोमट मिट्टी)',
      irrigationType: d.irrigationSource || 'Tube Well (नलकूप / बोरवेल)',
      latitude: coords?.lat,
      longitude: coords?.lon,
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
    return initialFarm;
  } catch (farmErr) {
    console.warn('[Auth Register] Auto-provision initial farm warning:', farmErr);
    return null;
  }
}

export const authController = {
  async register(req: Request, res: Response) {
    const d = credentialsSchema.parse(req.body);
    const cleanPhone = d.phone.replace(/\D/g, '');

    const dbUsers = await tryDb('Auth Register check', () =>
      query(`SELECT id FROM auth_users WHERE phone = $1 LIMIT 1`, [cleanPhone]),
    );
    if ((dbUsers && dbUsers.length > 0) || fallbackStore.users.findByPhone(cleanPhone)) {
      throw new ExpressError(409, 'An account with this mobile number already exists. Please sign in.', 'ACCOUNT_EXISTS');
    }

    const hashed = hashPin(d.pin);
    const inserted = await tryDb('Auth Register insert', () =>
      query<{ id: string }>(`INSERT INTO auth_users (phone, pin_hash) VALUES ($1, $2) RETURNING id`, [cleanPhone, hashed]),
    );
    const userId = inserted?.[0]?.id || `farmer-${Date.now().toString(36)}`;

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

    const initialFarm = provisionInitialFarm(userId, d);
    const token = createAuthToken(userId);
    setSessionCookie(res, token);

    res.status(201).json({
      userId,
      phone: cleanPhone,
      token,
      initialFarm,
      profile: formatProfile(userId, cleanPhone, localUser),
    });
  },

  async login(req: Request, res: Response) {
    const d = credentialsSchema.parse(req.body);
    const cleanPhone = d.phone.replace(/\D/g, '');
    const localProfile = fallbackStore.users.findByPhone(cleanPhone);

    const dbUsers = await tryDb('Auth Login', () =>
      query<{ id: string; phone: string; pin_hash: string }>(
        `SELECT id, phone, pin_hash FROM auth_users WHERE phone = $1 LIMIT 1`,
        [cleanPhone],
      ),
    );
    const user = dbUsers?.[0]
      ? { id: dbUsers[0].id, phone: dbUsers[0].phone, pinHash: dbUsers[0].pin_hash }
      : localProfile
        ? { id: localProfile.id, phone: localProfile.phone, pinHash: localProfile.pinHash }
        : null;

    // Unified generic error prevents account enumeration
    if (!user || !verifyPin(d.pin, user.pinHash)) {
      throw new ExpressError(401, 'Invalid credentials', 'INVALID_CREDENTIALS');
    }

    const token = createAuthToken(user.id);
    setSessionCookie(res, token);

    res.json({
      userId: user.id,
      phone: user.phone,
      token,
      profile: formatProfile(user.id, user.phone, localProfile),
    });
  },

  logout(_req: Request, res: Response) {
    res.clearCookie('farm_ai_session', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    res.json({ ok: true, message: 'Logged out successfully' });
  },

  updateProfile(req: Request, res: Response) {
    let userId = req.auth?.userId;
    if (!userId) {
      const bearer = req.header('authorization')?.startsWith('Bearer ') ? req.header('authorization')!.slice(7).trim() : null;
      const token = req.cookies?.farm_ai_session || bearer;
      if (token) userId = verifyAuthToken(token)?.userId;
    }
    if (!userId) {
      throw new ExpressError(401, 'Unauthorized: Valid session required to update profile', 'UNAUTHORIZED');
    }
    const updated = fallbackStore.users.update(userId, req.body);
    res.json({ ok: true, profile: updated });
  },

  session(req: Request, res: Response) {
    const h = req.header('authorization');
    const p = h?.startsWith('Bearer ') ? verifyAuthToken(h.slice(7).trim()) : null;
    if (!p) {
      throw new ExpressError(401, 'Invalid or expired session', 'UNAUTHORIZED');
    }
    res.json({ authenticated: true, userId: p.userId, expiresAt: new Date(p.exp * 1000).toISOString() });
  },
};
