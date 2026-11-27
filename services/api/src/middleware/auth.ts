import type { NextFunction, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';

function getSecret(): string {
  const configured = process.env.JWT_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET (or AUTH_SECRET) is strictly required in production environment.');
  }
  // Fallback for development if .env is missing key during initial bootstrap
  return 'farmai_dev_local_secret_key_verified_2026';
}

const TOKEN_TTL_SECONDS = Number(process.env.AUTH_TOKEN_TTL_SECONDS || 604800);

export type AuthPrincipal = { userId: string; exp: number };

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPrincipal;
    }
  }
}

function sign(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('base64url');
}

export function createAuthToken(userId: string, ttlSeconds = TOKEN_TTL_SECONDS): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Math.floor(Date.now() / 1000) + ttlSeconds })
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifyAuthToken(token: string): AuthPrincipal | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, signature] = parts;
    if (!payload || !signature) return null;

    const expected = sign(payload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<AuthPrincipal>;
    if (
      typeof parsed.userId !== 'string' ||
      !parsed.userId ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }

    return parsed.exp > Math.floor(Date.now() / 1000) ? { userId: parsed.userId, exp: parsed.exp } : null;
  } catch {
    return null;
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  let token: string | undefined;

  // 1. Check HTTP-only cookie first
  if (req.cookies?.farm_ai_session) {
    token = req.cookies.farm_ai_session;
  }

  // 2. Fall back to Authorization Bearer header
  if (!token) {
    const h = req.header('authorization');
    if (h?.startsWith('Bearer ')) {
      token = h.slice(7).trim();
    }
  }

  if (token) {
    req.auth = verifyAuthToken(token) ?? undefined;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.auth) {
    return next();
  }
  return res.status(401).json({
    error: {
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in.',
    },
  });
}

export function requireAuthInProduction(req: Request, res: Response, next: NextFunction) {
  if (process.env.AUTH_REQUIRED === 'true' || process.env.NODE_ENV === 'production') {
    return requireAuth(req, res, next);
  }
  return next();
}

export function timingSafeSecretMatch(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireAdminSecret(req: Request, res: Response, next: NextFunction) {
  const configured = process.env.ADMIN_SECRET?.trim();
  const provided = req.header('x-admin-secret')?.trim();
  if (configured && timingSafeSecretMatch(provided, configured)) {
    return next();
  }
  return res.status(403).json({
    error: 'Forbidden: Admin secret required for this operation.',
    code: 'FORBIDDEN',
  });
}
