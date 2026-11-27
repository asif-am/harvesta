import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { query } from '../db.js';
import { createAuthToken } from '../middleware/auth.js';
import { fallbackStore, type LocalUser } from '../fallbackStore.js';
import { farmRepository } from '../repositories/farmRepository.js';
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

const clerkSyncSchema = z.object({
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  name: z.string().optional(),
  village: z.string().optional(),
  district: z.string().optional(),
  state: z.string().optional(),
  landAreaAcres: z.number().optional(),
  primaryCrop: z.string().optional(),
  soilType: z.string().optional(),
  irrigationSource: z.string().optional(),
  preferredLanguage: z.string().optional(),
  avatarIcon: z.string().optional(),
});

const profileUpdateSchema = z.object({
  name: z.string().max(120).optional(),
  phone: z.string().max(20).optional(),
  village: z.string().max(120).optional(),
  district: z.string().max(120).optional(),
  state: z.string().max(120).optional(),
  landAreaAcres: z.number().min(0).max(10000).optional(),
  primaryCrop: z.string().max(80).optional(),
  soilType: z.string().max(80).optional(),
  irrigationSource: z.string().max(80).optional(),
  preferredLanguage: z.string().max(10).optional(),
  avatarIcon: z.string().max(40).optional(),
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

const USER_PROFILE_COLUMNS = `
  id, clerk_id AS "clerkId", phone, email, name, village, district, state,
  land_area_acres AS "landAreaAcres", primary_crop AS "primaryCrop",
  soil_type AS "soilType", irrigation_source AS "irrigationSource",
  preferred_language AS "preferredLanguage", avatar_icon AS "avatarIcon"
`;

function hashPin(pin: string, salt = randomBytes(16).toString('hex')): string {
  return `${salt}:${scryptSync(pin, salt, 64).toString('hex')}`;
}

function verifyPin(pin: string, encoded: string | null | undefined): boolean {
  if (!encoded) return false;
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

function formatProfile(userId: string, phone: string, source?: Partial<LocalUser> | null) {
  return {
    id: userId,
    phone: phone || source?.phone || '',
    name: source?.name || '',
    village: source?.village || '',
    district: source?.district || '',
    state: source?.state || '',
    landAreaAcres: Number(source?.landAreaAcres) || 0,
    primaryCrop: source?.primaryCrop || '',
    soilType: source?.soilType || 'Alluvial Soil',
    irrigationSource: source?.irrigationSource || 'Tube Well / Borewell',
    preferredLanguage: source?.preferredLanguage || 'en',
    avatarIcon: source?.avatarIcon || 'farmer',
  };
}

async function provisionInitialFarm(userId: string, d: {
  name?: string; village?: string; district?: string; state?: string;
  landAreaAcres?: number; primaryCrop?: string; soilType?: string; irrigationSource?: string;
}) {
  try {
    const coords = DISTRICT_COORDS[(d.district || '').toLowerCase().trim()];
    const farmName = d.name ? `${d.name}'s Farm (${d.name} का खेत)` : 'Main Farm (मुख्य खेत)';
    const farmArea = d.landAreaAcres && d.landAreaAcres > 0 ? d.landAreaAcres : 2.0;

    const provisioned = await farmRepository.createFarmWithProvisioning({
      name: farmName,
      ownerId: userId,
      village: d.village,
      district: d.district,
      state: d.state,
      country: 'India',
      latitude: coords?.lat,
      longitude: coords?.lon,
      totalAreaAcres: farmArea,
      soilType: d.soilType || 'Loam / Alluvial (दोमट मिट्टी)',
      irrigationType: d.irrigationSource || 'Tube Well (नलकूप / बोरवेल)',
      primaryCrop: d.primaryCrop,
    });
    return provisioned.farm;
  } catch (farmErr) {
    console.warn('[Auth Register] Auto-provision initial farm warning:', farmErr);
    return null;
  }
}

const DEFAULT_FRONTEND_ORIGIN = 'http://localhost:5173';

function resolveAllowedRedirectOrigin(raw?: string): string {
  const configured = (process.env.CORS_ORIGIN || DEFAULT_FRONTEND_ORIGIN)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const allowed = new Set([...configured, DEFAULT_FRONTEND_ORIGIN, 'https://localhost', 'http://localhost']);
  if (raw) {
    try {
      const origin = new URL(raw).origin;
      if (allowed.has(origin)) return origin;
    } catch {
      // fall through to safe default
    }
  }
  return configured[0] || DEFAULT_FRONTEND_ORIGIN;
}

export const authController = {
  async register(req: Request, res: Response) {
    const d = credentialsSchema.parse(req.body);
    const cleanPhone = d.phone.replace(/\D/g, '');

    if (fallbackStore.users.findByPhone(cleanPhone)) {
      throw new ExpressError(409, 'An account with this mobile number already exists. Please sign in.', 'ACCOUNT_EXISTS');
    }

    const hashed = hashPin(d.pin);
    // Single-roundtrip insert with ON CONFLICT checks uniqueness and inserts atomically
    const inserted = await tryDb('Auth Register insert', () =>
      query<{ id: string }>(
        `INSERT INTO auth_users (
           phone, pin_hash, name, village, district, state,
           land_area_acres, primary_crop, soil_type, irrigation_source, preferred_language
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (phone) DO NOTHING
         RETURNING id`,
        [
          cleanPhone, hashed, d.name || '', d.village || '', d.district || '', d.state || '',
          d.landAreaAcres ?? 0, d.primaryCrop || '', d.soilType || 'Alluvial Soil',
          d.irrigationSource || 'Tube Well / Borewell', d.preferredLanguage || 'en',
        ],
      ),
    );
    if (inserted !== null && inserted.length === 0) {
      throw new ExpressError(409, 'An account with this mobile number already exists. Please sign in.', 'ACCOUNT_EXISTS');
    }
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

    const hasProfileDetails = Boolean(d.name || d.district || d.state || d.primaryCrop || d.landAreaAcres);
    const initialFarm = hasProfileDetails ? await provisionInitialFarm(userId, d) : null;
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
      query<{ id: string; phone: string; pin_hash: string } & Partial<LocalUser>>(
        `SELECT pin_hash, ${USER_PROFILE_COLUMNS} FROM auth_users WHERE phone = $1 LIMIT 1`,
        [cleanPhone],
      ),
    );
    const dbUser = dbUsers?.[0];
    const user = dbUser
      ? { id: dbUser.id, phone: dbUser.phone || cleanPhone, pinHash: dbUser.pin_hash, profile: dbUser }
      : localProfile
        ? { id: localProfile.id, phone: localProfile.phone, pinHash: localProfile.pinHash, profile: localProfile }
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
      profile: formatProfile(user.id, user.phone, user.profile),
    });
  },

  googleStatus(_req: Request, res: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    res.json({ configured: Boolean(clientId && clientSecret) });
  },

  googleStart(req: Request, res: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new ExpressError(501, 'Google OAuth is not configured on the server.', 'GOOGLE_OAUTH_NOT_CONFIGURED');
    }

    const frontendOrigin = resolveAllowedRedirectOrigin(req.query.redirect?.toString());
    const apiBase = (process.env.API_PUBLIC_URL?.trim() || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const callbackUrl = `${apiBase}/api/v1/auth/google/callback`;
    const state = Buffer.from(JSON.stringify({ origin: frontendOrigin })).toString('base64url');

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', callbackUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('prompt', 'select_account');
    authUrl.searchParams.set('state', state);
    res.redirect(authUrl.toString());
  },

  async googleCallback(req: Request, res: Response) {
    const code = req.query.code?.toString();
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!code || !clientId || !clientSecret) {
      throw new ExpressError(400, 'Missing Google authorization code or credentials.', 'BAD_REQUEST');
    }

    let frontendOrigin = DEFAULT_FRONTEND_ORIGIN;
    if (req.query.state) {
      try {
        const parsed = JSON.parse(Buffer.from(String(req.query.state), 'base64url').toString('utf8'));
        frontendOrigin = resolveAllowedRedirectOrigin(parsed.origin);
      } catch {
        frontendOrigin = DEFAULT_FRONTEND_ORIGIN;
      }
    }

    const apiBase = (process.env.API_PUBLIC_URL?.trim() || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const callbackUrl = `${apiBase}/api/v1/auth/google/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new ExpressError(401, 'Failed to exchange Google OAuth code.', 'GOOGLE_AUTH_FAILED');
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new ExpressError(401, 'Google access token missing.', 'GOOGLE_AUTH_FAILED');
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      throw new ExpressError(401, 'Failed to fetch Google user profile.', 'GOOGLE_AUTH_FAILED');
    }
    const profile = (await userRes.json()) as { sub: string; email?: string; name?: string };
    const email = profile.email?.trim().toLowerCase();
    if (!email) {
      throw new ExpressError(400, 'Google account did not provide an email address.', 'BAD_REQUEST');
    }

    const dbRows = await tryDb('Google OAuth upsert', () =>
      query<{ id: string }>(
        `INSERT INTO auth_users (email, name, preferred_language)
         VALUES ($1, $2, 'en')
         ON CONFLICT (email) WHERE email IS NOT NULL DO UPDATE SET
           name = COALESCE(NULLIF(EXCLUDED.name, ''), auth_users.name),
           updated_at = NOW()
         RETURNING id`,
        [email, profile.name || ''],
      ),
    );
    const userId = dbRows?.[0]?.id || `google-${profile.sub}`;
    const existingLocal = fallbackStore.users.findById(userId);
    if (!existingLocal) {
      fallbackStore.users.create({
        id: userId,
        phone: '',
        pinHash: '',
        name: profile.name || '',
      });
    }

    const token = createAuthToken(userId);
    setSessionCookie(res, token);
    res.redirect(`${frontendOrigin}/#/dashboard?auth_token=${encodeURIComponent(token)}`);
  },

  async clerkSync(req: Request, res: Response) {
    const clerkId = req.auth?.userId;
    if (!clerkId) {
      throw new ExpressError(401, 'Valid Clerk session token required', 'UNAUTHORIZED');
    }
    const d = clerkSyncSchema.parse(req.body || {});
    const cleanPhone = d.phone ? d.phone.replace(/\D/g, '') : '';

    const dbRows = await tryDb('Clerk Sync', () =>
      query<{ id: string; phone: string } & Partial<LocalUser>>(
        `INSERT INTO auth_users (
           clerk_id, email, phone, name, village, district, state,
           land_area_acres, primary_crop, soil_type, irrigation_source, preferred_language, avatar_icon
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (clerk_id) DO UPDATE SET
           email = COALESCE(NULLIF(EXCLUDED.email, ''), auth_users.email),
           phone = COALESCE(NULLIF(EXCLUDED.phone, ''), auth_users.phone),
           name = COALESCE(NULLIF(EXCLUDED.name, ''), auth_users.name),
           updated_at = NOW()
         RETURNING ${USER_PROFILE_COLUMNS}`,
        [
          clerkId,
          d.email || null,
          cleanPhone || null,
          d.name || '',
          d.village || '',
          d.district || '',
          d.state || '',
          d.landAreaAcres ?? 0,
          d.primaryCrop || '',
          d.soilType || 'Alluvial Soil',
          d.irrigationSource || 'Tube Well / Borewell',
          d.preferredLanguage || 'en',
          d.avatarIcon || 'farmer',
        ],
      ),
    );

    const existingLocal = fallbackStore.users.findById(clerkId);
    const localProfile = existingLocal
      ? fallbackStore.users.update(clerkId, {
          ...(d.name ? { name: d.name } : {}),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        })
      : fallbackStore.users.create({
          id: clerkId,
          phone: cleanPhone,
          pinHash: '',
          name: d.name || '',
          village: d.village || '',
          district: d.district || '',
          state: d.state || '',
          landAreaAcres: d.landAreaAcres ?? 0,
          primaryCrop: d.primaryCrop || '',
          soilType: d.soilType || 'Alluvial Soil',
          irrigationSource: d.irrigationSource || 'Tube Well / Borewell',
          preferredLanguage: d.preferredLanguage || 'en',
        });

    const profileSource = dbRows?.[0] ?? localProfile;
    let farms = await farmRepository.listFarms(clerkId);
    if (farms.length === 0 && (d.name || d.district)) {
      const initialFarm = await provisionInitialFarm(clerkId, d);
      if (initialFarm) farms = [initialFarm];
    }

    res.json({
      ok: true,
      userId: clerkId,
      profile: formatProfile(clerkId, profileSource?.phone || cleanPhone, profileSource),
      farms,
    });
  },

  async me(req: Request, res: Response) {
    const userId = req.auth?.userId;
    if (!userId) throw new ExpressError(401, 'Unauthorized', 'UNAUTHORIZED');

    const dbRows = await tryDb('Auth Me', () =>
      query<Partial<LocalUser> & { phone?: string }>(
        `SELECT ${USER_PROFILE_COLUMNS} FROM auth_users WHERE id::text = $1 OR clerk_id = $1 LIMIT 1`,
        [userId],
      ),
    );
    const localProfile = fallbackStore.users.findById(userId);
    const profileSource = dbRows?.[0] ?? localProfile;
    if (!profileSource) throw new ExpressError(404, 'Farmer profile not found', 'NOT_FOUND');

    res.json({
      ok: true,
      profile: formatProfile(userId, profileSource.phone || '', profileSource),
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

  async updateProfile(req: Request, res: Response) {
    const userId = req.auth?.userId;
    if (!userId) {
      throw new ExpressError(401, 'Unauthorized: Valid session required to update profile', 'UNAUTHORIZED');
    }

    const d = profileUpdateSchema.parse(req.body || {});
    const cleanPhone = d.phone ? d.phone.replace(/\D/g, '') : undefined;

    const fieldMap: Record<string, string> = {
      name: 'name',
      village: 'village',
      district: 'district',
      state: 'state',
      landAreaAcres: 'land_area_acres',
      primaryCrop: 'primary_crop',
      soilType: 'soil_type',
      irrigationSource: 'irrigation_source',
      preferredLanguage: 'preferred_language',
      avatarIcon: 'avatar_icon',
    };

    const updates: string[] = [];
    const values: unknown[] = [];
    if (cleanPhone !== undefined) {
      values.push(cleanPhone || null);
      updates.push(`phone = $${values.length}`);
    }
    for (const [key, column] of Object.entries(fieldMap)) {
      const val = (d as Record<string, unknown>)[key];
      if (val !== undefined) {
        values.push(val);
        updates.push(`${column} = $${values.length}`);
      }
    }

    let dbUpdated: (Partial<LocalUser> & { phone?: string }) | undefined;
    if (updates.length > 0) {
      values.push(userId);
      const rows = await tryDb('Auth Profile Update', () =>
        query<Partial<LocalUser> & { phone?: string }>(
          `UPDATE auth_users SET ${updates.join(', ')}, updated_at = NOW()
           WHERE id::text = $${values.length} OR clerk_id = $${values.length}
           RETURNING ${USER_PROFILE_COLUMNS}`,
          values,
        ),
      );
      dbUpdated = rows?.[0];
    }

    const fbUpdated = fallbackStore.users.update(userId, { ...d, ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}) });
    const profileSource = dbUpdated ?? fbUpdated;
    res.json({ ok: true, profile: formatProfile(userId, profileSource?.phone || cleanPhone || '', profileSource) });
  },

  session(req: Request, res: Response) {
    if (!req.auth) {
      throw new ExpressError(401, 'Invalid or expired session', 'UNAUTHORIZED');
    }
    res.json({
      authenticated: true,
      userId: req.auth.userId,
      provider: req.auth.provider || 'hmac',
      expiresAt: new Date(req.auth.exp * 1000).toISOString(),
    });
  },
};
