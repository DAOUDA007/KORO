import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

/**
 * Client Redis partagé. Sans REDIS_URL, ou tant que Redis est injoignable,
 * `isRedisReady()` renvoie false et les appelants basculent sur leur repli
 * (cache désactivé, rate limit et présence en mémoire).
 */
let client = null;
let lastErrorLog = 0;

if (env.REDIS_URL) {
  client = new Redis(env.REDIS_URL, {
    // Échouer vite plutôt que bloquer une requête HTTP quand Redis tombe
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 3_000,
    // Reconnexion infinie avec backoff plafonné à 10 s
    retryStrategy: (times) => Math.min(times * 500, 10_000),
  });

  client.on('ready', () => logger.info('Redis connecté'));
  client.on('error', (err) => {
    // Limiter le bruit : un message toutes les 30 s au plus
    if (Date.now() - lastErrorLog > 30_000) {
      lastErrorLog = Date.now();
      logger.warn('Redis indisponible, repli en mémoire actif', { error: err.message || err.code || String(err) });
    }
  });
} else {
  logger.info('REDIS_URL vide : Redis désactivé (cache off, repli en mémoire)');
}

export const redis = client;

export function isRedisReady() {
  return client !== null && client.status === 'ready';
}

/** Crée un client dédié (l'adaptateur Socket.IO a besoin de pub et sub séparés). */
export function duplicateRedis() {
  return client ? client.duplicate() : null;
}

export async function closeRedis() {
  if (!client) return;
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
}
