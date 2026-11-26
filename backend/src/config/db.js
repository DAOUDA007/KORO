import pg from 'pg';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

// bigint (COUNT, views_count, montants) : renvoyé en Number. Les montants KORO
// restent très en dessous de Number.MAX_SAFE_INTEGER.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: env.DB_SSL ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => logger.error('PostgreSQL: erreur sur un client inactif', { error: err.message }));

/** Requête simple sur le pool (ou sur un client de transaction s'il est fourni). */
export function query(text, params, client = pool) {
  return client.query(text, params);
}

/**
 * Exécute `fn(client)` dans une transaction. COMMIT si `fn` réussit,
 * ROLLBACK sinon (l'erreur est relancée). Le client est toujours libéré.
 */
export async function withTransaction(fn, { isolationLevel } = {}) {
  const client = await pool.connect();
  try {
    await client.query(isolationLevel ? `BEGIN ISOLATION LEVEL ${isolationLevel}` : 'BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDb() {
  await pool.query('SELECT 1');
}

export async function closeDb() {
  await pool.end();
}
