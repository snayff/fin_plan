/**
 * Connection-pool settings for the Postgres driver behind Prisma.
 *
 * Read from the environment with safe defaults, so a deployment can size the
 * pool to its database without a code change:
 *  - DATABASE_POOL_MAX: most connections held open at once (default 10).
 *  - DATABASE_POOL_TIMEOUT_MS: how long a query waits for a free connection
 *    before failing, in milliseconds (default 10000). Without a timeout a
 *    request queues forever once the pool is exhausted.
 */
export const DEFAULT_POOL_MAX = 10;
export const DEFAULT_POOL_TIMEOUT_MS = 10_000;

export interface PoolSettings {
  max: number;
  connectionTimeoutMillis: number;
}

function positiveInt(raw: string | undefined, name: string, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive whole number (got "${raw}")`);
  }
  return value;
}

export function poolSettings(env: NodeJS.ProcessEnv = process.env): PoolSettings {
  return {
    max: positiveInt(env.DATABASE_POOL_MAX, "DATABASE_POOL_MAX", DEFAULT_POOL_MAX),
    connectionTimeoutMillis: positiveInt(
      env.DATABASE_POOL_TIMEOUT_MS,
      "DATABASE_POOL_TIMEOUT_MS",
      DEFAULT_POOL_TIMEOUT_MS
    ),
  };
}
