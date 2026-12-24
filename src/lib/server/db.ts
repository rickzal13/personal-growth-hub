import postgres, { type Sql } from 'postgres';

const globalForDb = globalThis as typeof globalThis & {
  __growthosSql?: Sql;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Lazily returns a singleton postgres.js client configured for Supabase PgBouncer
 * Transaction Pooler (prepare: false) or local PostgreSQL (ssl disabled).
 */
export function getDb(): Sql {
  if (globalForDb.__growthosSql) {
    return globalForDb.__growthosSql;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is not configured.');
  }

  const isLocalHost =
    databaseUrl.includes('localhost') ||
    databaseUrl.includes('127.0.0.1') ||
    databaseUrl.includes('@db:');

  const sql = postgres(databaseUrl, {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: isLocalHost ? false : 'require',
  });

  globalForDb.__growthosSql = sql;
  return sql;
}

export function getPostgresErrorCode(error: unknown): string | null {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return null;
}
