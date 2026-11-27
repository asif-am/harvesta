/** Runs a Postgres query block and returns null on failure so callers fall through to fallbackStore. */
export async function tryDb<T>(tag: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[${tag}] DB error, using fallback store:`, err instanceof Error ? err.message : err);
    return null;
  }
}
