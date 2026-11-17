import type { NextFunction, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';

let devEphemeralSecret: string | null = null;
function getSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production' || process.env.AUTH_REQUIRED === 'true') {
    throw new Error('AUTH_SECRET is required in production');
  }
  if (!devEphemeralSecret) {
    devEphemeralSecret = 'dev_farmai_secret_static_key_v4_2026';
    console.warn('[AUTH] Warning: AUTH_SECRET is not configured. Using consistent development secret.');
  }
  return devEphemeralSecret;
}

const TOKEN_TTL_SECONDS = Number(process.env.AUTH_TOKEN_TTL_SECONDS || 604800);
export type AuthPrincipal = { userId: string; exp: number };
declare global { namespace Express { interface Request { auth?: AuthPrincipal } } }
function sign(payload: string) { return createHmac('sha256', getSecret()).update(payload).digest('base64url'); }
export function createAuthToken(userId: string, ttlSeconds = TOKEN_TTL_SECONDS) {
  const secret = getSecret();
  if (!secret) throw new Error('AUTH_SECRET is required');
  const payload = Buffer.from(JSON.stringify({ userId, exp: Math.floor(Date.now()/1000)+ttlSeconds })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyAuthToken(token: string): AuthPrincipal | null {
  const secret = getSecret();
  if (!secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = sign(payload), a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a,b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<AuthPrincipal>;
    if (typeof parsed.userId !== 'string' || !parsed.userId || typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) return null;
    const exp = parsed.exp;
    return exp > Math.floor(Date.now() / 1000) ? { userId: parsed.userId, exp } : null;
  } catch {
    return null;
  }
}
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const h = req.header('authorization'); if (h?.startsWith('Bearer ')) req.auth = verifyAuthToken(h.slice(7).trim()) ?? undefined; next();
}
export function requireAuth(req: Request, res: Response, next: NextFunction) { return req.auth ? next() : res.status(401).json({ error:'Authentication required' }); }
export function requireAuthInProduction(req: Request, res: Response, next: NextFunction) { return process.env.AUTH_REQUIRED === 'true' || process.env.NODE_ENV === 'production' ? requireAuth(req,res,next) : next(); }
