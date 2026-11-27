import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '../../../.env'),
});
import { Pool, QueryResultRow } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn(
    '[DB] DATABASE_URL is not configured. Database features will be unavailable.'
  );
}

export const pool = connectionString
  ? new Pool({
      connectionString,
      min: Number(process.env.DB_POOL_MIN ?? 1),
      max: Number(process.env.DB_POOL_SIZE ?? 10),
      idleTimeoutMillis: 60_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS ?? 8_000),
      ssl: connectionString.includes('neon.tech')
        ? { rejectUnauthorized: false }
        : undefined,
    })
  : null;

if (pool) {
  pool.on('error', (err) => {
    console.warn('[DB] Handled pool client error:', err.message);
  });
}

let dbOfflineUntil = 0;
let lastDbCheckTime = 0;
let lastDbCheckStatus = false;

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = []
): Promise<T[]> {
  if (!pool) {
    throw new Error('DATABASE_URL is not configured');
  }

  // Fast-fail circuit breaker when database is known to be unreachable
  const now = Date.now();
  if (now < dbOfflineUntil) {
    throw new Error('Database is currently offline (circuit breaker open)');
  }

  try {
    const result = await pool.query<T>(text, values);
    lastDbCheckStatus = true;
    lastDbCheckTime = Date.now();
    dbOfflineUntil = 0;
    return result.rows;
  } catch (err: any) {
    if (
      err?.message?.includes('timeout') ||
      err?.message?.includes('Connection terminated') ||
      err?.code === 'ECONNREFUSED' ||
      err?.code === 'ETIMEDOUT'
    ) {
      dbOfflineUntil = Date.now() + 60_000; // Open circuit breaker for 60s
      lastDbCheckStatus = false;
    }
    throw err;
  }
}

export async function checkDatabase(): Promise<boolean> {
  if (!pool) return false;
  const now = Date.now();
  if (now < dbOfflineUntil) {
    return false;
  }
  if (now - lastDbCheckTime < 30_000) {
    return lastDbCheckStatus;
  }
  lastDbCheckTime = now;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB Timeout')), 5_000)),
    ]);
    lastDbCheckStatus = true;
    dbOfflineUntil = 0;
    return true;
  } catch {
    lastDbCheckStatus = false;
    dbOfflineUntil = Date.now() + 60_000;
    return false;
  }
}

export async function withTransaction<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
  }
}
