import { drizzle as drizzlePg, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { Pool, PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL?.trim() ||
      (process.env.SQL_HOST?.trim() &&
        process.env.SQL_DB_NAME?.trim() &&
        process.env.SQL_USER?.trim())
  );
}

function isNeonDatabaseUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

export function getNeonSql(): NeonQueryFunction<false, false> | null {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  return neon(databaseUrl);
}

function buildPoolConfig(): PoolConfig {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);
      const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
      const isLocalHost =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1';
      const shouldUseSsl =
        sslMode === 'disable'
          ? false
          : sslMode === 'require' ||
            sslMode === 'verify-ca' ||
            sslMode === 'verify-full' ||
            sslMode === 'prefer' ||
            !isLocalHost;

      return {
        host: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 5432,
        user: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
        database: parsed.pathname.replace(/^\//, '') || 'postgres',
        ssl: shouldUseSsl ? { rejectUnauthorized: true } : false,
        max: 10,
        connectionTimeoutMillis: 15000,
      };
    } catch {
      console.error('Invalid DATABASE_URL format; falling back to SQL_* environment variables.');
    }
  }

  return {
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const databaseUrl = process.env.DATABASE_URL?.trim();

function createDrizzleDb(): NodePgDatabase<typeof schema> {
  if (databaseUrl && isNeonDatabaseUrl(databaseUrl)) {
    const sql = neon(databaseUrl);
    return drizzleNeon(sql, { schema }) as unknown as NodePgDatabase<typeof schema>;
  }
  const pool = createPool();
  return drizzlePg(pool, { schema });
}

export const db = createDrizzleDb();
